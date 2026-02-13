
import ICAL from 'ical.js';
import { TrainingEvent, EventCategory, MarketCenter } from '../types';
import { collection, getDocs } from 'firebase/firestore';
import { db } from './firebase';

// We use multiple proxies to increase reliability.
const PROXY_GENERATORS = [
  // Primary: AllOrigins Raw (Most reliable for ICS text)
  (url: string) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
  // Backup 1: CodeTabs
  (url: string) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(url)}`,
  // Backup 2: CorsProxy.io (Sometimes fails with 404 on Google Calendar, so moved lower)
  (url: string) => `https://corsproxy.io/?${encodeURIComponent(url)}`,
  // Backup 3: AllOrigins JSON (Fallback if raw fails)
  (url: string) => `https://api.allorigins.win/get?url=${encodeURIComponent(url)}`
];

/**
 * Heuristic to automatically categorize events based on keywords in their title or description.
 * This allows external feeds to inherit the app's color coding system.
 */
const autoCategorizeEvent = (title: string, description: string): EventCategory => {
  const text = `${title} ${description}`.toLowerCase();

  // Technology / Command (Black)
  if (text.includes('command') || text.includes('docusign') || text.includes('tech') || text.includes('ai ') || text.includes('artificial intelligence')) {
    return EventCategory.TECHNOLOGY;
  }
  
  // Lead Gen (Red)
  if (text.includes('call') || text.includes('script') || text.includes('lead') || text.includes('prospect') || text.includes('bold')) {
    return EventCategory.LEAD_GEN;
  }

  // Luxury (Gold)
  if (text.includes('luxury') || text.includes('global') || text.includes('high end') || text.includes('million')) {
    return EventCategory.LUXURY;
  }

  // Commercial (Blue)
  if (text.includes('commercial') || text.includes('invest') || text.includes('multi-family') || text.includes('retail')) {
    return EventCategory.COMMERCIAL;
  }

  // Office Meeting (Dark Grey/Default)
  if (text.includes('meeting') || text.includes('huddle') || text.includes('team') || text.includes('staff')) {
    return EventCategory.OFFICE_MEETING;
  }
  
  // Networking (Purple)
  if (text.includes('mixer') || text.includes('happy hour') || text.includes('network') || text.includes('social')) {
      return EventCategory.NETWORKING;
  }

  // Default fallback
  return EventCategory.SYNCED;
};

export const syncExternalFeed = async (feedId: string, url: string): Promise<TrainingEvent[]> => {
  console.log(`[SyncService] Initiating sync for feed: ${feedId} | URL: ${url}`);
  
  if (!url) return [];

  // 1. Fetch Market Centers for Association Logic
  let marketCenters: MarketCenter[] = [];
  try {
      // Wrapped in try/catch to prevent permission errors from halting the entire sync
      const mcSnap = await getDocs(collection(db, 'market_centers'));
      marketCenters = mcSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as MarketCenter));
  } catch (err) {
      console.warn("Failed to fetch market centers for association (check permissions):", err);
  }

  // 2. URL Normalization
  let cleanUrl = url.trim();
  if (cleanUrl.startsWith('webcal://')) {
      cleanUrl = cleanUrl.replace('webcal://', 'https://');
  }

  try {
      cleanUrl = decodeURIComponent(cleanUrl);
  } catch (e) {
      console.warn('[SyncService] URL decoding failed, using raw:', e);
  }

  // Google Calendar static ICS files don't like random query params, so we avoid cache busting for them.
  const isGoogle = cleanUrl.includes('google.com');
  const cacheBuster = isGoogle ? '' : (cleanUrl.includes('?') ? `&_t=${Date.now()}` : `?_t=${Date.now()}`);
  const targetUrl = `${cleanUrl}${cacheBuster}`;

  let icsData: string | null = null;
  let fetchErrors: string[] = [];

  // 3. Fetching Strategy
  for (const generateProxyUrl of PROXY_GENERATORS) {
    try {
      const proxyUrl = generateProxyUrl(targetUrl);
      const isJsonWrapper = proxyUrl.includes('api.allorigins.win/get');
      
      const response = await fetch(proxyUrl);
      
      if (response.status === 404) {
         // Specific error for proxy failing to find the target
         throw new Error(`Proxy returned 404`);
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      
      let text = '';
      
      if (isJsonWrapper) {
          const json = await response.json();
          if (json.contents) {
            text = json.contents;
          } else {
             throw new Error('Empty response from JSON wrapper');
          }
      } else {
          text = await response.text();
      }
      
      // Validation
      if (text.includes('BEGIN:VCALENDAR') && text.includes('END:VCALENDAR')) {
        icsData = text;
        break; // Success!
      } else {
        if (text.includes('<!DOCTYPE html>') || text.toLowerCase().includes('google accounts')) {
           throw new Error('Received HTML login page or error instead of ICS. Calendar is likely Private.');
        }
        throw new Error('Invalid ICS format (missing VCALENDAR tags)');
      }
    } catch (err: any) {
      console.warn(`[SyncService] Proxy attempt failed:`, err.message);
      fetchErrors.push(err.message);
    }
  }

  if (!icsData) {
    console.error(`[SyncService] All sync attempts failed for ${cleanUrl}`, fetchErrors);
    
    const likelyPrivate = fetchErrors.some(e => e.includes('Private') || e.includes('login'));
    const likelyNotFound = fetchErrors.every(e => e.includes('404'));

    if (likelyPrivate) {
        throw new Error("Calendar is private. Please check 'Make available to public' in Google Calendar settings.");
    }
    if (likelyNotFound) {
        throw new Error("Calendar not found (404). Check the URL.");
    }

    throw new Error("Failed to fetch calendar data. Network or Proxy Error.");
  }

  // 4. Parsing Strategy
  try {
    const jcalData = ICAL.parse(icsData);
    const comp = new ICAL.Component(jcalData);
    const vevents = comp.getAllSubcomponents('vevent');
    const mcRegex = /^(\d+)\s*-\s*(.+)$/;

    // 5. Mapping & Logic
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
      
      // Market Center Association Logic
      let instructor = {
          id: 'ext-host',
          name: 'External Organizer',
          role: 'Partner',
          avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent('External Host')}&background=2563eb&color=fff&size=128`
      };

      const match = mcRegex.exec(summary);
      if (match) {
          const mcNumber = match[1]; // e.g., "1172"
          const realTitle = match[2]; // e.g., "Buyer Consults"
          
          const associatedMC = marketCenters.find(mc => mc.number === mcNumber);
          
          if (associatedMC) {
              summary = realTitle; // Clean the title
              instructor = {
                  id: associatedMC.id,
                  name: associatedMC.name,
                  role: `MC #${associatedMC.number}`,
                  avatar: associatedMC.logo
              };
              // Override location if generic, or keep original if specific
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

    // 6. Filtering (Recent events only)
    const cutoffDate = new Date();
    cutoffDate.setMonth(cutoffDate.getMonth() - 3);
    
    return events.filter(e => {
      if (!e.start || isNaN(e.start.getTime())) return false;
      return e.start >= cutoffDate;
    });

  } catch (error) {
    console.error(`[SyncService] Parser error for feed ${feedId}:`, error);
    return [];
  }
};
