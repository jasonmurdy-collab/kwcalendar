
import React, { useState, useEffect, useRef } from 'react';
import { collection, addDoc, onSnapshot, query, orderBy, deleteDoc, doc, Timestamp, serverTimestamp, updateDoc, setDoc, getDoc } from 'firebase/firestore';
import { db } from '../services/firebase';
import { TrainingEvent, EventCategory, OnDemandSession, ResourceLink, CalendarFeed, MarketCenter, User, UserRole } from '../types';
import { INSTRUCTORS } from '../constants';
import { extractEventDetails } from '../services/geminiService';
import { isSuperAdmin } from '../services/permissions';
import Papa from 'papaparse';

type AdminTab = 'live' | 'ondemand' | 'feeds' | 'market_centers' | 'users' | 'settings';

interface AdminDashboardProps {
  categoryColors?: Record<string, string>;
  activeTab: string;
  user?: User | null;
}

const AdminDashboard: React.FC<AdminDashboardProps> = ({ categoryColors: initialColors, activeTab: initialTab, user }) => {
  // We use the prop directly, effectively lifting the state to parent
  const activeTab = initialTab as AdminTab;
  
  // Real-time lists from Firestore
  const [eventsList, setEventsList] = useState<TrainingEvent[]>([]);
  const [libraryList, setLibraryList] = useState<OnDemandSession[]>([]);
  const [feedsList, setFeedsList] = useState<CalendarFeed[]>([]);
  const [mcList, setMcList] = useState<MarketCenter[]>([]);
  const [usersList, setUsersList] = useState<User[]>([]);

  // Form states
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editingLibraryId, setEditingLibraryId] = useState<string | null>(null);
  const [editingFeedId, setEditingFeedId] = useState<string | null>(null);

  const [aiInput, setAiInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  
  const [formData, setFormData] = useState<any>({
    title: '',
    description: '',
    category: EventCategory.LEAD_GEN,
    location: '',
    isVirtual: false,
    instructor: INSTRUCTORS[0],
    registrationLink: '',
    capacity: 0,
    date: new Date().toISOString().split('T')[0],
    startTime: '09:00',
    endTime: '10:00',
    marketCenterId: ''
  });

  const [onDemandData, setOnDemandData] = useState<Partial<OnDemandSession>>({
    title: '',
    description: '',
    thumbnail: '',
    videoUrl: '',
    category: 'Marketing',
    duration: '00:00',
    resources: [],
    marketCenterId: ''
  });
  const [newResource, setNewResource] = useState<ResourceLink>({ label: '', url: '' });

  const [newFeed, setNewFeed] = useState({ name: '', url: '' });
  const [isSyncingFeed, setIsSyncingFeed] = useState(false);
  const [showFeedHelp, setShowFeedHelp] = useState(false);

  const [newMC, setNewMC] = useState({ number: '', name: '', location: '', logo: '', description: '', website: '', phone: '', email: '' });
  const [selectedMC, setSelectedMC] = useState<MarketCenter | null>(null);
  const [editingMCId, setEditingMCId] = useState<string | null>(null);
  const [isMcModalOpen, setIsMcModalOpen] = useState(false);
  const [isLibraryModalOpen, setIsLibraryModalOpen] = useState(false);
  
  // Settings State
  const [settingsColors, setSettingsColors] = useState<Record<string, string>>(initialColors || {});
  const [currentThemeId, setCurrentThemeId] = useState<'modern' | 'editorial'>('modern');

  // User Management State
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [showCreateUserModal, setShowCreateUserModal] = useState(false);
  const [newUser, setNewUser] = useState({ name: '', email: '', role: UserRole.AGENT, marketCenterId: '' });
  const [userMcFilter, setUserMcFilter] = useState<string>('all');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialColors) setSettingsColors(initialColors);
    
    // Fetch current theme manually to initialize local state
    getDoc(doc(db, 'settings', 'global')).then(snap => {
        if(snap.exists() && snap.data().currentThemeId) {
            setCurrentThemeId(snap.data().currentThemeId);
        }
    });
  }, [initialColors]);

  // Load Events, Library, Feeds, and MCs from Firestore
  useEffect(() => {
    const qEvents = query(collection(db, 'events'), orderBy('start', 'desc'));
    const unsubEvents = onSnapshot(qEvents, (snapshot) => {
      let events = snapshot.docs.map(doc => ({
        ...doc.data(),
        id: doc.id,
        start: doc.data().start?.toDate() || new Date(),
        end: doc.data().end?.toDate() || new Date()
      } as TrainingEvent));
      
      // Filter for MC Admin
      if (!isSuperAdmin(user || null) && user?.marketCenterId) {
        events = events.filter(e => e.marketCenterId === user.marketCenterId);
      }
      
      setEventsList(events);
    });

    const qLibrary = query(collection(db, 'on_demand'), orderBy('createdAt', 'desc'));
    const unsubLibrary = onSnapshot(qLibrary, (snapshot) => {
      let library = snapshot.docs.map(doc => ({
        ...doc.data(),
        id: doc.id
      } as OnDemandSession));
      
      // Filter for MC Admin
      if (!isSuperAdmin(user || null) && user?.marketCenterId) {
        library = library.filter(l => l.marketCenterId === user.marketCenterId);
      }
      
      setLibraryList(library);
    });

    const qFeeds = query(collection(db, 'feeds'), orderBy('createdAt', 'desc'));
    const unsubFeeds = onSnapshot(qFeeds, (snapshot) => {
      setFeedsList(snapshot.docs.map(doc => ({
        ...doc.data(),
        id: doc.id
      } as CalendarFeed)));
    });

    const qMC = query(collection(db, 'market_centers'), orderBy('number', 'asc'));
    const unsubMC = onSnapshot(qMC, (snapshot) => {
        setMcList(snapshot.docs.map(doc => ({
            ...doc.data(),
            id: doc.id
        } as MarketCenter)));
    }, (error) => {
        console.warn("Error fetching Market Centers (Permissions?):", error);
    });

    let unsubUsers = () => {};
    if (isSuperAdmin(user || null)) {
      const qUsers = query(collection(db, 'users'));
      unsubUsers = onSnapshot(qUsers, (snapshot) => {
        setUsersList(snapshot.docs.map(doc => ({
          ...doc.data(),
          id: doc.id
        } as User)));
      }, (error) => {
        console.warn("Error fetching Users:", error);
      });
    }

    return () => { unsubEvents(); unsubLibrary(); unsubFeeds(); unsubMC(); unsubUsers(); };
  }, [user]);

  const handleAiExtract = async () => {
    if (!aiInput.trim()) return;
    setIsProcessing(true);
    const result = await extractEventDetails(aiInput);
    if (result) {
      setFormData(prev => ({
        ...prev,
        title: result.title || '',
        description: result.description || '',
        category: result.category as EventCategory || EventCategory.LEAD_GEN,
        location: result.location || '',
        isVirtual: result.isVirtual || false
      }));
    }
    setIsProcessing(false);
  };

  const startEditEvent = (event: TrainingEvent) => {
    setFormData({
      title: event.title,
      description: event.description,
      category: event.category,
      location: event.location,
      isVirtual: event.isVirtual,
      instructor: event.instructor,
      registrationLink: event.registrationLink || '',
      capacity: event.capacity || 0,
      date: event.start.toISOString().split('T')[0],
      startTime: event.start.toTimeString().slice(0, 5),
      endTime: event.end.toTimeString().slice(0, 5),
      marketCenterId: event.marketCenterId || ''
    });
    setEditingEventId(event.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEdit = () => {
    setEditingEventId(null);
    setFormData({ 
      title: '', 
      description: '', 
      category: EventCategory.LEAD_GEN, 
      location: '', 
      isVirtual: false, 
      instructor: INSTRUCTORS[0], 
      registrationLink: '', 
      capacity: 0,
      date: new Date().toISOString().split('T')[0],
      startTime: '09:00',
      endTime: '10:00',
      marketCenterId: ''
    });
  };

  const startEditLibrary = (item: OnDemandSession) => {
      setOnDemandData({
          title: item.title,
          description: item.description,
          thumbnail: item.thumbnail,
          videoUrl: item.videoUrl,
          category: item.category,
          duration: item.duration,
          resources: item.resources || [],
          marketCenterId: item.marketCenterId || ''
      });
      setEditingLibraryId(item.id);
      setIsLibraryModalOpen(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEditLibrary = () => {
      setEditingLibraryId(null);
      setOnDemandData({ title: '', description: '', thumbnail: '', videoUrl: '', category: 'Marketing', duration: '00:00', resources: [], marketCenterId: '' });
      setIsLibraryModalOpen(false);
  };

  const startEditFeed = (feed: CalendarFeed) => {
      setNewFeed({ name: feed.name, url: feed.url });
      setEditingFeedId(feed.id);
      window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEditFeed = () => {
      setEditingFeedId(null);
      setNewFeed({ name: '', url: '' });
  }

  const handleLiveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const startDateTime = new Date(`${formData.date}T${formData.startTime}`);
      const endDateTime = new Date(`${formData.date}T${formData.endTime}`);

      // If user is MC Admin, force their MC ID. Otherwise use selected or null.
      const finalMcId = !isSuperAdmin(user || null) ? (user?.marketCenterId || null) : (formData.marketCenterId || null);

      const payload = {
        title: formData.title || 'Untitled Event',
        description: formData.description || '',
        category: formData.category || EventCategory.LEAD_GEN,
        location: formData.location || 'TBD',
        instructor: formData.instructor || INSTRUCTORS[0],
        isVirtual: formData.isVirtual || false,
        registrationLink: formData.registrationLink || '',
        capacity: formData.capacity || 0,
        start: Timestamp.fromDate(startDateTime),
        end: Timestamp.fromDate(endDateTime),
        marketCenterId: finalMcId,
        ...(editingEventId ? {} : { source: 'local', createdAt: serverTimestamp() })
      };

      if (editingEventId) {
        await updateDoc(doc(db, 'events', editingEventId), payload);
        alert("Event updated successfully!");
        cancelEdit();
      } else {
        await addDoc(collection(db, 'events'), payload);
        alert("Event published successfully!");
        cancelEdit();
      }
      setAiInput('');
    } catch (err) {
      console.error(err);
      alert("Error saving event.");
    }
  };

  const handleOnDemandSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      // If user is MC Admin, force their MC ID. Otherwise use selected or null.
      const finalMcId = !isSuperAdmin(user || null) ? (user?.marketCenterId || null) : (onDemandData.marketCenterId || null);

      const payload = {
        title: onDemandData.title || '',
        description: onDemandData.description || '',
        thumbnail: onDemandData.thumbnail || `https://picsum.photos/seed/${Date.now()}/400/225`,
        videoUrl: onDemandData.videoUrl || '#',
        duration: onDemandData.duration || '00:00',
        category: onDemandData.category || 'General',
        resources: onDemandData.resources || [],
        marketCenterId: finalMcId,
      };

      if (editingLibraryId) {
          await updateDoc(doc(db, 'on_demand', editingLibraryId), payload);
          alert("Session updated successfully!");
          cancelEditLibrary();
      } else {
          await addDoc(collection(db, 'on_demand'), {
              ...payload,
              date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
              createdAt: serverTimestamp()
          });
          setOnDemandData({ title: '', description: '', thumbnail: '', videoUrl: '', category: 'Marketing', duration: '00:00', resources: [] });
          alert("Session archived to library!");
      }
      setIsLibraryModalOpen(false);
    } catch (err) {
      console.error(err);
      alert("Error saving to library.");
    }
  };

  const handleFeedSubmit = async () => {
    if (!newFeed.name || !newFeed.url) {
      alert("Please provide both a feed name and a valid iCal URL.");
      return;
    }
    setIsSyncingFeed(true);
    try {
      if (editingFeedId) {
          await updateDoc(doc(db, 'feeds', editingFeedId), {
              name: newFeed.name,
              url: newFeed.url,
              status: 'syncing', // Trigger re-sync in service if needed
              lastSync: 'Updated, waiting for sync...'
          });
          alert("Feed updated!");
          cancelEditFeed();
      } else {
          await addDoc(collection(db, 'feeds'), {
            name: newFeed.name,
            url: newFeed.url,
            status: 'active',
            lastSync: 'Awaiting sync...',
            createdAt: serverTimestamp()
          });
          setNewFeed({ name: '', url: '' });
          alert("Calendar source authorized!");
      }
    } catch (err) {
      console.error(err);
      alert("Failed to save feed.");
    } finally {
      setIsSyncingFeed(false);
    }
  };

  const handleAddMC = async () => {
      if(!newMC.number || !newMC.name) {
          alert("Number and Name are required.");
          return;
      }
      try {
          const payload = {
              number: newMC.number,
              name: newMC.name,
              location: newMC.location,
              logo: newMC.logo || `https://ui-avatars.com/api/?name=${encodeURIComponent(newMC.name)}&background=e21d24&color=fff`,
              description: newMC.description,
              website: newMC.website,
              phone: newMC.phone,
              email: newMC.email,
              createdAt: editingMCId ? undefined : serverTimestamp()
          };

          if (editingMCId) {
              await updateDoc(doc(db, 'market_centers', editingMCId), payload);
              alert("Market Center updated successfully!");
              setEditingMCId(null);
          } else {
              await addDoc(collection(db, 'market_centers'), payload);
              alert("Market Center added successfully!");
          }
          setNewMC({ number: '', name: '', location: '', logo: '', description: '', website: '', phone: '', email: '' });
          setIsMcModalOpen(false);
      } catch (err) {
          console.error(err);
          alert("Failed to save Market Center");
      }
  };

  const startEditMC = (mc: MarketCenter) => {
      setNewMC({
          number: mc.number,
          name: mc.name,
          location: mc.location,
          logo: mc.logo,
          description: mc.description || '',
          website: mc.website || '',
          phone: mc.phone || '',
          email: mc.email || ''
      });
      setEditingMCId(mc.id);
      setSelectedMC(null); // Close profile modal
      setIsMcModalOpen(true); // Open edit modal
      window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const addResource = () => {
    if (!newResource.label || !newResource.url) return;
    setOnDemandData({
      ...onDemandData,
      resources: [...(onDemandData.resources || []), newResource]
    });
    setNewResource({ label: '', url: '' });
  };

  const deleteEvent = async (id: string) => {
    if (confirm("Delete this event?")) await deleteDoc(doc(db, 'events', id));
  };

  const deleteLibraryItem = async (id: string) => {
    if (confirm("Remove this session from library?")) await deleteDoc(doc(db, 'on_demand', id));
  };

  const deleteFeed = async (id: string) => {
    if (confirm("Remove this calendar integration?")) await deleteDoc(doc(db, 'feeds', id));
  };

  const deleteMC = async (id: string) => {
      if(confirm("Remove this Market Center? Events associated via sync will revert to generic host.")) await deleteDoc(doc(db, 'market_centers', id));
  };

  const handleSaveSettings = async () => {
      try {
          await setDoc(doc(db, 'settings', 'global'), { 
            categoryColors: settingsColors,
            currentThemeId: currentThemeId 
          }, { merge: true });
          alert("Settings saved successfully!");
      } catch (err) {
          console.error("Failed to save settings", err);
          alert("Failed to save settings");
      }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUser.name || !newUser.email) {
      alert("Name and Email are required.");
      return;
    }

    try {
      // Check if user already exists
      const existingUser = usersList.find(u => u.email.toLowerCase() === newUser.email.toLowerCase());
      if (existingUser) {
        alert("A user with this email already exists.");
        return;
      }

      const userRef = doc(collection(db, 'users'));
      await setDoc(userRef, {
        name: newUser.name,
        email: newUser.email.toLowerCase(),
        role: newUser.role,
        marketCenterId: newUser.marketCenterId || null,
        createdAt: serverTimestamp()
      });

      alert("User created successfully!");
      setShowCreateUserModal(false);
      setNewUser({ name: '', email: '', role: UserRole.AGENT, marketCenterId: '' });
    } catch (err) {
      console.error("Error creating user:", err);
      alert("Failed to create user.");
    }
  };

  const handleBulkImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    setImportProgress(0);

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const data = results.data as any[];
        let successCount = 0;
        let errorCount = 0;

        for (let i = 0; i < data.length; i++) {
          const row = data[i];
          const name = row.Name || row.name || row.Fullname;
          const email = (row.Email || row.email)?.toLowerCase();
          const roleStr = (row.Role || row.role || 'agent').toLowerCase();
          const mcNumber = row.MarketCenterNumber || row.mc_number;

          if (!name || !email) {
            errorCount++;
            continue;
          }

          // Map role
          let role = UserRole.AGENT;
          if (roleStr === 'mc_admin' || roleStr === 'mc admin') role = UserRole.MC_ADMIN;
          if (roleStr === 'super_admin' || roleStr === 'super admin') role = UserRole.SUPER_ADMIN;

          // Map MC Number to ID
          let mcId = null;
          if (mcNumber) {
            const mc = mcList.find(m => m.number === mcNumber.toString());
            if (mc) mcId = mc.id;
          }

          try {
            // Check if user exists
            const existingUser = usersList.find(u => u.email === email);
            if (!existingUser) {
              const userRef = doc(collection(db, 'users'));
              await setDoc(userRef, {
                name,
                email,
                role,
                marketCenterId: mcId,
                createdAt: serverTimestamp()
              });
              successCount++;
            } else {
              // Update existing user
              await updateDoc(doc(db, 'users', existingUser.id), {
                name,
                role,
                marketCenterId: mcId
              });
              successCount++;
            }
          } catch (err) {
            console.error(`Error importing ${email}:`, err);
            errorCount++;
          }

          setImportProgress(Math.round(((i + 1) / data.length) * 100));
        }

        alert(`Import complete! ${successCount} users processed, ${errorCount} errors.`);
        setIsImporting(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      },
      error: (err) => {
        console.error("CSV Parsing Error:", err);
        alert("Failed to parse CSV file.");
        setIsImporting(false);
      }
    });
  };

  const downloadTemplate = () => {
    const csvContent = "Name,Email,Role,MarketCenterNumber\nJohn Doe,john@example.com,agent,1172\nJane Smith,jane@kw.com,mc_admin,1172";
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", "agent_import_template.csv");
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSeedData = async () => {
    if (!confirm("This will add sample events and library items. Continue?")) return;
    
    try {
      const sampleEvents = [
        {
          title: "Mastery: Scaling Your Business",
          description: "Learn the advanced strategies for scaling your real estate team.",
          category: EventCategory.MASTERY,
          location: "Zoom Room A",
          instructor: INSTRUCTORS[0],
          isVirtual: true,
          registrationLink: "https://zoom.us",
          capacity: 50,
          start: Timestamp.fromDate(new Date(Date.now() + 86400000)),
          end: Timestamp.fromDate(new Date(Date.now() + 86400000 + 3600000)),
          source: 'local',
          createdAt: serverTimestamp()
        },
        {
          title: "Tech Tuesday: Command Basics",
          description: "Get started with the core features of KW Command.",
          category: EventCategory.TECHNOLOGY,
          location: "Training Room 1",
          instructor: INSTRUCTORS[1],
          isVirtual: false,
          capacity: 20,
          start: Timestamp.fromDate(new Date(Date.now() + 172800000)),
          end: Timestamp.fromDate(new Date(Date.now() + 172800000 + 7200000)),
          source: 'local',
          createdAt: serverTimestamp()
        },
        {
          title: "Luxury Listing Presentation",
          description: "Master the art of the high-end listing presentation.",
          category: EventCategory.LUXURY,
          location: "Conference Center",
          instructor: INSTRUCTORS[2],
          isVirtual: false,
          capacity: 30,
          start: Timestamp.fromDate(new Date(Date.now() + 259200000)),
          end: Timestamp.fromDate(new Date(Date.now() + 259200000 + 3600000)),
          source: 'local',
          createdAt: serverTimestamp()
        }
      ];

      for (const event of sampleEvents) {
        await addDoc(collection(db, 'events'), event);
      }

      const sampleLibrary = [
        {
          title: "Q4 Market Update",
          description: "A comprehensive look at the market trends from last quarter.",
          thumbnail: "https://picsum.photos/seed/q4/400/225",
          videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          duration: "45:00",
          category: "Marketing",
          date: "Oct 15, 2025",
          resources: [{ label: "Slide Deck", url: "#" }],
          createdAt: serverTimestamp()
        }
      ];

      for (const item of sampleLibrary) {
        await addDoc(collection(db, 'on_demand'), item);
      }

      alert("Sample data seeded successfully!");
    } catch (err) {
      console.error("Seeding Error:", err);
      alert("Failed to seed data.");
    }
  };

  return (
    <div className="p-8 max-w-7xl mx-auto w-full">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8 mb-12">
        <div className="flex items-center gap-6">
          <div className="w-16 h-16 bg-kw-black text-white rounded-3xl shadow-2xl flex items-center justify-center rotate-3 border-4 border-white/10 shrink-0">
            <span className="material-icons text-3xl">terminal</span>
          </div>
          <div>
            <h2 className="text-4xl font-heading font-black tracking-tighter uppercase leading-none mb-2">Market Center <span className="text-primary">Console</span></h2>
            <div className="flex items-center gap-3">
              <span className="flex h-2 w-2 rounded-full bg-green-500 animate-pulse"></span>
              <p className="text-slate-500 font-bold text-sm tracking-tight">Database Connected • Command Ready</p>
            </div>
          </div>
        </div>
      </div>

      <div className="animate-in fade-in slide-in-from-bottom-6 duration-700">
        {activeTab === 'live' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-10">
            <div className="xl:col-span-5 space-y-8">
              <div className={`p-8 rounded-[3rem] border shadow-xl relative overflow-hidden transition-colors ${editingEventId ? 'bg-yellow-50 border-yellow-200' : 'bg-white border-primary/10'}`}>
                <div className="relative z-10">
                  <div className="flex items-center justify-between mb-8">
                    <div className="flex items-center gap-4">
                      <div className={`w-12 h-12 text-white rounded-2xl flex items-center justify-center shadow-lg ${editingEventId ? 'bg-yellow-500 shadow-yellow-500/20' : 'bg-primary shadow-primary/20'}`}>
                        <span className="material-icons">{editingEventId ? 'edit' : 'add_task'}</span>
                      </div>
                      <h3 className="text-xl font-black tracking-tight">{editingEventId ? 'Edit Event' : 'Deploy New Training'}</h3>
                    </div>
                    {editingEventId && (
                      <button onClick={cancelEdit} className="text-xs font-bold text-slate-400 hover:text-red-500 uppercase tracking-widest">
                        Cancel
                      </button>
                    )}
                  </div>

                  <form onSubmit={handleLiveSubmit} className="space-y-6">
                    {/* ... Form fields identical to before, just ensured update handled by handleLiveSubmit ... */}
                    <div className="space-y-4">
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 tracking-widest ml-1">Title</label>
                        <input 
                          required
                          type="text" 
                          value={formData.title}
                          onChange={e => setFormData({...formData, title: e.target.value})}
                          className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                          placeholder="Event name..."
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 tracking-widest ml-1">Category</label>
                          <select 
                            value={formData.category}
                            onChange={e => setFormData({...formData, category: e.target.value as EventCategory})}
                            className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                          >
                            {Object.values(EventCategory).filter(c => c !== EventCategory.SYNCED).map(cat => <option key={cat} value={cat}>{cat}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 tracking-widest ml-1">Instructor</label>
                          <select 
                            value={formData.instructor?.id}
                            onChange={e => setFormData({...formData, instructor: INSTRUCTORS.find(i => i.id === e.target.value)})}
                            className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                          >
                            {INSTRUCTORS.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
                          </select>
                        </div>
                      </div>
                      
                      {isSuperAdmin(user || null) && (
                        <div>
                          <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 tracking-widest ml-1">Market Center (Optional)</label>
                          <select 
                            value={formData.marketCenterId || ''}
                            onChange={e => setFormData({...formData, marketCenterId: e.target.value === '' ? null : e.target.value})}
                            className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                          >
                            <option value="">Global (All Market Centers)</option>
                            {mcList.map(mc => <option key={mc.id} value={mc.id}>{mc.number} - {mc.name}</option>)}
                          </select>
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 tracking-widest ml-1">Date</label>
                          <input 
                            type="date" 
                            value={formData.date}
                            onChange={e => setFormData({...formData, date: e.target.value})}
                            className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 tracking-widest ml-1">Start Time</label>
                          <input 
                            type="time" 
                            value={formData.startTime}
                            onChange={e => setFormData({...formData, startTime: e.target.value})}
                            className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 tracking-widest ml-1">End Time</label>
                          <input 
                            type="time" 
                            value={formData.endTime}
                            onChange={e => setFormData({...formData, endTime: e.target.value})}
                            className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 tracking-widest ml-1">Location Details</label>
                        <input 
                          type="text" 
                          value={formData.location}
                          onChange={e => setFormData({...formData, location: e.target.value})}
                          className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                          placeholder="Zoom link or Room #"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 tracking-widest ml-1">Registration/Zoom Link</label>
                        <input 
                          type="text" 
                          value={formData.registrationLink}
                          onChange={e => setFormData({...formData, registrationLink: e.target.value})}
                          className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                          placeholder="https://..."
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 tracking-widest ml-1">Capacity (0 for unlimited)</label>
                        <input 
                          type="number" 
                          value={formData.capacity}
                          onChange={e => setFormData({...formData, capacity: parseInt(e.target.value) || 0})}
                          className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                          placeholder="e.g. 50"
                        />
                      </div>
                       <div>
                        <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 tracking-widest ml-1">Description</label>
                        <textarea 
                          rows={3}
                          value={formData.description}
                          onChange={e => setFormData({...formData, description: e.target.value})}
                          className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                          placeholder="Event details..."
                        />
                      </div>
                    </div>
                    <button type="submit" className={`w-full py-5 text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-2xl hover:brightness-110 active:scale-95 transition-all ${editingEventId ? 'bg-yellow-500' : 'bg-primary'}`}>
                      {editingEventId ? 'Update Event' : 'Publish to Firestore'}
                    </button>
                  </form>
                </div>
              </div>
              
              {!editingEventId && (
                <div className="bg-slate-900 p-8 rounded-[3rem] text-white shadow-2xl relative overflow-hidden group">
                   <div className="relative z-10">
                     <div className="flex items-center gap-3 mb-6">
                        <span className="material-icons text-primary">auto_awesome</span>
                        <h4 className="text-xs font-black uppercase tracking-widest text-slate-400">Gemini Intelligence</h4>
                     </div>
                     <textarea 
                      value={aiInput}
                      onChange={(e) => setAiInput(e.target.value)}
                      className="w-full h-32 bg-white/5 border-white/10 rounded-2xl p-5 text-sm outline-none focus:ring-2 focus:ring-primary/40 mb-6 placeholder:text-slate-600 font-medium"
                      placeholder="Paste email text or flyers here..."
                    />
                    <button onClick={handleAiExtract} disabled={isProcessing} className="w-full py-4 bg-white text-kw-black rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-slate-100 transition-all flex items-center justify-center gap-3">
                      {isProcessing ? <div className="w-4 h-4 border-2 border-kw-black/10 border-t-kw-black rounded-full animate-spin"></div> : 'Extract Data Schema'}
                    </button>
                   </div>
                </div>
              )}
            </div>

            <div className="xl:col-span-7">
              <h3 className="text-sm font-black uppercase tracking-widest text-slate-400 mb-6 ml-4">Scheduled in Database ({eventsList.length})</h3>
              <div className="space-y-4 max-h-[850px] overflow-y-auto pr-2 custom-scrollbar">
                {eventsList.map(event => (
                  <div key={event.id} className="bg-white p-6 rounded-[2.5rem] border border-slate-100 shadow-sm hover:shadow-xl transition-all group flex items-center gap-8">
                    <div className="w-16 h-16 rounded-2xl bg-slate-50 flex flex-col items-center justify-center border border-slate-100 group-hover:bg-primary/5 group-hover:border-primary/20 transition-colors">
                      <span className="text-[10px] font-black text-slate-400 uppercase leading-none mb-1">Date</span>
                      <span className="text-2xl font-black text-kw-black group-hover:text-primary transition-colors">{event.start.getDate()}</span>
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-1">
                        <span className="px-2 py-0.5 bg-slate-100 text-slate-500 text-[9px] font-black uppercase rounded tracking-tighter">{event.category}</span>
                      </div>
                      <h4 className="font-bold text-slate-900 text-lg leading-tight">{event.title}</h4>
                      <p className="text-xs text-slate-400 font-medium mt-1">
                        {event.instructor.name} • {event.location} • {event.start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-all">
                      <button onClick={() => startEditEvent(event)} className="p-3 bg-slate-50 text-slate-400 rounded-xl hover:bg-yellow-50 hover:text-yellow-600 transition-all">
                        <span className="material-icons text-xl">edit</span>
                      </button>
                      <button onClick={() => deleteEvent(event.id)} className="p-3 bg-slate-50 text-slate-400 rounded-xl hover:bg-red-50 hover:text-red-500 transition-all">
                        <span className="material-icons text-xl">delete</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'ondemand' && (
          <div className="max-w-6xl mx-auto space-y-10">
              <div className="flex justify-between items-center mb-8">
                  <h3 className="text-2xl font-black tracking-tight">Library Catalog</h3>
                  <button onClick={() => { setIsLibraryModalOpen(true); setEditingLibraryId(null); setOnDemandData({ title: '', description: '', thumbnail: '', videoUrl: '', category: 'Marketing', duration: '00:00', resources: [] }); }} className="px-6 py-3 bg-primary text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl hover:bg-primary/90 transition-all">
                      + Publish Recording
                  </button>
              </div>

              <div className="bg-white rounded-[3rem] border border-slate-100 shadow-xl overflow-hidden">
                  <div className="p-8 border-b border-slate-50 flex items-center justify-between bg-slate-50/50">
                    <h3 className="text-sm font-black uppercase tracking-widest text-slate-400">Library Catalog ({libraryList.length})</h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="border-b border-slate-50">
                          <th className="px-8 py-5 text-[10px] font-black uppercase text-slate-400">Session</th>
                          <th className="px-8 py-5 text-[10px] font-black uppercase text-slate-400">Category</th>
                          <th className="px-8 py-5 text-[10px] font-black uppercase text-slate-400">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {libraryList.map(item => (
                          <tr key={item.id} className="hover:bg-slate-50/50 transition-colors group">
                            <td className="px-8 py-6">
                              <div className="flex items-center gap-4">
                                <div className="w-20 aspect-video rounded-lg overflow-hidden border border-slate-100">
                                  <img src={item.thumbnail} className="w-full h-full object-cover" alt="" />
                                </div>
                                <div className="font-bold text-slate-900">{item.title}</div>
                              </div>
                            </td>
                            <td className="px-8 py-6">
                              <span className="px-3 py-1 bg-slate-100 text-slate-500 rounded-full text-[10px] font-black uppercase">{item.category}</span>
                            </td>
                            <td className="px-8 py-6">
                              <div className="flex items-center gap-2">
                                <button onClick={() => startEditLibrary(item)} className="p-2 text-slate-300 hover:text-yellow-600 transition-colors"><span className="material-icons text-lg">edit</span></button>
                                <button onClick={() => deleteLibraryItem(item.id)} className="p-2 text-slate-300 hover:text-red-500 transition-colors"><span className="material-icons text-lg">delete</span></button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
               </div>

              {/* Library Add/Edit Modal */}
              {isLibraryModalOpen && (
                  <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setIsLibraryModalOpen(false)}>
                      <div className="bg-white p-8 rounded-[3rem] max-w-xl w-full shadow-2xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                          <h3 className="text-xl font-black tracking-tight mb-6">{editingLibraryId ? 'Edit Session' : 'Publish Recording'}</h3>
                          <form onSubmit={handleOnDemandSubmit} className="space-y-6">
                              <div>
                                <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 ml-1">Session Title</label>
                                <input 
                                  required
                                  type="text" 
                                  value={onDemandData.title}
                                  onChange={e => setOnDemandData({...onDemandData, title: e.target.value})}
                                  className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                                  placeholder="e.g. Q4 Market Update"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 ml-1">Video Stream URL</label>
                                <input required type="text" value={onDemandData.videoUrl} onChange={e => setOnDemandData({...onDemandData, videoUrl: e.target.value})} className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold" />
                              </div>
                              <div>
                                <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 ml-1">Category</label>
                                <select 
                                  value={onDemandData.category}
                                  onChange={e => setOnDemandData({...onDemandData, category: e.target.value})}
                                  className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                                >
                                  {['Marketing', 'Technology', 'Luxury', 'Commercial', 'General', 'Mastery'].map(cat => (
                                    <option key={cat} value={cat}>{cat}</option>
                                  ))}
                                </select>
                              </div>
                              
                              {isSuperAdmin(user || null) && (
                                <div>
                                  <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 ml-1">Market Center (Optional)</label>
                                  <select 
                                    value={onDemandData.marketCenterId || ''}
                                    onChange={e => setOnDemandData({...onDemandData, marketCenterId: e.target.value === '' ? null : e.target.value})}
                                    className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                                  >
                                    <option value="">Global (All Market Centers)</option>
                                    {mcList.map(mc => <option key={mc.id} value={mc.id}>{mc.number} - {mc.name}</option>)}
                                  </select>
                                </div>
                              )}

                              <div>
                                <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 ml-1">Description</label>
                                <textarea 
                                  value={onDemandData.description} 
                                  onChange={e => setOnDemandData({...onDemandData, description: e.target.value})} 
                                  className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                                  placeholder="Brief description of the session"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 ml-1">Duration</label>
                                <input 
                                  type="text" 
                                  value={onDemandData.duration} 
                                  onChange={e => setOnDemandData({...onDemandData, duration: e.target.value})} 
                                  className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                                  placeholder="e.g. 45:00"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 ml-1">Thumbnail URL</label>
                                <input 
                                  type="text" 
                                  value={onDemandData.thumbnail} 
                                  onChange={e => setOnDemandData({...onDemandData, thumbnail: e.target.value})} 
                                  className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                                  placeholder="https://... (Optional)"
                                />
                              </div>
                              <div className="bg-slate-50 p-6 rounded-3xl border border-slate-100">
                                <label className="block text-[10px] font-black uppercase text-primary mb-4 tracking-widest">Training Resources</label>
                                <div className="space-y-3 mb-4">
                                  {onDemandData.resources?.map((res, i) => (
                                    <div key={i} className="flex items-center justify-between bg-white px-4 py-2 rounded-xl border border-slate-100 text-[10px] font-bold">
                                      <span>{res.label}</span>
                                      <button type="button" onClick={() => setOnDemandData({...onDemandData, resources: onDemandData.resources?.filter((_, idx) => idx !== i)})} className="text-red-400"><span className="material-icons text-xs">close</span></button>
                                    </div>
                                  ))}
                                </div>
                                <div className="flex gap-2">
                                  <input type="text" placeholder="Name" value={newResource.label} onChange={e => setNewResource({...newResource, label: e.target.value})} className="flex-1 bg-white border-none rounded-xl px-4 py-2 text-[10px] outline-none" />
                                  <input type="text" placeholder="URL" value={newResource.url} onChange={e => setNewResource({...newResource, url: e.target.value})} className="flex-1 bg-white border-none rounded-xl px-4 py-2 text-[10px] outline-none" />
                                  <button type="button" onClick={addResource} className="bg-primary text-white w-8 h-8 rounded-xl flex items-center justify-center shrink-0"><span className="material-icons text-sm">add</span></button>
                                </div>
                              </div>
                              <button type="submit" className={`w-full py-5 text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl hover:brightness-110 active:scale-95 transition-all ${editingLibraryId ? 'bg-yellow-500' : 'bg-kw-black'}`}>
                                {editingLibraryId ? 'Update Session' : 'Archive to Library'}
                              </button>
                          </form>
                      </div>
                  </div>
              )}
          </div>
        )}

        {/* ... Feeds and Market Centers Tabs ... */}
        {activeTab === 'feeds' && isSuperAdmin(user || null) && (
          <div className="max-w-5xl mx-auto space-y-10">
            {/* Same Feeds Content */}
            <div className="bg-white p-12 rounded-[4rem] border border-primary/10 shadow-2xl relative overflow-hidden">
               <div className="relative z-10">
                 <h3 className="text-3xl font-black tracking-tight mb-8">Source Integrations</h3>
                 <div className="space-y-6 mb-12">
                    {feedsList.length > 0 ? feedsList.map(feed => (
                      <div key={feed.id} className="p-8 bg-slate-50 rounded-[2.5rem] border border-slate-100 flex items-center justify-between group">
                        <div className="flex items-center gap-6">
                          <div className="w-14 h-14 rounded-2xl bg-white text-blue-600 flex items-center justify-center shadow-inner">
                            <span className="material-icons text-2xl">rss_feed</span>
                          </div>
                          <div>
                            <p className="text-lg font-black text-slate-900">{feed.name}</p>
                            <p className="text-xs text-slate-400 font-medium">{feed.url}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="text-right mr-4">
                             <p className="text-[9px] font-black uppercase text-slate-400 mb-0.5">Sync History</p>
                             <p className="text-xs font-bold text-slate-600">{feed.lastSync}</p>
                          </div>
                          <button onClick={() => startEditFeed(feed)} className="p-2 text-slate-300 hover:text-yellow-600 transition-colors">
                            <span className="material-icons">edit</span>
                          </button>
                          <button onClick={() => deleteFeed(feed.id)} className="p-2 text-slate-300 hover:text-red-500 transition-colors">
                            <span className="material-icons">delete</span>
                          </button>
                        </div>
                      </div>
                    )) : (
                      <div className="text-center py-12 bg-slate-50/50 rounded-3xl border border-dashed border-slate-200">
                        <p className="text-slate-400 font-bold uppercase tracking-widest text-xs">No active source integrations.</p>
                      </div>
                    )}
                 </div>
                 <div className={`bg-slate-900 rounded-[3rem] p-10 text-white transition-colors ${editingFeedId ? 'border-2 border-yellow-500' : ''}`}>
                    <div className="flex items-center justify-between mb-8">
                        <h4 className="text-xs font-black uppercase tracking-[0.2em] text-primary">{editingFeedId ? 'Update Connection' : 'Establish New Connection'}</h4>
                        {editingFeedId ? (
                            <button onClick={cancelEditFeed} className="text-xs font-bold text-slate-400 hover:text-white">Cancel Edit</button>
                        ) : (
                            <button onClick={() => setShowFeedHelp(!showFeedHelp)} className="text-xs font-bold text-slate-400 hover:text-white flex items-center gap-1">
                                <span className="material-icons text-sm">help_outline</span> Where to find URL?
                            </button>
                        )}
                    </div>

                    {showFeedHelp && !editingFeedId && (
                        <div className="mb-8 p-4 bg-white/5 rounded-2xl border border-white/10 text-xs text-slate-300 leading-relaxed">
                            <p className="font-bold text-white mb-2">Google Calendar Instructions:</p>
                            <ol className="list-decimal list-inside space-y-1">
                                <li>Go to Settings {'>'} Select your Calendar.</li>
                                <li>Scroll to "Integrate calendar".</li>
                                <li>If public: Use "Public address in iCal format".</li>
                                <li>If private: Use "Secret address in iCal format".</li>
                            </ol>
                        </div>
                    )}

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
                       <input 
                        type="text" 
                        placeholder="Feed Identifier (e.g. Region 4)" 
                        value={newFeed.name} 
                        onChange={e => setNewFeed({...newFeed, name: e.target.value})} 
                        className="lg:col-span-4 bg-white/5 border border-white/10 rounded-2xl px-6 py-4 text-sm font-bold focus:ring-2 focus:ring-primary/40 outline-none" 
                       />
                       <input 
                        type="text" 
                        placeholder="iCal URL (ends in .ics)" 
                        value={newFeed.url} 
                        onChange={e => setNewFeed({...newFeed, url: e.target.value})} 
                        className="lg:col-span-5 bg-white/5 border border-white/10 rounded-2xl px-6 py-4 text-sm font-bold focus:ring-2 focus:ring-primary/40 outline-none" 
                       />
                       <button 
                        onClick={handleFeedSubmit}
                        disabled={isSyncingFeed}
                        className={`lg:col-span-3 py-4 text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl hover:brightness-110 active:scale-95 transition-all disabled:opacity-50 ${editingFeedId ? 'bg-yellow-600' : 'bg-primary'}`}
                       >
                         {isSyncingFeed ? 'Syncing...' : (editingFeedId ? 'Update Feed' : 'Authorize & Sync')}
                       </button>
                    </div>
                 </div>
               </div>
            </div>
          </div>
        )}

        {activeTab === 'market_centers' && isSuperAdmin(user || null) && (
          <div className="max-w-6xl mx-auto space-y-10">
              <div className="flex justify-between items-center mb-8">
                  <h3 className="text-2xl font-black tracking-tight">Market Centers</h3>
                  <button onClick={() => { setIsMcModalOpen(true); setEditingMCId(null); setNewMC({ number: '', name: '', location: '', logo: '', description: '', website: '', phone: '', email: '' }); }} className="px-6 py-3 bg-primary text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl hover:bg-primary/90 transition-all">
                      + Add Market Center
                  </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {mcList.map(mc => (
                      <div key={mc.id} onClick={() => setSelectedMC(mc)} className="bg-white p-6 rounded-[2.5rem] border border-slate-100 shadow-sm flex items-center gap-6 group hover:shadow-lg transition-all cursor-pointer">
                          <div className="w-16 h-16 rounded-2xl bg-slate-50 border border-slate-100 p-2 shrink-0">
                              <img src={mc.logo} alt={mc.name} className="w-full h-full object-contain mix-blend-multiply" />
                          </div>
                          <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-1">
                                  <span className="px-2 py-0.5 bg-primary/10 text-primary text-[9px] font-black uppercase rounded tracking-tighter">#{mc.number}</span>
                              </div>
                              <h4 className="font-bold text-slate-900 text-lg leading-tight">{mc.name}</h4>
                              <p className="text-xs text-slate-400 font-medium mt-1">{mc.location}</p>
                          </div>
                          <button onClick={(e) => { e.stopPropagation(); deleteMC(mc.id); }} className="p-3 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all">
                              <span className="material-icons">delete</span>
                          </button>
                      </div>
                  ))}
                  {mcList.length === 0 && (
                      <div className="col-span-full py-12 text-center border-2 border-dashed border-slate-200 rounded-[3rem]">
                          <p className="text-slate-400 font-bold uppercase tracking-widest text-xs">No Market Centers Configured</p>
                      </div>
                  )}
              </div>

              {/* MC Add/Edit Modal */}
              {isMcModalOpen && (
                  <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setIsMcModalOpen(false)}>
                      <div className="bg-white p-8 rounded-[3rem] max-w-xl w-full shadow-2xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                          <h3 className="text-xl font-black tracking-tight mb-6">{editingMCId ? 'Edit Market Center' : 'Add Market Center'}</h3>
                          <div className="space-y-4">
                              <div>
                                  <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 tracking-widest ml-1">MC Number</label>
                                  <input 
                                    type="text" 
                                    placeholder="e.g. 1172" 
                                    value={newMC.number}
                                    onChange={e => setNewMC({...newMC, number: e.target.value})}
                                    className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                                  />
                              </div>
                              <div>
                                  <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 tracking-widest ml-1">Market Center Name</label>
                                  <input 
                                    type="text" 
                                    placeholder="e.g. KW Advantage" 
                                    value={newMC.name}
                                    onChange={e => setNewMC({...newMC, name: e.target.value})}
                                    className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                                  />
                              </div>
                              <div>
                                  <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 tracking-widest ml-1">Location</label>
                                  <input 
                                    type="text" 
                                    placeholder="Address / City" 
                                    value={newMC.location}
                                    onChange={e => setNewMC({...newMC, location: e.target.value})}
                                    className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                                  />
                              </div>
                              <div>
                                  <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 tracking-widest ml-1">Logo URL</label>
                                  <input 
                                    type="text" 
                                    placeholder="https://..." 
                                    value={newMC.logo}
                                    onChange={e => setNewMC({...newMC, logo: e.target.value})}
                                    className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                                  />
                                  <p className="text-[9px] text-slate-400 mt-2 ml-1">Leave blank to auto-generate from name.</p>
                              </div>
                              <div>
                                  <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 tracking-widest ml-1">Description</label>
                                  <textarea 
                                    placeholder="About this Market Center..." 
                                    value={newMC.description}
                                    onChange={e => setNewMC({...newMC, description: e.target.value})}
                                    className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                                  />
                              </div>
                              <div className="grid grid-cols-2 gap-4">
                                  <div>
                                      <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 tracking-widest ml-1">Website</label>
                                      <input 
                                        type="text" 
                                        placeholder="https://..." 
                                        value={newMC.website}
                                        onChange={e => setNewMC({...newMC, website: e.target.value})}
                                        className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                                      />
                                  </div>
                                  <div>
                                      <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 tracking-widest ml-1">Phone</label>
                                      <input 
                                        type="text" 
                                        placeholder="(555) 555-5555" 
                                        value={newMC.phone}
                                        onChange={e => setNewMC({...newMC, phone: e.target.value})}
                                        className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                                      />
                                  </div>
                              </div>
                              <div>
                                  <label className="block text-[10px] font-black uppercase text-slate-400 mb-2 tracking-widest ml-1">Email</label>
                                  <input 
                                    type="email" 
                                    placeholder="info@example.com" 
                                    value={newMC.email}
                                    onChange={e => setNewMC({...newMC, email: e.target.value})}
                                    className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                                  />
                              </div>
                              <button onClick={handleAddMC} className="w-full py-5 bg-kw-black text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl hover:bg-black transition-all mt-4">
                                  {editingMCId ? 'Update Profile' : 'Save Profile'}
                              </button>
                          </div>
                      </div>
                  </div>
              )}

              {/* MC Profile Modal */}
              {selectedMC && (
                  <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setSelectedMC(null)}>
                      <div className="bg-white rounded-[3rem] p-12 max-w-2xl w-full shadow-2xl" onClick={e => e.stopPropagation()}>
                          <div className="flex items-center gap-6 mb-8">
                              <img src={selectedMC.logo} alt={selectedMC.name} className="w-24 h-24 rounded-3xl object-contain bg-slate-50 border border-slate-100 p-4" />
                              <div>
                                  <span className="px-2 py-0.5 bg-primary/10 text-primary text-[10px] font-black uppercase rounded tracking-tighter">#{selectedMC.number}</span>
                                  <h2 className="text-3xl font-black tracking-tight mt-2">{selectedMC.name}</h2>
                                  <p className="text-slate-500 font-medium">{selectedMC.location}</p>
                              </div>
                          </div>
                          <div className="space-y-8">
                              {selectedMC.description && (
                                  <div>
                                      <h4 className="text-[10px] font-black uppercase text-slate-400 mb-3 tracking-widest">About</h4>
                                      <p className="text-slate-600 leading-relaxed bg-slate-50 p-6 rounded-2xl">{selectedMC.description}</p>
                                  </div>
                              )}
                              <div>
                                  <h4 className="text-[10px] font-black uppercase text-slate-400 mb-3 tracking-widest">Contact Information</h4>
                                  <div className="grid grid-cols-1 gap-4 text-sm">
                                      {selectedMC.website && (
                                          <a href={selectedMC.website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 text-primary font-bold bg-primary/5 p-4 rounded-2xl hover:bg-primary/10 transition-colors">
                                              <span className="material-icons text-lg">language</span> {selectedMC.website.replace(/^https?:\/\//, '')}
                                          </a>
                                      )}
                                      <div className="grid grid-cols-2 gap-4">
                                          {selectedMC.phone && (
                                              <p className="flex items-center gap-3 text-slate-600 font-medium bg-slate-50 p-4 rounded-2xl">
                                                  <span className="material-icons text-lg">phone</span> {selectedMC.phone}
                                              </p>
                                          )}
                                          {selectedMC.email && (
                                              <a href={`mailto:${selectedMC.email}`} className="flex items-center gap-3 text-slate-600 font-medium bg-slate-50 p-4 rounded-2xl hover:bg-slate-100 transition-colors">
                                                  <span className="material-icons text-lg">email</span> {selectedMC.email}
                                              </a>
                                          )}
                                      </div>
                                  </div>
                              </div>
                          </div>
                          <button onClick={() => setSelectedMC(null)} className="mt-4 w-full py-4 bg-slate-100 text-slate-600 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-slate-200 transition-all">Close Profile</button>
                          <button onClick={() => startEditMC(selectedMC)} className="mt-2 w-full py-4 bg-primary text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-primary/90 transition-all">Edit Profile</button>
                      </div>
                  </div>
              )}
          </div>
        )}

        {activeTab === 'users' && isSuperAdmin(user || null) && (
          <div className="max-w-6xl mx-auto space-y-10">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-8">
              <div>
                <h3 className="text-3xl font-black tracking-tight uppercase">User Management</h3>
                <p className="text-slate-500 font-medium">Provision and manage access for agents and leadership.</p>
              </div>
              <div className="flex flex-wrap gap-3">
                <button 
                  onClick={downloadTemplate}
                  className="px-6 py-3 bg-slate-100 text-slate-600 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-slate-200 transition-all flex items-center gap-2"
                >
                  <span className="material-icons text-sm">download</span> Template
                </button>
                <div className="relative">
                  <input 
                    type="file" 
                    ref={fileInputRef}
                    onChange={handleBulkImport}
                    accept=".csv"
                    className="hidden"
                  />
                  <button 
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isImporting}
                    className="px-6 py-3 bg-kw-black text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl hover:bg-black transition-all flex items-center gap-2 disabled:opacity-50"
                  >
                    <span className="material-icons text-sm">{isImporting ? 'sync' : 'upload_file'}</span>
                    {isImporting ? `Importing ${importProgress}%` : 'Bulk Import CSV'}
                  </button>
                </div>
                <button 
                  onClick={() => setShowCreateUserModal(true)}
                  className="px-6 py-3 bg-primary text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl hover:bg-red-700 transition-all flex items-center gap-2"
                >
                  <span className="material-icons text-sm">person_add</span> Create User
                </button>
              </div>
            </div>

            <div className="bg-white rounded-[3rem] border border-primary/10 shadow-2xl overflow-hidden">
              <div className="p-8 border-b border-slate-50 flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-50/50">
                <h3 className="text-sm font-black uppercase tracking-widest text-slate-400">Authorized Users ({usersList.filter(u => userMcFilter === 'all' || u.marketCenterId === userMcFilter).length})</h3>
                <div className="flex items-center gap-3">
                  <span className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Filter by MC:</span>
                  <select 
                    value={userMcFilter}
                    onChange={(e) => setUserMcFilter(e.target.value)}
                    className="bg-white border border-slate-200 rounded-xl px-4 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    <option value="all">All Market Centers</option>
                    <option value="">Global (No MC)</option>
                    {mcList.map(mc => (
                      <option key={mc.id} value={mc.id}>{mc.number} - {mc.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-slate-50">
                      <th className="px-8 py-5 text-[10px] font-black uppercase text-slate-400">User Profile</th>
                      <th className="px-8 py-5 text-[10px] font-black uppercase text-slate-400">Access Level</th>
                      <th className="px-8 py-5 text-[10px] font-black uppercase text-slate-400">Market Center</th>
                      <th className="px-8 py-5 text-[10px] font-black uppercase text-slate-400 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {usersList
                      .filter(u => userMcFilter === 'all' || (userMcFilter === '' ? !u.marketCenterId : u.marketCenterId === userMcFilter))
                      .map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50/50 transition-colors group">
                        <td className="px-8 py-6">
                          <div className="flex items-center gap-4">
                            <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center overflow-hidden border border-slate-200">
                              {u.avatar ? (
                                <img src={u.avatar} className="w-full h-full object-cover" alt="" />
                              ) : (
                                <span className="material-icons text-slate-300">person</span>
                              )}
                            </div>
                            <div>
                              <div className="font-bold text-slate-900">{u.name}</div>
                              <div className="text-xs text-slate-400 font-medium">{u.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-8 py-6">
                          <select
                            value={u.role}
                            onChange={async (e) => {
                              const newRole = e.target.value as UserRole;
                              try {
                                await updateDoc(doc(db, 'users', u.id), { role: newRole });
                              } catch (err) {
                                console.error('Error updating role:', err);
                              }
                            }}
                            className="bg-slate-100 border-none rounded-xl px-4 py-2 text-xs font-black uppercase tracking-widest focus:ring-2 focus:ring-primary outline-none"
                          >
                            <option value={UserRole.AGENT}>Agent</option>
                            <option value={UserRole.MC_ADMIN}>MC Admin</option>
                            <option value={UserRole.SUPER_ADMIN}>Super Admin</option>
                          </select>
                        </td>
                        <td className="px-8 py-6">
                          <select
                            value={u.marketCenterId || ''}
                            onChange={async (e) => {
                              const newMcId = e.target.value;
                              try {
                                await updateDoc(doc(db, 'users', u.id), { 
                                  marketCenterId: newMcId === '' ? null : newMcId 
                                });
                              } catch (err) {
                                console.error('Error updating MC:', err);
                              }
                            }}
                            className="bg-slate-100 border-none rounded-xl px-4 py-2 text-xs font-bold focus:ring-2 focus:ring-primary outline-none w-full max-w-[220px]"
                          >
                            <option value="">None (Global)</option>
                            {mcList.map(mc => (
                              <option key={mc.id} value={mc.id}>{mc.number} - {mc.name}</option>
                            ))}
                          </select>
                        </td>
                        <td className="px-8 py-6 text-right">
                          <button 
                            onClick={async () => {
                              if (confirm(`Are you sure you want to revoke access for ${u.name}?`)) {
                                try {
                                  await deleteDoc(doc(db, 'users', u.id));
                                } catch (err) {
                                  console.error("Error deleting user:", err);
                                }
                              }
                            }}
                            className="p-2 text-slate-300 hover:text-red-500 transition-colors"
                          >
                            <span className="material-icons">person_remove</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                    {usersList.filter(u => userMcFilter === 'all' || (userMcFilter === '' ? !u.marketCenterId : u.marketCenterId === userMcFilter)).length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-8 py-12 text-center text-slate-400 font-bold uppercase tracking-widest">
                          No users found matching this filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Create User Modal */}
            {showCreateUserModal && (
              <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4" onClick={() => setShowCreateUserModal(false)}>
                <div className="bg-white p-10 rounded-[3rem] max-w-md w-full shadow-2xl animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
                  <div className="flex justify-between items-center mb-8">
                    <div>
                      <h3 className="text-2xl font-black tracking-tight uppercase">Create User</h3>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-1">Manual account provisioning</p>
                    </div>
                    <button onClick={() => setShowCreateUserModal(false)} className="p-2 hover:bg-slate-100 rounded-full transition-all">
                      <span className="material-icons">close</span>
                    </button>
                  </div>
                  
                  <form onSubmit={handleCreateUser} className="space-y-6">
                    <div className="space-y-2">
                      <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Full Name</label>
                      <input 
                        required
                        type="text" 
                        value={newUser.name}
                        onChange={e => setNewUser({...newUser, name: e.target.value})}
                        className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                        placeholder="e.g. John Doe"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Email Address</label>
                      <input 
                        required
                        type="email" 
                        value={newUser.email}
                        onChange={e => setNewUser({...newUser, email: e.target.value})}
                        className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                        placeholder="e.g. john@kw.com"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Role</label>
                        <select 
                          value={newUser.role}
                          onChange={e => setNewUser({...newUser, role: e.target.value as UserRole})}
                          className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                        >
                          <option value={UserRole.AGENT}>Agent</option>
                          <option value={UserRole.MC_ADMIN}>MC Admin</option>
                          <option value={UserRole.SUPER_ADMIN}>Super Admin</option>
                        </select>
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Market Center</label>
                        <select 
                          value={newUser.marketCenterId}
                          onChange={e => setNewUser({...newUser, marketCenterId: e.target.value})}
                          className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                        >
                          <option value="">Global</option>
                          {mcList.map(mc => <option key={mc.id} value={mc.id}>{mc.number}</option>)}
                        </select>
                      </div>
                    </div>
                    
                    <button type="submit" className="w-full py-5 bg-kw-black text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl hover:bg-black transition-all mt-4">
                      Provision Account
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'settings' && isSuperAdmin(user || null) && (
             <div className="max-w-4xl mx-auto space-y-10">
                 
                 {/* Theme Selection */}
                 <div className="bg-white p-12 rounded-[4rem] border border-primary/10 shadow-2xl">
                     <div className="flex items-center justify-between mb-8">
                         <div>
                            <h3 className="text-3xl font-black tracking-tight mb-2">Visual Identity</h3>
                            <p className="text-slate-500 font-medium">Select a theme for your training hub.</p>
                         </div>
                     </div>
                     <div className="grid grid-cols-2 gap-6">
                        <button 
                            onClick={() => setCurrentThemeId('modern')}
                            className={`p-6 rounded-[2rem] border-2 text-left transition-all group ${currentThemeId === 'modern' ? 'border-primary bg-primary/5' : 'border-slate-100 hover:border-slate-200'}`}
                        >
                            <div className="flex items-center justify-between mb-4">
                                <span className={`text-sm font-black uppercase tracking-widest ${currentThemeId === 'modern' ? 'text-primary' : 'text-slate-400'}`}>Modern</span>
                                {currentThemeId === 'modern' && <span className="material-icons text-primary">check_circle</span>}
                            </div>
                            <div className="h-24 bg-slate-100 rounded-xl mb-3 flex items-center justify-center">
                                <span className="font-sans font-bold text-2xl text-slate-800">Aa</span>
                            </div>
                            <p className="text-xs text-slate-500">Clean, rounded aesthetic with soft shadows and Lexend typography.</p>
                        </button>
                        
                        <button 
                            onClick={() => setCurrentThemeId('editorial')}
                            className={`p-6 rounded-[2rem] border-2 text-left transition-all group ${currentThemeId === 'editorial' ? 'border-primary bg-primary/5' : 'border-slate-100 hover:border-slate-200'}`}
                        >
                             <div className="flex items-center justify-between mb-4">
                                <span className={`text-sm font-black uppercase tracking-widest ${currentThemeId === 'editorial' ? 'text-primary' : 'text-slate-400'}`}>Editorial</span>
                                {currentThemeId === 'editorial' && <span className="material-icons text-primary">check_circle</span>}
                            </div>
                            <div className="h-24 bg-white border border-slate-200 mb-3 flex items-center justify-center">
                                <span className="font-serif font-bold text-2xl text-black">Aa</span>
                            </div>
                            <p className="text-xs text-slate-500">Sharp, high-contrast design with Playfair Display and Inter.</p>
                        </button>
                     </div>
                 </div>

                 <div className="bg-white p-12 rounded-[4rem] border border-primary/10 shadow-2xl">
                     <div className="flex items-center justify-between mb-8">
                         <div>
                            <h3 className="text-3xl font-black tracking-tight mb-2">Category Colors</h3>
                            <p className="text-slate-500 font-medium">Customize the visual appearance of event categories.</p>
                         </div>
                     </div>
                     
                     <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-8">
                         {Object.values(EventCategory).map(cat => (
                             <div key={cat} className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl border border-slate-100">
                                 <div className="flex items-center gap-4">
                                     <div className="w-10 h-10 rounded-full border-2 border-white shadow-sm" style={{ backgroundColor: settingsColors[cat] || '#ccc' }}></div>
                                     <span className="font-bold text-slate-700">{cat}</span>
                                 </div>
                                 <div className="relative">
                                     <input 
                                        type="color" 
                                        value={settingsColors[cat] || '#000000'}
                                        onChange={(e) => setSettingsColors({...settingsColors, [cat]: e.target.value})}
                                        className="w-12 h-12 rounded-xl overflow-hidden cursor-pointer border-none p-0 bg-transparent"
                                     />
                                 </div>
                             </div>
                         ))}
                     </div>
                 </div>

                 <div className="bg-white p-12 rounded-[4rem] border border-primary/10 shadow-2xl">
                      <div className="flex items-center justify-between mb-8">
                          <div>
                             <h3 className="text-3xl font-black tracking-tight mb-2">Development Tools</h3>
                             <p className="text-slate-500 font-medium">Populate the application with sample data for testing.</p>
                          </div>
                      </div>
                      <button 
                        onClick={handleSeedData}
                        className="px-8 py-4 bg-slate-100 text-slate-600 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-primary hover:text-white transition-all flex items-center gap-3"
                      >
                        <span className="material-icons">auto_fix_high</span>
                        Seed Sample Data
                      </button>
                  </div>
                  
                 <div className="flex justify-end">
                    <button onClick={handleSaveSettings} className="px-12 py-4 bg-kw-black text-white rounded-2xl font-black text-sm uppercase tracking-widest shadow-xl hover:scale-105 transition-all">Save Configuration</button>
                 </div>
             </div>
        )}
      </div>
    </div>
  );
};

export default AdminDashboard;
