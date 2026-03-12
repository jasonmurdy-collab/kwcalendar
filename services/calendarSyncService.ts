
import ICAL from 'ical.js';
import { TrainingEvent, EventCategory, MarketCenter } from '../types';
import { collection, getDocs } from 'firebase/firestore';
import { db } from './firebase';

// Optimized proxy list with corsproxy.io prioritized for Google Calendar reliability
const PROXY_GENERATORS = [
  // Option 1: CorsProxy.io (Best for Google Calendar)
  (url: string) => `https://corsproxy.io/?${encodeURIComponent(url)}`,
  // Option 2: AllOrigins Raw (Good general purpose)
  (url: string) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
  // Option 3: ThingProxy (Backup)
  (url: string) => `https://thingproxy.freeboard.io/fetch/${url}`,
  // Option 4: CodeTabs (Fallback)
  (url: string) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(url)}`,
  // Option 5: AllOrigins JSON (Last resort)
  (url: string) => `https://api.allorigins.win/get?url=${encodeURIComponent(url)}`
];

/**
 * Heuristic to automatically categorize events based on keywords in their title or description.
 */
const autoCategorizeEvent = (title: string, description: string): EventCategory => {
  const text = `${title} ${description}`.toLowerCase();

  if (text.includes('command') || text.includes('docusign') || text.includes('tech') || text.includes('ai ') || text.includes('artificial intelligence')) {
    return EventCategory.TECHNOLOGY;
  }
  
  if (text.includes('call') || text.includes('script') || text.includes('lead') || text.includes('prospect') || text.includes('bold')) {
    return EventCategory.LEAD_GEN;
  }

  if (text.includes('luxury') || text.includes('global') || text.includes('high end') || text.includes('million')) {
    return EventCategory.LUXURY;
  }

  if (text.includes('commercial') || text.includes('invest') || text.includes('multi-family') || text.includes('retail')) {
    return EventCategory.COMMERCIAL;
  }

  if (text.includes('meeting') || text.includes('huddle') || text.includes('team') || text.includes('staff')) {
    return EventCategory.OFFICE_MEETING;
  }
  
  if (text.includes('mixer') || text.includes('happy hour') || text.includes('network') || text.includes('social')) {
      return EventCategory.NETWORKING;
  }

  return EventCategory.SYNCED;
};

export const syncExternalFeed = async (feedId: string, url: string): Promise<TrainingEvent[]> => {
  console.log(`[SyncService] Initiating sync for feed: ${feedId} | URL: ${url}`);
  
  if (!url) return [];

  // 1. Fetch Market Centers (Permissions handled gracefully)
  let marketCenters: MarketCenter[] = [];
  try {
      const mcSnap = await getDocs(collection(db, 'market_centers'));
      marketCenters = mcSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as MarketCenter));
  } catch (err) {
      console.warn("Failed to fetch market centers (likely permission issue or network):", err);
  }

  // 2. Clean URL
  let cleanUrl = url.trim();
  if (cleanUrl.startsWith('webcal://')) {
      cleanUrl = cleanUrl.replace('webcal://', 'https://');
  }
  // Ensure we don't have duplicated protocol/domain if the user pasted a full URL
  if (cleanUrl.includes('calendar.google.com') && !cleanUrl.startsWith('https://')) {
      cleanUrl = 'https://' + cleanUrl.substring(cleanUrl.indexOf('calendar.google.com'));
  }
  
  try {
      cleanUrl = decodeURIComponent(cleanUrl);
  } catch (e) { /* ignore */ }

  // Google Calendar static ICS files often fail with query params
  const isGoogle = cleanUrl.includes('google.com');
  const cacheBuster = isGoogle ? '' : (cleanUrl.includes('?') ? `&_t=${Date.now()}` : `?_t=${Date.now()}`);
  const targetUrl = `${cleanUrl}${cacheBuster}`;

  let icsData: string | null = null;
  let fetchErrors: string[] = [];

  // 3. Proxy Attempt Loop
  for (const generateProxyUrl of PROXY_GENERATORS) {
    try {
      const proxyUrl = generateProxyUrl(targetUrl);
      const isJsonWrapper = proxyUrl.includes('api.allorigins.win/get');
      
      // 15s timeout for proxies to reduce aborted signals
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);
      
      const response = await fetch(proxyUrl, { signal: controller.signal });
      clearTimeout(timeoutId);
      
      if (response.status === 404) {
         throw new Error(`Proxy returned 404 (Target not found)`);
      }
      if (response.status === 429) {
         throw new Error(`Proxy returned 429 (Rate Limited)`);
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      
      let text = '';
      if (isJsonWrapper) {
          const json = await response.json();
          if (json.contents) {
            text = json.contents;
          } else {
             throw new Error('JSON wrapper returned empty contents');
          }
      } else {
          text = await response.text();
      }
      
      // Validation & Google Specific Checks
      // Check if we got HTML (e.g. Google Login Page) instead of ICS
      if (text.trim().startsWith('<') || text.includes('<!DOCTYPE html>') || text.includes('<html')) {
          const preview = text.substring(0, 200).replace(/\n/g, ' ');
          if (text.includes('Google Accounts') || text.includes('accounts.google.com') || preview.includes('content="initial-scale=1')) {
               throw new Error('Google Login Page detected. The calendar is PRIVATE. Please make it Public in Google Settings.');
          }
          throw new Error(`Received HTML instead of ICS data. Preview: ${preview}`);
      }

      if (text.includes('BEGIN:VCALENDAR') && text.includes('END:VCALENDAR')) {
        icsData = text;
        break; 
      } else {
        throw new Error(`Invalid ICS format. Missing VCALENDAR tags.`);
      }

    } catch (err: any) {
      console.warn(`[SyncService] Proxy attempt failed (${generateProxyUrl(targetUrl).substring(0, 50)}...):`, err.message);
      fetchErrors.push(err.message);
      
      // Small delay before next proxy to avoid rapid firing
      await new Promise(res => setTimeout(res, 500));
    }
  }

  if (!icsData) {
    console.error(`[SyncService] All sync attempts failed for ${cleanUrl}`, fetchErrors);
    
    // User-friendly error mapping
    const likelyPrivate = fetchErrors.some(e => e.includes('Private') || e.includes('Login'));
    const likelyNotFound = fetchErrors.every(e => e.includes('404'));
    
    if (likelyPrivate) {
        throw new Error("Calendar sync failed: The Google Calendar is Private. Please change sharing settings to 'Public' and try again.");
    }
    if (likelyNotFound) {
        throw new Error("Calendar sync failed: URL not found (404). Please check the link.");
    }

    throw new Error(`Failed to sync calendar. Errors: ${fetchErrors.slice(0, 2).join(', ')}`);
  }

  // 4. Parse ICS
  try {
    const jcalData = ICAL.parse(icsData);
    const comp = new ICAL.Component(jcalData);
    const vevents = comp.getAllSubcomponents('vevent');
    const mcRegex = /^(\d+)\s*-\s*(.+)$/;

    const events: TrainingEvent[] = vevents.map((vevent: any) => {
      const event = new ICAL.Event(vevent);
      
      let start: Date;
      let end: Date;

      try {
        start = event.startDate.toJSDate();
        end = event.endDate.toJSDate();
      } catch (dateErr) {
        start = new Date();
        end = new Date();
      }
      
      let summary = event.summary || 'Untitled Event';
      const description = event.description || '';
      let location = event.location || 'Remote';
      
      // MC Association
      let instructor = {
          id: 'ext-host',
          name: 'External Organizer',
          role: 'Partner',
          avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent('External Host')}&background=2563eb&color=fff&size=128`
      };

      const match = mcRegex.exec(summary);
      if (match) {
          const mcNumber = match[1]; 
          const realTitle = match[2]; 
          
          const associatedMC = marketCenters.find(mc => mc.number === mcNumber);
          
          if (associatedMC) {
              summary = realTitle; 
              instructor = {
                  id: associatedMC.id,
                  name: associatedMC.name,
                  role: `MC #${associatedMC.number}`,
                  avatar: associatedMC.logo
              };
              if (location === 'Remote' || !location) {
                  location = associatedMC.location;
              }
          }
      }

      const isVirtual = location.toLowerCase().includes('zoom') || 
                        location.toLowerCase().includes('meet') || 
                        location.toLowerCase().includes('teams');

      const category = autoCategorizeEvent(summary, description);

      return {
        id: `synced-${feedId}-${event.uid}`, 
        title: summary,
        description: description || 'No description provided.',
        start: start,
        end: end,
        category: category, 
        location: location,
        instructor: instructor,
        isVirtual: isVirtual,
        source: 'synced',
        feedId: feedId
      } as TrainingEvent;
    });

    const cutoffDate = new Date();
    cutoffDate.setMonth(cutoffDate.getMonth() - 3);
    
    return events.filter(e => {
      if (!e.start || isNaN(e.start.getTime())) return false;
      return e.start >= cutoffDate;
    });

  } catch (error) {
    console.error(`[SyncService] Parser error for feed ${feedId}:`, error);
    throw new Error("Failed to parse calendar data (Invalid ICS structure).");
  }
};
