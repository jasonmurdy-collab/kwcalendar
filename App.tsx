
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp, collection, onSnapshot, query, orderBy, Timestamp } from "firebase/firestore";
import { auth, db } from './services/firebase';
import Layout from './components/Layout';
import CalendarGrid from './components/CalendarGrid';
import AdminDashboard from './components/AdminDashboard';
import OnDemandLibrary from './components/OnDemandLibrary';
import LoginModal from './components/LoginModal';
import SyncModal from './components/SyncModal';
import { ViewMode, TrainingEvent, User, UserRole, CalendarFeed, EventCategory } from './types';
import { INSTRUCTORS } from './constants';
import { generateGoogleCalendarUrl, downloadIcsFile } from './services/calendarExport';
import { isAdmin, canViewAdminDashboard } from './services/permissions';
import { syncExternalFeed } from './services/calendarSyncService';

const SYNC_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes

const App: React.FC = () => {
  const [activeView, setActiveView] = useState<ViewMode>(ViewMode.MONTH);
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  const [localEvents, setLocalEvents] = useState<TrainingEvent[]>([]);
  const [syncedEvents, setSyncedEvents] = useState<TrainingEvent[]>([]);
  const [authorizedFeeds, setAuthorizedFeeds] = useState<CalendarFeed[]>([]);
  
  // Filtering State
  const [selectedCategories, setSelectedCategories] = useState<string[]>([
    EventCategory.LEAD_GEN,
    EventCategory.TECHNOLOGY,
    EventCategory.LUXURY,
    EventCategory.COMMERCIAL,
    EventCategory.OFFICE_MEETING,
    EventCategory.NETWORKING,
    EventCategory.SYNCED
  ]);

  // Selection & Editing State
  const [selectedEvent, setSelectedEvent] = useState<TrainingEvent | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<Partial<TrainingEvent>>({});

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [showLogin, setShowLogin] = useState(false);
  const [showSync, setShowSync] = useState(false);
  const [showExportOptions, setShowExportOptions] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  const feedsRef = useRef<CalendarFeed[]>([]);

  // --- Duplicate Detection & Merging ---
  const filteredEvents = useMemo(() => {
    // 1. Merge Lists: Prioritize Local events over Synced
    const merged: TrainingEvent[] = [...localEvents];
    const signatures = new Set<string>();

    // Add local event signatures (Title + Start Time)
    localEvents.forEach(e => {
        signatures.add(`${e.title.toLowerCase().trim()}|${e.start.getTime()}`);
    });

    // Add Synced events ONLY if they don't match an existing signature
    syncedEvents.forEach(e => {
        const sig = `${e.title.toLowerCase().trim()}|${e.start.getTime()}`;
        if (!signatures.has(sig)) {
            signatures.add(sig);
            merged.push(e);
        }
    });

    // 2. Apply Category Filters
    return merged.filter(e => {
        // If event is strictly SYNCED category, check if SYNCED is selected.
        // If auto-categorized (e.g. Technology), check if TECHNOLOGY is selected.
        return selectedCategories.includes(e.category) || 
               (e.category === EventCategory.SYNCED && selectedCategories.includes('Synced'));
    });
  }, [localEvents, syncedEvents, selectedCategories]);

  // 1. Auth & User Profile Persistence
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        const tempUser: User = {
          id: firebaseUser.uid,
          name: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Agent',
          email: firebaseUser.email || '',
          role: UserRole.GUEST
        };

        const userRole = isAdmin(tempUser) ? UserRole.ADMIN : UserRole.GUEST;
        const finalizedUser = {
          ...tempUser,
          role: userRole,
          avatar: firebaseUser.photoURL || undefined
        };

        setCurrentUser(finalizedUser);

        try {
          const userDocRef = doc(db, 'users', firebaseUser.uid);
          const userSnapshot = await getDoc(userDocRef);

          if (!userSnapshot.exists()) {
            await setDoc(userDocRef, {
              name: finalizedUser.name,
              email: finalizedUser.email,
              role: finalizedUser.role,
              lastLogin: serverTimestamp(),
              createdAt: serverTimestamp()
            });
          } else {
            await setDoc(userDocRef, {
              lastLogin: serverTimestamp(),
              role: finalizedUser.role
            }, { merge: true });
          }
        } catch (err) {
          console.error("Firestore User Sync Error:", err);
        }
      } else {
        setCurrentUser(null);
      }
    });

    return () => unsubscribe();
  }, []);

  // 2. Data Subscriptions
  useEffect(() => {
    const eventsQuery = query(collection(db, 'events'), orderBy('start', 'asc'));
    const unsubEvents = onSnapshot(eventsQuery, (snapshot) => {
      const fetchedEvents = snapshot.docs.map(doc => {
        const data = doc.data();
        return {
          ...data,
          id: doc.id,
          start: data.start instanceof Timestamp ? data.start.toDate() : new Date(data.start),
          end: data.end instanceof Timestamp ? data.end.toDate() : new Date(data.end),
        } as TrainingEvent;
      });
      setLocalEvents(fetchedEvents);
    }, (error) => {
      console.error("Firestore Events Error:", error);
      if (auth.currentUser) {
        setErrorMessage("Unable to load live events. Database access restricted.");
      }
    });

    const feedsQuery = query(collection(db, 'feeds'), orderBy('createdAt', 'desc'));
    const unsubFeeds = onSnapshot(feedsQuery, (snapshot) => {
      const feeds = snapshot.docs.map(doc => ({
        ...doc.data(),
        id: doc.id
      } as CalendarFeed));
      setAuthorizedFeeds(feeds);
      feedsRef.current = feeds; 
    });

    return () => { unsubEvents(); unsubFeeds(); };
  }, []);

  // 3. Sync Logic (Manual & Background)
  const handleSyncAllFeeds = useCallback(async () => {
    if (isSyncing) return;
    
    const feedsToSync = feedsRef.current;
    if (feedsToSync.length === 0) return;

    setIsSyncing(true);
    
    try {
      const newSyncedEvents: TrainingEvent[] = [];
      let successCount = 0;
      
      for (const feed of feedsToSync) {
        try {
          const feedEvents = await syncExternalFeed(feed.id, feed.url);
          newSyncedEvents.push(...feedEvents);
          successCount++;
        } catch (feedErr) {
          console.warn(`[SyncEngine] Failed to sync feed ${feed.name}:`, feedErr);
        }
      }
      
      setSyncedEvents(newSyncedEvents);
      setLastSyncedAt(new Date());
      
      if (successCount < feedsToSync.length) {
         setErrorMessage("Some feeds could not be synced. Check the feed URLs.");
      }

    } catch (err: any) {
      console.error("[SyncEngine] Sync Error:", err);
      setErrorMessage(err.message || "Failed to refresh calendar feeds.");
    } finally {
      setIsSyncing(false);
      setShowSync(false);
    }
  }, [isSyncing]);

  useEffect(() => {
    const initialSyncTimer = setTimeout(() => {
      handleSyncAllFeeds();
    }, 2000);

    const interval = setInterval(() => {
      handleSyncAllFeeds();
    }, SYNC_INTERVAL_MS);

    return () => {
      clearTimeout(initialSyncTimer);
      clearInterval(interval);
    };
  }, [handleSyncAllFeeds]);

  const handleLogout = async () => {
    try {
      await signOut(auth);
      setActiveView(ViewMode.MONTH);
      setSyncedEvents([]); 
    } catch (err) {
      console.error("Logout error", err);
    }
  };

  const guardedSetView = (view: ViewMode) => {
    if (view === ViewMode.ADMIN) {
      if (canViewAdminDashboard(currentUser)) {
        setActiveView(ViewMode.ADMIN);
      } else {
        setShowLogin(true);
        if (currentUser) setErrorMessage("Admin privileges required for Command Console.");
      }
    } else {
      setActiveView(view);
    }
  };

  // --- Filtering Handlers ---
  const toggleCategoryFilter = (category: string) => {
    setSelectedCategories(prev => {
        if (prev.includes(category)) {
            return prev.filter(c => c !== category);
        } else {
            return [...prev, category];
        }
    });
  };

  // --- Editing Handlers ---
  const toLocalISO = (date: Date) => {
    const offset = date.getTimezoneOffset() * 60000;
    const local = new Date(date.getTime() - offset);
    return local.toISOString().slice(0, 16);
  };

  const startEditing = () => {
    if (!selectedEvent) return;
    setEditForm({
      title: selectedEvent.title,
      description: selectedEvent.description,
      category: selectedEvent.category,
      location: selectedEvent.location,
      instructor: selectedEvent.instructor,
      isVirtual: selectedEvent.isVirtual,
      start: selectedEvent.start,
      end: selectedEvent.end
    });
    setIsEditing(true);
  };

  const handleSaveEdit = async () => {
    if (!selectedEvent || !editForm.title || !editForm.start || !editForm.end) return;
    
    try {
        const eventRef = doc(db, 'events', selectedEvent.id);
        await updateDoc(eventRef, {
            ...editForm,
            start: Timestamp.fromDate(new Date(editForm.start)),
            end: Timestamp.fromDate(new Date(editForm.end))
        });
        
        // Optimistic UI update
        const updatedEvent = { ...selectedEvent, ...editForm } as TrainingEvent;
        setSelectedEvent(updatedEvent);
        setIsEditing(false);
        setErrorMessage(null); // Clear any errors
    } catch (err) {
        console.error("Failed to update event:", err);
        setErrorMessage("Failed to save changes. Permission denied?");
    }
  };

  const handleDeleteEvent = async () => {
      if(!selectedEvent || !confirm("Are you sure you want to permanently delete this event?")) return;
      try {
          await deleteDoc(doc(db, 'events', selectedEvent.id));
          setSelectedEvent(null);
          setIsEditing(false);
      } catch (err) {
          console.error("Delete failed:", err);
          setErrorMessage("Failed to delete event.");
      }
  }

  return (
    <Layout 
      activeView={activeView} 
      onViewChange={guardedSetView}
      user={currentUser}
      onLoginClick={() => setShowLogin(true)}
      onLogout={handleLogout}
      onSyncClick={handleSyncAllFeeds}
      selectedCategories={selectedCategories}
      onCategoryToggle={toggleCategoryFilter}
    >
      {showLogin && <LoginModal onClose={() => setShowLogin(false)} onError={setErrorMessage} />}
      {showSync && (
        <SyncModal 
          onClose={() => setShowSync(false)} 
          onSyncTrigger={handleSyncAllFeeds} 
          isSyncing={isSyncing}
        />
      )}

      {errorMessage && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[200] bg-kw-black text-white px-6 py-4 rounded-2xl shadow-2xl flex items-center gap-4 animate-in slide-in-from-bottom-4 duration-300">
          <span className="material-icons text-primary">error_outline</span>
          <p className="text-sm font-bold">{errorMessage}</p>
          <button onClick={() => setErrorMessage(null)} className="ml-4 opacity-50 hover:opacity-100 transition-opacity">
            <span className="material-icons text-sm">close</span>
          </button>
        </div>
      )}

      <div className="flex-1 flex flex-col min-h-0">
        {[ViewMode.MONTH, ViewMode.WEEK, ViewMode.DAY].includes(activeView) && (
          <>
            <div className="px-8 pt-4 flex items-center justify-between text-[10px] font-black uppercase tracking-widest text-slate-400">
              <div className="flex items-center gap-4">
                 <span className="flex items-center gap-2">
                   <span className="w-2 h-2 rounded-full bg-primary"></span> Live Local Training
                 </span>
                 <span className="flex items-center gap-2">
                   <span className="w-2 h-2 rounded-full bg-blue-500"></span> Synced Feeds
                 </span>
              </div>
              {lastSyncedAt && (
                <div className="flex items-center gap-2">
                  <span className="material-icons text-xs">history</span>
                  Last Synced: {lastSyncedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </div>
              )}
            </div>
            {/* Pass filtered events instead of allEvents */}
            <CalendarGrid 
              events={filteredEvents} 
              viewMode={activeView}
              currentDate={currentDate}
              onDateChange={setCurrentDate}
              onEventClick={(e) => {
                setSelectedEvent(e);
                setIsEditing(false);
                setShowExportOptions(false);
              }} 
            />
          </>
        )}

        {activeView === ViewMode.ON_DEMAND && <OnDemandLibrary />}

        {activeView === ViewMode.ADMIN && canViewAdminDashboard(currentUser) && (
          <AdminDashboard />
        )}
      </div>

      {selectedEvent && (
        <div className="fixed inset-0 z-[60] flex justify-end">
          <div className="absolute inset-0 bg-kw-black/40 backdrop-blur-sm" onClick={() => setSelectedEvent(null)} />
          <div className="relative w-full max-w-md bg-white h-full shadow-2xl animate-slide-left p-8 flex flex-col overflow-y-auto">
            
            <div className="flex justify-between items-start mb-6">
              <div className="flex items-center gap-2">
                 <span className={`px-3 py-1 rounded text-[10px] font-black uppercase tracking-widest ${selectedEvent.source === 'synced' ? 'bg-blue-100 text-blue-600' : 'bg-primary/10 text-primary'}`}>
                    {selectedEvent.source === 'synced' ? 'External' : 'Local'}
                 </span>
                 {isEditing && <span className="px-3 py-1 bg-yellow-100 text-yellow-700 rounded text-[10px] font-black uppercase tracking-widest">Editing</span>}
              </div>
              <div className="flex items-center gap-2">
                {currentUser?.role === UserRole.ADMIN && selectedEvent.source !== 'synced' && !isEditing && (
                    <button onClick={startEditing} className="p-2 hover:bg-slate-100 rounded-full transition-all text-slate-400 hover:text-kw-black" title="Edit Event">
                        <span className="material-icons">edit</span>
                    </button>
                )}
                <button onClick={() => setSelectedEvent(null)} className="p-2 hover:bg-slate-100 rounded-full transition-all">
                    <span className="material-icons">close</span>
                </button>
              </div>
            </div>

            {isEditing ? (
                <div className="space-y-5 animate-in fade-in duration-300">
                    <div>
                        <label className="block text-[10px] font-black uppercase text-slate-400 mb-1 tracking-widest">Title</label>
                        <input 
                            type="text" 
                            value={editForm.title} 
                            onChange={e => setEditForm({...editForm, title: e.target.value})}
                            className="w-full bg-slate-50 border-none rounded-xl px-4 py-3 font-bold text-sm focus:ring-2 focus:ring-primary/40 outline-none"
                        />
                    </div>
                    
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-[10px] font-black uppercase text-slate-400 mb-1 tracking-widest">Start</label>
                            <input 
                                type="datetime-local" 
                                value={editForm.start ? toLocalISO(new Date(editForm.start)) : ''}
                                onChange={e => setEditForm({...editForm, start: new Date(e.target.value)})}
                                className="w-full bg-slate-50 border-none rounded-xl px-3 py-3 font-bold text-xs focus:ring-2 focus:ring-primary/40 outline-none"
                            />
                        </div>
                        <div>
                            <label className="block text-[10px] font-black uppercase text-slate-400 mb-1 tracking-widest">End</label>
                            <input 
                                type="datetime-local" 
                                value={editForm.end ? toLocalISO(new Date(editForm.end)) : ''}
                                onChange={e => setEditForm({...editForm, end: new Date(e.target.value)})}
                                className="w-full bg-slate-50 border-none rounded-xl px-3 py-3 font-bold text-xs focus:ring-2 focus:ring-primary/40 outline-none"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                           <label className="block text-[10px] font-black uppercase text-slate-400 mb-1 tracking-widest">Category</label>
                           <select 
                             value={editForm.category}
                             onChange={e => setEditForm({...editForm, category: e.target.value as EventCategory})}
                             className="w-full bg-slate-50 border-none rounded-xl px-3 py-3 font-bold text-xs focus:ring-2 focus:ring-primary/40 outline-none"
                           >
                              {Object.values(EventCategory).filter(c => c !== EventCategory.SYNCED).map(cat => <option key={cat} value={cat}>{cat}</option>)}
                           </select>
                        </div>
                        <div>
                           <label className="block text-[10px] font-black uppercase text-slate-400 mb-1 tracking-widest">Instructor</label>
                           <select 
                             value={editForm.instructor?.id}
                             onChange={e => setEditForm({...editForm, instructor: INSTRUCTORS.find(i => i.id === e.target.value)})}
                             className="w-full bg-slate-50 border-none rounded-xl px-3 py-3 font-bold text-xs focus:ring-2 focus:ring-primary/40 outline-none"
                           >
                              {INSTRUCTORS.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
                           </select>
                        </div>
                    </div>

                    <div>
                        <label className="block text-[10px] font-black uppercase text-slate-400 mb-1 tracking-widest">Location</label>
                        <input 
                            type="text" 
                            value={editForm.location} 
                            onChange={e => setEditForm({...editForm, location: e.target.value})}
                            className="w-full bg-slate-50 border-none rounded-xl px-4 py-3 font-bold text-sm focus:ring-2 focus:ring-primary/40 outline-none"
                        />
                    </div>
                    
                    <div>
                        <label className="block text-[10px] font-black uppercase text-slate-400 mb-1 tracking-widest">Description</label>
                        <textarea 
                            rows={4}
                            value={editForm.description} 
                            onChange={e => setEditForm({...editForm, description: e.target.value})}
                            className="w-full bg-slate-50 border-none rounded-xl px-4 py-3 font-medium text-sm focus:ring-2 focus:ring-primary/40 outline-none"
                        />
                    </div>

                    <div className="flex gap-3 pt-4">
                        <button onClick={handleSaveEdit} className="flex-1 bg-primary text-white py-3 rounded-xl font-black uppercase tracking-widest text-xs hover:bg-red-600 transition-colors">Save Changes</button>
                        <button onClick={() => setIsEditing(false)} className="px-6 bg-slate-100 text-slate-600 py-3 rounded-xl font-bold text-xs uppercase tracking-widest hover:bg-slate-200 transition-colors">Cancel</button>
                    </div>

                    <div className="pt-4 border-t border-slate-100 mt-4 text-center">
                        <button onClick={handleDeleteEvent} className="text-red-400 text-xs font-bold hover:text-red-600 uppercase tracking-widest flex items-center justify-center gap-2 mx-auto">
                            <span className="material-icons text-sm">delete_forever</span> Delete Event
                        </button>
                    </div>
                </div>
            ) : (
                <div className="animate-in fade-in duration-300">
                    <div className="mb-8">
                    <h2 className="text-3xl font-black tracking-tight text-kw-black mb-2">{selectedEvent.title}</h2>
                    <div className="flex items-center gap-3">
                        <span className={`w-3 h-3 rounded-full shadow-sm ${selectedEvent.source === 'synced' ? 'bg-blue-400' : 'bg-primary'}`}></span>
                        <span className="text-sm font-bold text-slate-500">{selectedEvent.category}</span>
                    </div>
                    </div>

                    <div className="flex items-center gap-4 mb-8 p-4 bg-slate-50 rounded-2xl border border-primary/5">
                    <div className="w-14 h-14 rounded-full overflow-hidden border-2 border-white shadow-md">
                        <img src={selectedEvent.instructor.avatar} className="w-full h-full object-cover" alt="Instructor" />
                    </div>
                    <div>
                        <p className="text-lg font-bold">{selectedEvent.instructor.name}</p>
                        <p className="text-xs text-slate-500 font-medium italic">{selectedEvent.instructor.role}</p>
                    </div>
                    </div>

                    <div className="space-y-6 mb-12">
                    <div className="flex items-start gap-4">
                        <div className="p-3 bg-slate-100 rounded-xl text-slate-500"><span className="material-icons">schedule</span></div>
                        <div>
                        <p className="text-[10px] font-black uppercase text-slate-400 tracking-widest mb-1">Date & Time</p>
                        <p className="text-sm font-bold">{new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(selectedEvent.start)}</p>
                        <p className="text-sm font-medium text-slate-500">
                            {new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(selectedEvent.start)} - 
                            {new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(selectedEvent.end)}
                        </p>
                        </div>
                    </div>

                    <div className="flex items-start gap-4">
                        <div className="p-3 bg-slate-100 rounded-xl text-slate-500">
                        <span className="material-icons">{selectedEvent.isVirtual ? 'videocam' : 'location_on'}</span>
                        </div>
                        <div>
                        <p className="text-[10px] font-black uppercase text-slate-400 tracking-widest mb-1">Location</p>
                        <p className="text-sm font-bold">{selectedEvent.location}</p>
                        </div>
                    </div>

                    <div className="flex items-start gap-4">
                        <div className="p-3 bg-slate-100 rounded-xl text-slate-500"><span className="material-icons">description</span></div>
                        <div>
                        <p className="text-[10px] font-black uppercase text-slate-400 tracking-widest mb-1">Description</p>
                        <p className="text-sm font-medium text-slate-600 leading-relaxed">{selectedEvent.description}</p>
                        </div>
                    </div>
                    </div>

                    {selectedEvent.source === 'synced' && (
                    <div className="mb-8 p-4 bg-blue-50 border border-blue-100 rounded-2xl flex items-center gap-3">
                        <span className="material-icons text-blue-500">info</span>
                        <p className="text-[10px] font-bold text-blue-800">This event is read-only. Changes must be made in the source calendar.</p>
                    </div>
                    )}

                    <div className="mt-auto relative">
                    <div className="grid grid-cols-2 gap-4">
                        <button className="py-4 bg-primary text-white rounded-2xl font-black text-xs uppercase tracking-[0.2em] shadow-lg hover:bg-primary/90 transition-all">
                        RSVP Now
                        </button>
                        <div className="relative">
                        <button 
                            onClick={() => setShowExportOptions(!showExportOptions)}
                            className="w-full py-4 bg-kw-black text-white rounded-2xl font-black text-xs uppercase tracking-[0.2em] shadow-lg hover:bg-black transition-all flex items-center justify-center gap-2"
                        >
                            Export <span className="material-icons text-sm">{showExportOptions ? 'expand_more' : 'expand_less'}</span>
                        </button>
                        {showExportOptions && (
                            <div className="absolute bottom-full left-0 right-0 mb-4 bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden z-10 animate-in slide-in-from-bottom-2">
                            <div className="p-2 space-y-1">
                                <a href={generateGoogleCalendarUrl(selectedEvent)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 p-3 hover:bg-slate-50 rounded-xl text-xs font-bold text-slate-700">
                                <img src="https://cdn-icons-png.flaticon.com/512/2991/2991148.png" className="w-4 h-4" alt="" /> Google Calendar
                                </a>
                                <button onClick={() => downloadIcsFile(selectedEvent)} className="w-full flex items-center gap-3 p-3 hover:bg-slate-50 rounded-xl text-xs font-bold text-slate-700">
                                <span className="material-icons text-slate-400 text-base">download</span> iCal / Apple
                                </button>
                            </div>
                            </div>
                        )}
                        </div>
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
