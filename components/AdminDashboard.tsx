
import React, { useState, useEffect } from 'react';
import { collection, addDoc, onSnapshot, query, orderBy, deleteDoc, doc, Timestamp, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../services/firebase';
import { TrainingEvent, EventCategory, OnDemandSession, ResourceLink, CalendarFeed, MarketCenter } from '../types';
import { INSTRUCTORS } from '../constants';
import { extractEventDetails } from '../services/geminiService';

type AdminTab = 'live' | 'ondemand' | 'feeds' | 'market_centers';

const AdminDashboard: React.FC = () => {
  const [activeTab, setActiveTab] = useState<AdminTab>('live');
  
  // Real-time lists from Firestore
  const [eventsList, setEventsList] = useState<TrainingEvent[]>([]);
  const [libraryList, setLibraryList] = useState<OnDemandSession[]>([]);
  const [feedsList, setFeedsList] = useState<CalendarFeed[]>([]);
  const [mcList, setMcList] = useState<MarketCenter[]>([]);

  // Form states
  const [aiInput, setAiInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [formData, setFormData] = useState<Partial<TrainingEvent>>({
    title: '',
    description: '',
    category: EventCategory.LEAD_GEN,
    location: '',
    isVirtual: false,
    instructor: INSTRUCTORS[0]
  });

  const [onDemandData, setOnDemandData] = useState<Partial<OnDemandSession>>({
    title: '',
    description: '',
    videoUrl: '',
    category: 'Marketing',
    duration: '00:00',
    resources: []
  });
  const [newResource, setNewResource] = useState<ResourceLink>({ label: '', url: '' });

  const [newFeed, setNewFeed] = useState({ name: '', url: '' });
  const [isSyncingFeed, setIsSyncingFeed] = useState(false);
  const [showFeedHelp, setShowFeedHelp] = useState(false);

  const [newMC, setNewMC] = useState({ number: '', name: '', location: '', logo: '' });

  // Load Events, Library, Feeds, and MCs from Firestore
  useEffect(() => {
    const qEvents = query(collection(db, 'events'), orderBy('start', 'desc'));
    const unsubEvents = onSnapshot(qEvents, (snapshot) => {
      setEventsList(snapshot.docs.map(doc => ({
        ...doc.data(),
        id: doc.id,
        start: doc.data().start?.toDate() || new Date(),
        end: doc.data().end?.toDate() || new Date()
      } as TrainingEvent)));
    });

    const qLibrary = query(collection(db, 'on_demand'), orderBy('createdAt', 'desc'));
    const unsubLibrary = onSnapshot(qLibrary, (snapshot) => {
      setLibraryList(snapshot.docs.map(doc => ({
        ...doc.data(),
        id: doc.id
      } as OnDemandSession)));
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
    });

    return () => { unsubEvents(); unsubLibrary(); unsubFeeds(); unsubMC(); };
  }, []);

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

  const handleLiveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const start = Timestamp.fromDate(new Date());
      const end = Timestamp.fromDate(new Date(Date.now() + 3600000));

      await addDoc(collection(db, 'events'), {
        title: formData.title || 'Untitled Event',
        description: formData.description || '',
        category: formData.category || EventCategory.LEAD_GEN,
        location: formData.location || 'TBD',
        instructor: formData.instructor || INSTRUCTORS[0],
        isVirtual: formData.isVirtual || false,
        start,
        end,
        source: 'local',
        createdAt: serverTimestamp()
      });

      setFormData({ title: '', description: '', category: EventCategory.LEAD_GEN, location: '', isVirtual: false, instructor: INSTRUCTORS[0] });
      setAiInput('');
      alert("Event published successfully!");
    } catch (err) {
      console.error(err);
      alert("Error publishing event.");
    }
  };

  const handleOnDemandSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await addDoc(collection(db, 'on_demand'), {
        title: onDemandData.title || '',
        description: onDemandData.description || '',
        thumbnail: `https://picsum.photos/seed/${Date.now()}/400/225`,
        videoUrl: onDemandData.videoUrl || '#',
        duration: onDemandData.duration || '00:00',
        category: onDemandData.category || 'General',
        date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
        resources: onDemandData.resources || [],
        createdAt: serverTimestamp()
      });
      setOnDemandData({ title: '', description: '', videoUrl: '', category: 'Marketing', duration: '00:00', resources: [] });
      alert("Session archived to library!");
    } catch (err) {
      console.error(err);
      alert("Error saving to library.");
    }
  };

  const handleAddFeed = async () => {
    if (!newFeed.name || !newFeed.url) {
      alert("Please provide both a feed name and a valid iCal URL.");
      return;
    }
    setIsSyncingFeed(true);
    try {
      await addDoc(collection(db, 'feeds'), {
        name: newFeed.name,
        url: newFeed.url,
        status: 'active',
        lastSync: 'Awaiting sync...',
        createdAt: serverTimestamp()
      });
      setNewFeed({ name: '', url: '' });
      alert("Calendar source authorized!");
    } catch (err) {
      console.error(err);
      alert("Failed to authorize feed.");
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
          await addDoc(collection(db, 'market_centers'), {
              number: newMC.number,
              name: newMC.name,
              location: newMC.location,
              logo: newMC.logo || `https://ui-avatars.com/api/?name=${encodeURIComponent(newMC.name)}&background=e21d24&color=fff`,
              createdAt: serverTimestamp()
          });
          setNewMC({ number: '', name: '', location: '', logo: '' });
      } catch (err) {
          console.error(err);
          alert("Failed to add Market Center");
      }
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

  return (
    <div className="p-8 max-w-7xl mx-auto w-full">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8 mb-12">
        <div className="flex items-center gap-6">
          <div className="w-16 h-16 bg-kw-black text-white rounded-3xl shadow-2xl flex items-center justify-center rotate-3 border-4 border-white/10 shrink-0">
            <span className="material-icons text-3xl">terminal</span>
          </div>
          <div>
            <h2 className="text-4xl font-black tracking-tighter uppercase leading-none mb-2">Market Center <span className="text-primary">Console</span></h2>
            <div className="flex items-center gap-3">
              <span className="flex h-2 w-2 rounded-full bg-green-500 animate-pulse"></span>
              <p className="text-slate-500 font-bold text-sm tracking-tight">Database Connected • Command Ready</p>
            </div>
          </div>
        </div>

        <nav className="flex bg-white p-2 rounded-3xl border border-slate-200 shadow-xl self-start overflow-x-auto">
          {[
            { id: 'live', label: 'Live Schedule', icon: 'stadium' },
            { id: 'ondemand', label: 'Content Library', icon: 'video_library' },
            { id: 'feeds', label: 'Source Integrations', icon: 'hub' },
            { id: 'market_centers', label: 'Market Centers', icon: 'storefront'}
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as AdminTab)}
              className={`flex items-center gap-3 px-6 py-3.5 rounded-2xl text-[10px] font-black uppercase tracking-[0.15em] transition-all duration-300 whitespace-nowrap ${activeTab === tab.id ? 'bg-primary text-white shadow-lg shadow-primary/20 scale-105' : 'text-slate-400 hover:text-slate-600 hover:bg-slate-50'}`}
            >
              <span className="material-icons text-lg">{tab.icon}</span>
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      <div className="animate-in fade-in slide-in-from-bottom-6 duration-700">
        {activeTab === 'live' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-10">
            <div className="xl:col-span-5 space-y-8">
              <div className="bg-white p-8 rounded-[3rem] border border-primary/10 shadow-xl relative overflow-hidden">
                <div className="relative z-10">
                  <div className="flex items-center gap-4 mb-8">
                    <div className="w-12 h-12 bg-primary text-white rounded-2xl flex items-center justify-center shadow-lg shadow-primary/20">
                      <span className="material-icons">add_task</span>
                    </div>
                    <h3 className="text-xl font-black tracking-tight">Deploy New Training</h3>
                  </div>

                  <form onSubmit={handleLiveSubmit} className="space-y-6">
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
                            onChange={e => setFormData({...formData, instructor: INSTRUCTORS.find(i => i.id === e.target.value)})}
                            className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                          >
                            {INSTRUCTORS.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
                          </select>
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
                    </div>
                    <button type="submit" className="w-full py-5 bg-primary text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-2xl hover:brightness-110 active:scale-95 transition-all">
                      Publish to Firestore
                    </button>
                  </form>
                </div>
              </div>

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
                      <p className="text-xs text-slate-400 font-medium mt-1">{event.instructor.name} • {event.location}</p>
                    </div>
                    <button onClick={() => deleteEvent(event.id)} className="p-3 bg-slate-50 text-slate-400 rounded-xl hover:bg-red-50 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all">
                      <span className="material-icons text-xl">delete</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'ondemand' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-10">
            <div className="xl:col-span-5 space-y-8">
              <div className="bg-white p-10 rounded-[3rem] border border-primary/10 shadow-xl">
                 <h3 className="text-xl font-black tracking-tight mb-8">Publish Recording</h3>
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
                    <button type="submit" className="w-full py-5 bg-kw-black text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl hover:bg-black transition-all">
                      Archive to Library
                    </button>
                 </form>
              </div>
            </div>

            <div className="xl:col-span-7">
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
                              <button onClick={() => deleteLibraryItem(item.id)} className="p-2 text-slate-300 hover:text-red-500 transition-colors"><span className="material-icons text-lg">delete</span></button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
               </div>
            </div>
          </div>
        )}

        {activeTab === 'feeds' && (
          <div className="max-w-5xl mx-auto space-y-10">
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
                        <div className="flex items-center gap-6">
                          <div className="text-right">
                             <p className="text-[9px] font-black uppercase text-slate-400 mb-0.5">Sync History</p>
                             <p className="text-xs font-bold text-slate-600">{feed.lastSync}</p>
                          </div>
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
                 <div className="bg-slate-900 rounded-[3rem] p-10 text-white">
                    <div className="flex items-center justify-between mb-8">
                        <h4 className="text-xs font-black uppercase tracking-[0.2em] text-primary">Establish New Connection</h4>
                        <button onClick={() => setShowFeedHelp(!showFeedHelp)} className="text-xs font-bold text-slate-400 hover:text-white flex items-center gap-1">
                            <span className="material-icons text-sm">help_outline</span> Where to find URL?
                        </button>
                    </div>

                    {showFeedHelp && (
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
                        onClick={handleAddFeed}
                        disabled={isSyncingFeed}
                        className="lg:col-span-3 py-4 bg-primary text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl hover:brightness-110 active:scale-95 transition-all disabled:opacity-50"
                       >
                         {isSyncingFeed ? 'Syncing...' : 'Authorize & Sync'}
                       </button>
                    </div>
                 </div>
               </div>
            </div>
          </div>
        )}

        {activeTab === 'market_centers' && (
          <div className="max-w-6xl mx-auto space-y-10">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                  {/* Create Form */}
                  <div className="lg:col-span-4">
                      <div className="bg-white p-8 rounded-[3rem] border border-primary/10 shadow-xl sticky top-8">
                          <h3 className="text-xl font-black tracking-tight mb-6">Add Market Center</h3>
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
                              <button onClick={handleAddMC} className="w-full py-5 bg-kw-black text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl hover:bg-black transition-all mt-4">
                                  Save Profile
                              </button>
                          </div>
                      </div>
                  </div>

                  {/* List */}
                  <div className="lg:col-span-8">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          {mcList.map(mc => (
                              <div key={mc.id} className="bg-white p-6 rounded-[2.5rem] border border-slate-100 shadow-sm flex items-center gap-6 group hover:shadow-lg transition-all">
                                  <div className="w-16 h-16 rounded-2xl bg-slate-50 border border-slate-100 p-2 shrink-0">
                                      <img src={mc.logo} alt={mc.name} className="w-full h-full object-contain mix-blend-multiply" />
                                  </div>
                                  <div className="flex-1 min-w-0">
                                      <div className="flex items-center gap-2 mb-1">
                                          <span className="px-2 py-0.5 bg-primary/10 text-primary text-[9px] font-black uppercase rounded tracking-tighter">#{mc.number}</span>
                                      </div>
                                      <h4 className="font-bold text-slate-900 text-lg leading-tight truncate">{mc.name}</h4>
                                      <p className="text-xs text-slate-400 font-medium mt-1 truncate">{mc.location}</p>
                                  </div>
                                  <button onClick={() => deleteMC(mc.id)} className="p-3 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all">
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
                  </div>
              </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminDashboard;
