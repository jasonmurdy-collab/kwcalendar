
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp, collection, onSnapshot, query, orderBy, Timestamp, arrayUnion, arrayRemove } from "firebase/firestore";
import { auth, db } from './services/firebase';
import Layout from './components/Layout';
import CalendarGrid from './components/CalendarGrid';
import AdminDashboard from './components/AdminDashboard';
import OnDemandLibrary from './components/OnDemandLibrary';
import LoginModal from './components/LoginModal';
import SyncModal from './components/SyncModal';
import AdvancedFilterModal from './components/AdvancedFilterModal';
import { uploadThumbnail } from './services/storageService';
import { ViewMode, TrainingEvent, User, UserRole, CalendarFeed, EventCategory, SystemSettings, FilterState, Instructor, MarketCenter } from './types';
import { INSTRUCTORS } from './constants';
import { generateGoogleCalendarUrl, downloadIcsFile } from './services/calendarExport';
import { isAdmin, canViewAdminDashboard, isSuperAdmin, isMCAdmin } from './services/permissions';
import { syncExternalFeed } from './services/calendarSyncService';

const SYNC_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes
const CACHE_KEY_LOCAL = 'kw_local_events_cache_v2';
const CACHE_KEY_SYNCED = 'kw_synced_events_cache_v2';
const SYNC_META_KEY = 'kw_last_sync_meta';

const DEFAULT_COLORS: Record<string, string> = {
  [EventCategory.LEAD_GEN]: '#e21d24',
  [EventCategory.TECHNOLOGY]: '#212121',
  [EventCategory.LUXURY]: '#d97706',
  [EventCategory.COMMERCIAL]: '#2563eb',
  [EventCategory.OFFICE_MEETING]: '#64748b',
  [EventCategory.NETWORKING]: '#9333ea',
  [EventCategory.SYNCED]: '#3b82f6'
};

const App: React.FC = () => {
  const [activeView, setActiveView] = useState<ViewMode>(ViewMode.MONTH);
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  
  // Helper to revive dates from JSON
  const reviveEvents = (jsonStr: string | null): TrainingEvent[] => {
    if (!jsonStr) return [];
    try {
      return JSON.parse(jsonStr).map((e: any) => ({
        ...e,
        start: new Date(e.start),
        end: new Date(e.end)
      }));
    } catch (e) {
      console.error("Cache revival error", e);
      return [];
    }
  };

  // 1. Initialize localEvents from cache
  const [localEvents, setLocalEvents] = useState<TrainingEvent[]>(() => reviveEvents(localStorage.getItem(CACHE_KEY_LOCAL)));
  
  // 2. Initialize syncedEvents from cache
  const [syncedEvents, setSyncedEvents] = useState<TrainingEvent[]>(() => reviveEvents(localStorage.getItem(CACHE_KEY_SYNCED)));

  const [marketCenters, setMarketCenters] = useState<MarketCenter[]>([]);
  const [authorizedFeeds, setAuthorizedFeeds] = useState<CalendarFeed[]>([]);
  const [categoryColors, setCategoryColors] = useState<Record<string, string>>(DEFAULT_COLORS);
  
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [advancedFilters, setAdvancedFilters] = useState<FilterState>({
    instructorIds: [],
    marketCenterIds: [],
    format: 'all'
  });
  
  const [selectedCategories, setSelectedCategories] = useState<string[]>([
    EventCategory.LEAD_GEN,
    EventCategory.TECHNOLOGY,
    EventCategory.LUXURY,
    EventCategory.COMMERCIAL,
    EventCategory.OFFICE_MEETING,
    EventCategory.NETWORKING,
    EventCategory.SYNCED
  ]);

  const [selectedEvent, setSelectedEvent] = useState<TrainingEvent | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<Partial<TrainingEvent>>({});

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [showLogin, setShowLogin] = useState(false);
  const [showSync, setShowSync] = useState(false);
  const [showExportOptions, setShowExportOptions] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isConnectingFirestore, setIsConnectingFirestore] = useState(true);
  
  const isSyncingRef = useRef(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(() => {
    const meta = localStorage.getItem(SYNC_META_KEY);
    return meta ? new Date(meta) : null;
  });
  const [currentTheme, setCurrentTheme] = useState<'modern' | 'editorial'>('editorial');
  const [showMySchedule, setShowMySchedule] = useState(false);

  const feedsRef = useRef<CalendarFeed[]>([]);

  // --- Duplicate Detection & Merging & Filtering ---
  const { filteredEvents, uniqueInstructors } = useMemo(() => {
    let merged: TrainingEvent[] = [...localEvents];
    const signatures = new Set<string>();

    localEvents.forEach(e => {
        signatures.add(e.id);
        signatures.add(`${(e.title || '').toLowerCase().trim()}|${e.start?.getTime()}`);
    });

    syncedEvents.forEach(e => {
        const sig = `${(e.title || '').toLowerCase().trim()}|${e.start?.getTime()}`;
        if (!signatures.has(e.id) && !signatures.has(sig)) {
            signatures.add(e.id);
            signatures.add(sig);
            merged.push(e);
        }
    });

    const instructorMap = new Map<string, Instructor>();
    merged.forEach(e => {
       if (e.instructor && e.instructor.id) {
          instructorMap.set(e.instructor.id, e.instructor);
       }
    });
    const instructors = Array.from(instructorMap.values());

    if (searchQuery) {
        const lowerQ = searchQuery.toLowerCase();
        merged = merged.filter(e => 
            (e.title || '').toLowerCase().includes(lowerQ) || 
            (e.description || '').toLowerCase().includes(lowerQ) ||
            (e.instructor?.name || '').toLowerCase().includes(lowerQ)
        );
    }

    merged = merged.filter(e => {
        const cat = e.category || EventCategory.LEAD_GEN;
        return selectedCategories.includes(cat) || 
               (cat === EventCategory.SYNCED && selectedCategories.includes('Synced'));
    });

    if (advancedFilters.format === 'virtual') {
       merged = merged.filter(e => e.isVirtual);
    } else if (advancedFilters.format === 'in-person') {
       merged = merged.filter(e => !e.isVirtual);
    }

    if (advancedFilters.instructorIds.length > 0) {
       merged = merged.filter(e => e.instructor && advancedFilters.instructorIds.includes(e.instructor.id));
    }

    if (advancedFilters.marketCenterIds.length > 0) {
       merged = merged.filter(e => e.marketCenterId && advancedFilters.marketCenterIds.includes(e.marketCenterId));
    }

    if (showMySchedule && currentUser) {
       merged = merged.filter(e => e.attendees?.includes(currentUser.id));
    }

    return { filteredEvents: merged, uniqueInstructors: instructors };
  }, [localEvents, syncedEvents, selectedCategories, searchQuery, advancedFilters, showMySchedule, currentUser]);

  const featuredEvent = useMemo(() => {
    return filteredEvents.find(e => e.category === EventCategory.MASTERY) || filteredEvents[0];
  }, [filteredEvents]);

  const shortlistEvents = useMemo(() => {
    return filteredEvents.slice(1, 4);
  }, [filteredEvents]);

  const focusEvent = useMemo(() => {
    return filteredEvents.find(e => e.category === EventCategory.TECHNOLOGY) || filteredEvents[4] || filteredEvents[1];
  }, [filteredEvents]);

  const instructors = useMemo(() => {
    return uniqueInstructors.slice(0, 4);
  }, [uniqueInstructors]);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        let tempUser: User = {
          id: firebaseUser.uid,
          name: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Agent',
          email: firebaseUser.email || '',
          role: UserRole.AGENT
        };

        try {
          const userDocRef = doc(db, 'users', firebaseUser.uid);
          const userDoc = await getDoc(userDocRef);
          
          if (userDoc.exists()) {
            const data = userDoc.data();
            tempUser = {
              ...tempUser,
              role: data.role || tempUser.role,
              marketCenterId: data.marketCenterId
            };
          }

          const userRole = isSuperAdmin(tempUser) ? UserRole.SUPER_ADMIN : (isMCAdmin(tempUser) ? UserRole.MC_ADMIN : tempUser.role);
          const finalizedUser = { ...tempUser, role: userRole, avatar: firebaseUser.photoURL || undefined };
          setCurrentUser(finalizedUser);

          await setDoc(userDocRef, {
            name: finalizedUser.name,
            email: finalizedUser.email,
            role: finalizedUser.role,
            lastLogin: serverTimestamp()
          }, { merge: true });
        } catch (err) { 
          console.error("Firestore User Sync Error:", err); 
          // Fallback if firestore fails
          const userRole = isSuperAdmin(tempUser) ? UserRole.SUPER_ADMIN : (isMCAdmin(tempUser) ? UserRole.MC_ADMIN : UserRole.AGENT);
          setCurrentUser({ ...tempUser, role: userRole, avatar: firebaseUser.photoURL || undefined });
        }
      } else {
        setCurrentUser(null);
      }
    });
    return () => unsubscribe();
  }, []);

  // Real-time Firestore Listeners with Caching
  useEffect(() => {
    const eventsQuery = query(collection(db, 'events'), orderBy('start', 'asc'));
    const unsubEvents = onSnapshot(eventsQuery, (snapshot) => {
      let fetchedEvents = snapshot.docs.map(doc => {
        const data = doc.data();
        return {
          ...data,
          id: doc.id,
          start: data.start instanceof Timestamp ? data.start.toDate() : new Date(data.start),
          end: data.end instanceof Timestamp ? data.end.toDate() : new Date(data.end),
        } as TrainingEvent;
      });
      
      // Filter events: Show global events (no MC ID) AND events matching the user's MC ID
      if (currentUser && isSuperAdmin(currentUser)) {
        // Super Admins see everything, do not filter
      } else if (currentUser && currentUser.marketCenterId) {
        fetchedEvents = fetchedEvents.filter(e => !e.marketCenterId || e.marketCenterId === currentUser.marketCenterId);
      } else {
        // Guests and users without MC assigned just show global events
        fetchedEvents = fetchedEvents.filter(e => !e.marketCenterId);
      }
      
      setLocalEvents(fetchedEvents);
      setIsConnectingFirestore(false);
      
      // Update local storage cache
      localStorage.setItem(CACHE_KEY_LOCAL, JSON.stringify(fetchedEvents));
    }, (error) => {
      console.error("Firestore Events Error:", error);
      setIsConnectingFirestore(false);
    });

    const feedsQuery = query(collection(db, 'feeds'), orderBy('createdAt', 'desc'));
    const unsubFeeds = onSnapshot(feedsQuery, (snapshot) => {
      const feeds = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as CalendarFeed));
      setAuthorizedFeeds(feeds);
      feedsRef.current = feeds; 
    });

    const mcQuery = query(collection(db, 'market_centers'), orderBy('name', 'asc'));
    const unsubMC = onSnapshot(mcQuery, (snapshot) => {
      const mcs = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as MarketCenter));
      setMarketCenters(mcs);
    });

    const unsubSettings = onSnapshot(doc(db, 'settings', 'global'), (doc) => {
        if (doc.exists()) {
            const data = doc.data() as SystemSettings;
            if (data.categoryColors) setCategoryColors(prev => ({...prev, ...data.categoryColors}));
            if (data.currentThemeId) setCurrentTheme(data.currentThemeId);
        }
    });

    return () => { unsubEvents(); unsubFeeds(); unsubSettings(); };
  }, [currentUser]);

  useEffect(() => {
    if (currentTheme === 'editorial') document.body.setAttribute('data-theme', 'editorial');
    else document.body.removeAttribute('data-theme');
  }, [currentTheme]);

  // Sync Engine
  const handleSyncAllFeeds = useCallback(async () => {
    if (isSyncingRef.current) return;
    const feedsToSync = feedsRef.current;
    if (feedsToSync.length === 0) return;

    isSyncingRef.current = true;
    setIsSyncing(true);
    
    try {
      const syncPromises = feedsToSync.map(feed => 
        syncExternalFeed(feed.id, feed.url).catch(() => [] as TrainingEvent[])
      );

      const results = await Promise.all(syncPromises);
      const flattenedEvents = results.flat();
      
      setSyncedEvents(flattenedEvents);
      const now = new Date();
      setLastSyncedAt(now);

      // Persist to Cache
      localStorage.setItem(CACHE_KEY_SYNCED, JSON.stringify(flattenedEvents));
      localStorage.setItem(SYNC_META_KEY, now.toISOString());
    } catch (err: any) {
      console.error("[SyncEngine] Sync Error:", err);
    } finally {
      isSyncingRef.current = false;
      setIsSyncing(false);
      setShowSync(false);
    }
  }, []);

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout>;
    const scheduleNextSync = () => {
      timeoutId = setTimeout(async () => {
        await handleSyncAllFeeds();
        scheduleNextSync();
      }, SYNC_INTERVAL_MS);
    };
    timeoutId = setTimeout(() => { handleSyncAllFeeds().then(() => scheduleNextSync()); }, 1500);
    return () => clearTimeout(timeoutId);
  }, [handleSyncAllFeeds]);

  const handleLogout = async () => {
    try {
      await signOut(auth);
      setActiveView(ViewMode.MONTH);
    } catch (err) { console.error("Logout error", err); }
  };

  const guardedSetView = (view: ViewMode) => {
    if ([ViewMode.ADMIN_SCHEDULE, ViewMode.ADMIN_LIBRARY, ViewMode.ADMIN_FEEDS, ViewMode.ADMIN_MC, ViewMode.ADMIN_USERS, ViewMode.ADMIN_SETTINGS].includes(view)) {
      if (canViewAdminDashboard(currentUser)) setActiveView(view);
      else {
        setShowLogin(true);
        if (currentUser) setErrorMessage("Admin privileges required.");
      }
    } else setActiveView(view);
  };

  const toggleCategoryFilter = (category: string) => {
    setSelectedCategories(prev => prev.includes(category) ? prev.filter(c => c !== category) : [...prev, category]);
  };

  const toLocalISO = (date: Date) => {
    const offset = date.getTimezoneOffset() * 60000;
    const local = new Date(date.getTime() - offset);
    return local.toISOString().slice(0, 16);
  };

  const handleSaveEdit = async () => {
    if (!selectedEvent || !editForm.title || !editForm.start || !editForm.end) return;
    try {
        const eventRef = doc(db, 'events', selectedEvent.id);
        await updateDoc(eventRef, {
            ...editForm,
            start: Timestamp.fromDate(new Date(editForm.start!)),
            end: Timestamp.fromDate(new Date(editForm.end!))
        });
        setSelectedEvent({ ...selectedEvent, ...editForm } as TrainingEvent);
        setIsEditing(false);
    } catch (err) { setErrorMessage("Failed to save changes."); }
  };

  const handleDeleteEvent = async () => {
      if(!selectedEvent || !confirm("Delete this event?")) return;
      try {
          await deleteDoc(doc(db, 'events', selectedEvent.id));
          setSelectedEvent(null);
      } catch (err) { setErrorMessage("Delete failed."); }
  }

  const handleRSVP = async (eventToRSVP?: TrainingEvent) => {
    const targetEvent = eventToRSVP || selectedEvent;
    if (!currentUser || !targetEvent) {
      setShowLogin(true);
      return;
    }
    
    const isAttending = targetEvent.attendees?.includes(currentUser.id);
    
    // Capacity Check
    if (!isAttending && targetEvent.capacity && targetEvent.capacity > 0) {
      const currentAttendees = targetEvent.attendees?.length || 0;
      if (currentAttendees >= targetEvent.capacity) {
        setErrorMessage("This session is currently full.");
        return;
      }
    }

    if (targetEvent.source === 'synced') {
      try {
        const eventRef = doc(db, 'events', targetEvent.id);
        const eventSnap = await getDoc(eventRef);
        
        if (!eventSnap.exists()) {
          await setDoc(eventRef, {
            ...targetEvent,
            start: Timestamp.fromDate(new Date(targetEvent.start)),
            end: Timestamp.fromDate(new Date(targetEvent.end)),
            attendees: [currentUser.id]
          });
        } else {
          await updateDoc(eventRef, {
            attendees: isAttending ? arrayRemove(currentUser.id) : arrayUnion(currentUser.id)
          });
        }
        
        const updatedEvent = {
          ...targetEvent,
          attendees: isAttending 
            ? (targetEvent.attendees || []).filter(id => id !== currentUser.id)
            : [...(targetEvent.attendees || []), currentUser.id]
        };

        if (selectedEvent?.id === targetEvent.id) {
          setSelectedEvent(updatedEvent);
        }
      } catch (err) {
        console.error("RSVP Error:", err);
        setErrorMessage("Failed to update RSVP.");
      }
    } else {
      try {
        const eventRef = doc(db, 'events', targetEvent.id);
        
        await updateDoc(eventRef, {
          attendees: isAttending ? arrayRemove(currentUser.id) : arrayUnion(currentUser.id)
        });
        
        const updatedEvent = {
          ...targetEvent,
          attendees: isAttending 
            ? (targetEvent.attendees || []).filter(id => id !== currentUser.id)
            : [...(targetEvent.attendees || []), currentUser.id]
        };

        if (selectedEvent?.id === targetEvent.id) {
          setSelectedEvent(updatedEvent);
        }
      } catch (err) {
        console.error("RSVP Error:", err);
        setErrorMessage("Failed to update RSVP.");
      }
    }
  };

  const renderDescriptionWithLinks = (text: string) => {
    if (!text) return null;
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    const parts = text.split(urlRegex);
    return parts.map((part, i) => urlRegex.test(part) ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="text-primary font-bold underline break-all">{part}</a>
    ) : part);
  };

  const isEditorial = currentTheme === 'editorial';

  return (
    <Layout 
      activeView={activeView} onViewChange={guardedSetView} user={currentUser}
      onLoginClick={() => setShowLogin(true)} onLogout={handleLogout}
      onSyncClick={handleSyncAllFeeds} selectedCategories={selectedCategories}
      onCategoryToggle={toggleCategoryFilter} categoryColors={categoryColors}
      searchQuery={searchQuery} onSearchChange={setSearchQuery}
      showMySchedule={showMySchedule} onToggleMySchedule={setShowMySchedule}
      currentTheme={currentTheme} onThemeChange={setCurrentTheme}
    >
      {showLogin && <LoginModal onClose={() => setShowLogin(false)} onError={setErrorMessage} />}
      {showFilterModal && (
        <AdvancedFilterModal 
           isOpen={showFilterModal} onClose={() => setShowFilterModal(false)}
           filters={advancedFilters} onFilterChange={setAdvancedFilters}
           instructors={uniqueInstructors}
           marketCenters={marketCenters}
        />
      )}

      {currentTheme === 'editorial' && activeView === ViewMode.MONTH && !showMySchedule && (
        <div className="bg-white px-4 lg:px-10 pt-8 pb-12">
          {/* Hero Section */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-12 mb-20">
            <div className="xl:col-span-2 relative group overflow-hidden">
              <div className="aspect-[16/9] w-full bg-slate-100 overflow-hidden">
                <img 
                  src={featuredEvent?.instructor.avatar || "https://picsum.photos/seed/training/1200/800"} 
                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105" 
                  alt="Featured"
                  referrerPolicy="no-referrer"
                />
              </div>
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
              
              {/* Featured Event Card */}
              <div className="absolute top-12 left-12 w-80 bg-white p-8 shadow-2xl animate-slide-up">
                <div className="bg-primary text-white text-[10px] font-black tracking-[0.2em] px-3 py-1 inline-block mb-6 uppercase">Featured Event</div>
                <h2 className="text-3xl font-heading font-bold leading-tight mb-4 italic">
                  {featuredEvent?.title || "Bold Workshop: The Sales Mastery Series"}
                </h2>
                <div className="flex items-center gap-4 mb-6">
                  <img src={featuredEvent?.instructor.avatar} className="w-10 h-10 rounded-full border-2 border-slate-100" alt="" />
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest">{featuredEvent?.instructor.name}</p>
                    <p className="text-[10px] text-slate-400 font-bold italic">{featuredEvent?.instructor.role}</p>
                  </div>
                </div>
                <div className="space-y-2 mb-8">
                  <div className="flex items-center gap-2 text-slate-500">
                    <span className="material-icons text-sm">schedule</span>
                    <span className="text-[10px] font-bold uppercase tracking-widest">
                      {featuredEvent ? new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit' }).format(featuredEvent.start) : '02:00 PM'} — {featuredEvent ? new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit' }).format(featuredEvent.end) : '04:00 PM'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-500">
                    <span className="material-icons text-sm">place</span>
                    <span className="text-[10px] font-bold uppercase tracking-widest truncate">{featuredEvent?.location || "Training Room A / Global Stream"}</span>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button 
                    onClick={() => featuredEvent && handleRSVP(featuredEvent)}
                    className="flex-1 bg-kw-black text-white py-3 text-[10px] font-black uppercase tracking-widest hover:bg-primary transition-colors"
                  >
                    Register
                  </button>
                  <button 
                    onClick={() => featuredEvent && setSelectedEvent(featuredEvent)}
                    className="flex-1 border border-slate-200 py-3 text-[10px] font-black uppercase tracking-widest hover:bg-slate-50 transition-colors"
                  >
                    Details
                  </button>
                </div>
              </div>

              <div className="absolute bottom-12 right-12">
                <button className="w-12 h-12 rounded-full border border-white/40 text-white flex items-center justify-center hover:bg-white hover:text-black transition-all">
                  <span className="material-icons">arrow_forward</span>
                </button>
              </div>
            </div>

            {/* The Shortlist */}
            <div className="flex flex-col">
              <div className="flex items-center justify-between border-b border-black pb-4 mb-8">
                <h3 className="text-xs font-black uppercase tracking-[0.3em]">The Shortlist</h3>
              </div>
              <div className="space-y-12">
                {shortlistEvents.map((event, idx) => (
                  <div key={event.id} className="group cursor-pointer" onClick={() => setSelectedEvent(event)}>
                    <div className="flex items-baseline gap-2 mb-2">
                      <span className="text-primary font-bold text-[10px] italic">0{idx + 1} /</span>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{event.category}</span>
                    </div>
                    <h4 className="text-xl font-heading font-bold leading-tight group-hover:text-primary transition-colors mb-2">{event.title}</h4>
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                      {new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(event.start)} • {event.location}
                    </p>
                  </div>
                ))}
              </div>

              <div className="mt-auto pt-12">
                <div className="bg-slate-50 p-8 border border-slate-100 italic text-slate-600 text-sm leading-relaxed">
                  "Your business grows to the extent that you do."
                  <span className="block mt-4 text-[10px] font-black uppercase tracking-widest not-italic text-slate-400">— KW Education Philosophy</span>
                </div>
              </div>
            </div>
          </div>

          {/* Month Header */}
          <div className="flex items-baseline justify-between border-b border-black pb-4 mb-8">
            <h2 className="text-6xl font-heading font-bold tracking-tighter">
              {new Intl.DateTimeFormat('en-US', { month: 'long' }).format(currentDate)} <span className="italic font-normal text-slate-300">{currentDate.getFullYear()}</span>
            </h2>
            <div className="flex items-center gap-8">
              <button 
                onClick={() => setShowFilterModal(true)}
                className="text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-black transition-colors"
              >
                Filter By Category
              </button>
              <button 
                onClick={() => {
                  setAdvancedFilters(prev => ({
                    ...prev,
                    format: prev.format === 'virtual' ? 'all' : 'virtual'
                  }));
                }}
                className={`text-[10px] font-black uppercase tracking-widest transition-colors ${advancedFilters.format === 'virtual' ? 'text-primary' : 'text-slate-400 hover:text-black'}`}
              >
                Virtual Only
              </button>
              <div className="flex items-center gap-4 ml-4">
                <button onClick={() => {
                  const d = new Date(currentDate);
                  d.setMonth(d.getMonth() - 1);
                  setCurrentDate(d);
                }} className="p-1 hover:text-primary transition-colors">
                  <span className="material-icons">west</span>
                </button>
                <button onClick={() => {
                  const d = new Date(currentDate);
                  d.setMonth(d.getMonth() + 1);
                  setCurrentDate(d);
                }} className="p-1 hover:text-primary transition-colors">
                  <span className="material-icons">east</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className={`flex-1 flex flex-col min-h-0 ${currentTheme === 'editorial' ? 'bg-white px-4 lg:px-10' : ''}`}>
        {[ViewMode.MONTH, ViewMode.WEEK, ViewMode.DAY].includes(activeView) && (
          <>
            {!isEditorial && (
              <div className="px-6 pt-4 flex items-center justify-between text-[10px] font-black uppercase tracking-widest text-slate-400">
                <div className="flex items-center gap-4">
                  <span className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${isConnectingFirestore ? 'bg-slate-300' : 'bg-primary'}`}></span> 
                    {isConnectingFirestore ? 'Connecting to Cloud...' : 'Live Local Training'}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${isSyncing ? 'animate-pulse' : ''}`} style={{ backgroundColor: categoryColors[EventCategory.SYNCED] }}></span> 
                    {isSyncing ? 'Syncing Feeds...' : 'Synced Feeds'}
                  </span>
                </div>
                {lastSyncedAt && (
                  <div className="flex items-center gap-2">
                    <span className="material-icons text-xs">history</span>
                    Cached: {lastSyncedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                )}
              </div>
            )}
            <CalendarGrid 
              events={filteredEvents} viewMode={activeView} currentDate={currentDate}
              onDateChange={setCurrentDate} onEventClick={(e) => { setSelectedEvent(e); setIsEditing(false); setShowExportOptions(false); }}
              categoryColors={categoryColors} onFilterClick={() => setShowFilterModal(true)}
              currentTheme={currentTheme} user={currentUser}
            />
          </>
        )}

        {activeView === ViewMode.ON_DEMAND && <OnDemandLibrary user={currentUser} />}
        {isAdmin(currentUser) && [ViewMode.ADMIN_SCHEDULE, ViewMode.ADMIN_LIBRARY, ViewMode.ADMIN_FEEDS, ViewMode.ADMIN_MC, ViewMode.ADMIN_USERS, ViewMode.ADMIN_SETTINGS].includes(activeView) && (
          <AdminDashboard categoryColors={categoryColors} activeTab={activeView.split('_').slice(1).join('_')} user={currentUser} />
        )}

        {currentTheme === 'editorial' && activeView === ViewMode.MONTH && !showMySchedule && (
          <div className="bg-white py-24">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-12">
              {/* Faculty Section */}
              <div className="xl:col-span-1">
                <div className="flex items-center gap-4 border-b border-black pb-4 mb-8">
                  <div className="h-px bg-black flex-1" />
                  <h3 className="text-[10px] font-black uppercase tracking-[0.3em]">Faculty</h3>
                </div>
                <div className="space-y-12">
                  {instructors.map(instructor => (
                    <div 
                      key={instructor.id} 
                      className="group cursor-pointer"
                      onClick={() => {
                        setAdvancedFilters(prev => ({
                          ...prev,
                          instructorIds: prev.instructorIds.includes(instructor.id) 
                            ? prev.instructorIds.filter(id => id !== instructor.id)
                            : [...prev.instructorIds, instructor.id]
                        }));
                      }}
                    >
                      <div className={`aspect-[3/4] bg-slate-100 overflow-hidden mb-4 transition-all duration-500 ${advancedFilters.instructorIds.includes(instructor.id) ? 'grayscale-0 ring-2 ring-primary ring-offset-4' : 'grayscale hover:grayscale-0'}`}>
                        <img src={instructor.avatar} className="w-full h-full object-cover" alt={instructor.name} />
                      </div>
                      <h4 className={`text-xl font-heading font-bold italic transition-colors ${advancedFilters.instructorIds.includes(instructor.id) ? 'text-primary' : ''}`}>{instructor.name}</h4>
                      <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{instructor.role}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* In Focus Section */}
              <div className="xl:col-span-2">
                <div className="flex items-center gap-4 border-b border-black pb-4 mb-8">
                  <div className="h-px bg-black flex-1" />
                  <h3 className="text-[10px] font-black uppercase tracking-[0.3em]">In Focus</h3>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-12">
                  <div className="aspect-video bg-slate-100 overflow-hidden cursor-pointer" onClick={() => focusEvent && setSelectedEvent(focusEvent)}>
                    <img src={focusEvent?.instructor.avatar || "https://picsum.photos/seed/focus1/600/400"} className="w-full h-full object-cover" alt="" referrerPolicy="no-referrer" />
                  </div>
                  <div>
                    <span className="text-primary text-[10px] font-black uppercase tracking-widest mb-2 block">{focusEvent?.isVirtual ? 'Virtual' : 'In-Person'} Session</span>
                    <h4 className="text-2xl font-heading font-bold leading-tight mb-4 cursor-pointer hover:text-primary transition-colors" onClick={() => focusEvent && setSelectedEvent(focusEvent)}>
                      {focusEvent?.title || "Scaling Your Team in a Shifting Market"}
                    </h4>
                    <p className="text-sm text-slate-500 mb-6 leading-relaxed">
                      {focusEvent?.description.slice(0, 100)}... with {focusEvent?.instructor.name}.
                    </p>
                    <button 
                      onClick={() => focusEvent && handleRSVP(focusEvent)}
                      className="text-[10px] font-black uppercase tracking-widest border-b-2 border-black pb-1 hover:text-primary hover:border-primary transition-all"
                    >
                      {focusEvent?.attendees?.includes(currentUser?.id || '') ? 'Attending' : 'Register Session'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="text-right flex flex-col justify-center">
                    <span className="text-primary text-[10px] font-black uppercase tracking-widest mb-2 block">On-Demand</span>
                    <h4 className="text-2xl font-heading font-bold leading-tight mb-4">The Millionaire Real Estate Mindset</h4>
                    <p className="text-sm text-slate-500 mb-6 leading-relaxed">The core philosophy that powers the industry's highest earners.</p>
                    <button 
                      onClick={() => setActiveView(ViewMode.ON_DEMAND)}
                      className="text-[10px] font-black uppercase tracking-widest border-b-2 border-black pb-1 hover:text-primary hover:border-primary transition-all self-end"
                    >
                      Watch Archive
                    </button>
                  </div>
                  <div className="aspect-video bg-slate-50 flex items-center justify-center border border-slate-100 cursor-pointer hover:bg-slate-100 transition-colors" onClick={() => setActiveView(ViewMode.ON_DEMAND)}>
                    <span className="material-icons text-slate-200 text-6xl">videocam</span>
                  </div>
                </div>
              </div>

              {/* Sidebar Widgets */}
              <div className="xl:col-span-1 space-y-12">
                <div className="bg-primary p-8 text-white relative overflow-hidden group">
                  <div className="relative z-10">
                    <h3 className="text-4xl font-heading font-bold italic mb-4 leading-tight">Need Guidance?</h3>
                    <p className="text-sm text-white/80 mb-8 leading-relaxed">Our educational consultants are available to help you map your journey to mastery.</p>
                    <button className="w-full border border-white py-4 text-[10px] font-black uppercase tracking-widest hover:bg-white hover:text-primary transition-all">Book Consultation</button>
                  </div>
                  <div className="absolute -bottom-10 -right-10 text-white/10 text-9xl font-black italic select-none group-hover:scale-110 transition-transform duration-700">?</div>
                </div>

                <div className="border border-slate-200 p-8">
                  <h3 className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-8 border-b border-slate-100 pb-4">Training Metrics</h3>
                  <div className="space-y-6">
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs font-bold italic text-slate-500">Hours Completed</span>
                      <span className="text-2xl font-heading font-bold">42.5</span>
                    </div>
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs font-bold italic text-slate-500">Certifications</span>
                      <span className="text-2xl font-heading font-bold">04</span>
                    </div>
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs font-bold italic text-slate-500">Path to Mastery</span>
                      <span className="text-2xl font-heading font-bold text-primary">82%</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        {currentTheme === 'editorial' && (
          <footer className="bg-white border-t border-slate-100 py-16 mt-20">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-12">
              <div className="md:col-span-1">
                <span className="text-black font-black text-3xl tracking-tighter mb-4 block">KW.</span>
                <p className="text-[10px] text-slate-400 leading-relaxed max-w-xs">
                  TrainingConnect is the premier publication and educational portal for real estate excellence. Our mission is to empower professionals through world-class curricula and innovative insights.
                </p>
              </div>
              <div>
                <h4 className="text-[10px] font-black uppercase tracking-widest mb-6">Departments</h4>
                <ul className="space-y-3 text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                  <li className="hover:text-primary cursor-pointer transition-colors">Technology</li>
                  <li className="hover:text-primary cursor-pointer transition-colors">Luxury Division</li>
                  <li className="hover:text-primary cursor-pointer transition-colors">Commercial</li>
                  <li className="hover:text-primary cursor-pointer transition-colors">Expansion</li>
                </ul>
              </div>
              <div>
                <h4 className="text-[10px] font-black uppercase tracking-widest mb-6">Connect</h4>
                <ul className="space-y-3 text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                  <li className="hover:text-primary cursor-pointer transition-colors">Instagram</li>
                  <li className="hover:text-primary cursor-pointer transition-colors">LinkedIn</li>
                  <li className="hover:text-primary cursor-pointer transition-colors">Podcast</li>
                  <li className="hover:text-primary cursor-pointer transition-colors">Support</li>
                </ul>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">© 2024 Keller Williams Reality</p>
                <p className="text-[10px] font-black uppercase tracking-widest text-primary">All Rights Reserved. The Editorial Edition.</p>
              </div>
            </div>
          </footer>
        )}
      </div>

      {selectedEvent && (
        <div className="fixed inset-0 z-[60] flex justify-end">
          <div className="absolute inset-0 bg-kw-black/40 backdrop-blur-sm" onClick={() => setSelectedEvent(null)} />
          <div className={`relative w-full max-w-md bg-white h-full shadow-2xl animate-slide-left p-8 flex flex-col overflow-y-auto ${isEditorial ? 'border-l border-black' : 'rounded-l-3xl'}`}>
            <div className="flex justify-between items-start mb-6 shrink-0">
              <div className="flex items-center gap-2">
                 <span className={`px-3 py-1 text-[10px] font-black uppercase tracking-widest ${isEditorial ? 'bg-black text-white' : (selectedEvent.source === 'synced' ? 'bg-blue-100 text-blue-600 rounded' : 'bg-primary/10 text-primary rounded')}`}>
                    {selectedEvent.source === 'synced' ? 'External' : 'Local'}
                 </span>
                 {isEditing && <span className={`px-3 py-1 bg-yellow-100 text-yellow-700 text-[10px] font-black uppercase tracking-widest ${isEditorial ? '' : 'rounded'}`}>Editing</span>}
              </div>
              <div className="flex items-center gap-2">
                {isAdmin(currentUser) && selectedEvent.source !== 'synced' && !isEditing && (
                    <button onClick={() => { setEditForm(selectedEvent); setIsEditing(true); }} className="p-2 hover:bg-slate-100 rounded-full transition-all text-slate-400 hover:text-kw-black" title="Edit">
                        <span className="material-icons">edit</span>
                    </button>
                )}
                <button onClick={() => setSelectedEvent(null)} className="p-2 hover:bg-slate-100 rounded-full transition-all">
                    <span className="material-icons">close</span>
                </button>
              </div>
            </div>

            {isEditing ? (
                <div className="space-y-5">
                    <div>
                        <label className="block text-[10px] font-black uppercase text-slate-400 mb-1 tracking-widest">Title</label>
                        <input type="text" value={editForm.title} onChange={e => setEditForm({...editForm, title: e.target.value})} className={`w-full bg-slate-50 border-none px-4 py-3 font-bold text-sm outline-none ${isEditorial ? '' : 'rounded-xl'}`} />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-[10px] font-black uppercase text-slate-400 mb-1 tracking-widest">Start</label>
                            <input type="datetime-local" value={editForm.start ? toLocalISO(new Date(editForm.start)) : ''} onChange={e => setEditForm({...editForm, start: new Date(e.target.value)})} className={`w-full bg-slate-50 border-none px-3 py-3 font-bold text-xs outline-none ${isEditorial ? '' : 'rounded-xl'}`} />
                        </div>
                        <div>
                            <label className="block text-[10px] font-black uppercase text-slate-400 mb-1 tracking-widest">End</label>
                            <input type="datetime-local" value={editForm.end ? toLocalISO(new Date(editForm.end)) : ''} onChange={e => setEditForm({...editForm, end: new Date(e.target.value)})} className={`w-full bg-slate-50 border-none px-3 py-3 font-bold text-xs outline-none ${isEditorial ? '' : 'rounded-xl'}`} />
                        </div>
                    </div>
                    <div>
                        <label className="block text-[10px] font-black uppercase text-slate-400 mb-1 tracking-widest">Location</label>
                        <input type="text" value={editForm.location} onChange={e => setEditForm({...editForm, location: e.target.value})} className={`w-full bg-slate-50 border-none px-4 py-3 font-bold text-sm outline-none ${isEditorial ? '' : 'rounded-xl'}`} />
                    </div>
                    <div>
                        <label className="block text-[10px] font-black uppercase text-slate-400 mb-1 tracking-widest">Capacity (0 for unlimited)</label>
                        <input type="number" value={editForm.capacity || 0} onChange={e => setEditForm({...editForm, capacity: parseInt(e.target.value) || 0})} className={`w-full bg-slate-50 border-none px-4 py-3 font-bold text-sm outline-none ${isEditorial ? '' : 'rounded-xl'}`} />
                    </div>
                    <div>
                        <label className="block text-[10px] font-black uppercase text-slate-400 mb-1 tracking-widest">Thumbnail</label>
                        <div className="flex items-center gap-4">
                          {editForm.thumbnail && (
                            <img src={editForm.thumbnail} className="w-16 h-16 object-cover rounded-lg border border-slate-200" alt="Thumbnail" />
                          )}
                          <input 
                            type="file" 
                            accept="image/*"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                try {
                                  const url = await uploadThumbnail(editForm.id || 'temp', file, 'event');
                                  setEditForm({...editForm, thumbnail: url});
                                } catch (err) {
                                  console.error('Thumbnail upload failed', err);
                                }
                              }
                            }}
                            className="text-xs font-bold text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-black file:bg-primary/10 file:text-primary hover:file:bg-primary/20"
                          />
                        </div>
                    </div>
                    <div className="flex gap-3 pt-4">
                        <button onClick={handleSaveEdit} className={`flex-1 bg-primary text-white py-3 font-black uppercase tracking-widest text-xs ${isEditorial ? '' : 'rounded-xl'}`}>Save</button>
                        <button onClick={() => setIsEditing(false)} className={`px-6 bg-slate-100 text-slate-600 py-3 font-bold text-xs uppercase tracking-widest ${isEditorial ? '' : 'rounded-xl'}`}>Cancel</button>
                    </div>
                    <button onClick={handleDeleteEvent} className="text-red-400 text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2 mx-auto pt-4">
                        <span className="material-icons text-sm">delete</span> Delete
                    </button>
                </div>
            ) : (
                <div className="animate-in fade-in duration-300">
                    <div className="mb-8">
                      {selectedEvent.thumbnail && (
                        <div className={`w-full h-48 mb-6 overflow-hidden ${isEditorial ? 'border border-black' : 'rounded-3xl shadow-lg'}`}>
                          <img src={selectedEvent.thumbnail} className="w-full h-full object-cover" alt="Event Thumbnail" />
                        </div>
                      )}
                      <h2 className={`text-3xl font-heading font-black tracking-tight mb-2 leading-tight ${isEditorial ? 'italic' : 'text-kw-black'}`} style={{ color: !isEditorial && selectedEvent.category !== EventCategory.SYNCED ? categoryColors[selectedEvent.category] : undefined }}>{selectedEvent.title}</h2>
                      <div className="flex items-center gap-3">
                        <span className={`w-3 h-3 shadow-sm ${isEditorial ? '' : 'rounded-full'}`} style={{ backgroundColor: categoryColors[selectedEvent.category] || categoryColors[EventCategory.SYNCED] }}></span>
                        <span className="text-sm font-bold text-slate-500">{selectedEvent.category}</span>
                      </div>
                    </div>

                    <div className={`flex items-center gap-4 mb-8 p-4 bg-slate-50 border ${isEditorial ? 'border-black' : 'rounded-2xl border-primary/5'}`}>
                      <div className={`w-14 h-14 overflow-hidden border-2 border-white shadow-md shrink-0 ${isEditorial ? '' : 'rounded-full'}`}>
                        <img src={selectedEvent.instructor.avatar} className="w-full h-full object-cover" alt="Instructor" />
                      </div>
                      <div>
                        <p className="text-lg font-bold">{selectedEvent.instructor.name}</p>
                        <p className="text-xs text-slate-500 font-medium italic">{selectedEvent.instructor.role}</p>
                      </div>
                    </div>

                    <div className="space-y-6 mb-12">
                      <div className="flex items-start gap-4">
                        <div className={`p-3 flex items-center justify-center shrink-0 ${isEditorial ? 'bg-black text-white' : 'bg-slate-100 rounded-xl text-slate-500'}`}><span className="material-icons">schedule</span></div>
                        <div>
                          <p className="text-sm font-bold">{new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(selectedEvent.start)}</p>
                          <p className="text-sm font-medium text-slate-500">{new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(selectedEvent.start)} - {new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(selectedEvent.end)}</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-4">
                        <div className={`p-3 flex items-center justify-center shrink-0 ${isEditorial ? 'bg-black text-white' : 'bg-slate-100 rounded-xl text-slate-500'}`}><span className="material-icons">location_on</span></div>
                        <p className="text-sm font-bold break-all">{selectedEvent.location}</p>
                      </div>
                      <div className="flex items-start gap-4">
                        <div className={`p-3 flex items-center justify-center shrink-0 ${isEditorial ? 'bg-black text-white' : 'bg-slate-100 rounded-xl text-slate-500'}`}><span className="material-icons">description</span></div>
                        <div className="w-full text-sm font-medium text-slate-600 leading-relaxed whitespace-pre-wrap">{renderDescriptionWithLinks(selectedEvent.description)}</div>
                      </div>
                      <div className="flex items-start gap-4">
                        <div className={`p-3 flex items-center justify-center shrink-0 ${isEditorial ? 'bg-black text-white' : 'bg-slate-100 rounded-xl text-slate-500'}`}><span className="material-icons">group</span></div>
                        <div className="w-full text-sm font-medium text-slate-600 leading-relaxed">
                          {selectedEvent.attendees?.length || 0} {selectedEvent.capacity ? `/ ${selectedEvent.capacity}` : ''} Attending
                        </div>
                      </div>
                    </div>

                    <div className="mt-auto pt-6 flex flex-col gap-4">
                        {(!currentUser || !selectedEvent.attendees?.includes(currentUser.id)) && selectedEvent.capacity && selectedEvent.capacity > 0 && (selectedEvent.attendees?.length || 0) >= selectedEvent.capacity ? (
                          <div className={`w-full py-4 bg-slate-100 text-slate-400 font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 ${isEditorial ? '' : 'rounded-2xl'}`}>
                            <span className="material-icons text-sm">block</span>
                            Session Full
                          </div>
                        ) : (
                          <button 
                            onClick={() => handleRSVP()} 
                            className={`w-full py-4 font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 transition-all ${
                              currentUser && selectedEvent.attendees?.includes(currentUser.id)
                                ? 'bg-green-100 text-green-700 border border-green-200 hover:bg-red-50 hover:text-red-600 hover:border-red-200 group'
                                : 'bg-primary text-white hover:bg-red-700'
                            } ${isEditorial ? '' : 'rounded-2xl'}`}
                          >
                            <span className="material-icons text-sm">
                              {currentUser && selectedEvent.attendees?.includes(currentUser.id) ? 'check_circle' : 'event_available'}
                            </span>
                            {currentUser && selectedEvent.attendees?.includes(currentUser.id) 
                              ? <><span className="group-hover:hidden">Attending</span><span className="hidden group-hover:inline">Cancel RSVP</span></> 
                              : 'RSVP Now'}
                          </button>
                        )}
                        <div className="flex gap-4">
                          {selectedEvent.registrationLink && (
                              <a href={selectedEvent.registrationLink} target="_blank" rel="noopener noreferrer" className={`flex-1 py-4 bg-slate-100 text-slate-700 hover:bg-slate-200 font-black text-xs uppercase tracking-widest text-center ${isEditorial ? '' : 'rounded-2xl'}`}>Join Session</a>
                          )}
                          <button onClick={() => downloadIcsFile(selectedEvent)} className={`flex-1 py-4 bg-kw-black text-white hover:bg-black font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 ${isEditorial ? '' : 'rounded-2xl'}`}>
                             <span className="material-icons text-sm">download</span> Save to iCal
                          </button>
                        </div>
                    </div>
                </div>
            )}
          </div>
        </div>
      )}
    </Layout>
  );
};

export default App;
