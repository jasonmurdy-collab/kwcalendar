
import React, { useState, useEffect } from 'react';
import { collection, query, orderBy, onSnapshot, addDoc, serverTimestamp, deleteDoc, doc, updateDoc } from 'firebase/firestore';
import { db } from '../services/firebase';
import { OnDemandSession, User } from '../types';
import { isSuperAdmin, isMCAdmin } from '../services/permissions';
import { motion, AnimatePresence } from 'motion/react';
import { uploadThumbnail } from '../services/storageService';

interface OnDemandLibraryProps {
  user?: User | null;
}

const CATEGORIES = ['Marketing', 'Technology', 'Luxury', 'Commercial', 'General', 'Mastery'];

const OnDemandLibrary: React.FC<OnDemandLibraryProps> = ({ user }) => {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [sessions, setSessions] = useState<OnDemandSession[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingSession, setEditingSession] = useState<OnDemandSession | null>(null);

  // Form State
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    videoUrl: '',
    thumbnail: '',
    duration: '',
    category: 'General',
    resources: [] as { label: string; url: string }[]
  });
  const [newResource, setNewResource] = useState({ label: '', url: '' });

  useEffect(() => {
    const q = query(collection(db, 'on_demand'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      let fetched = snapshot.docs.map(doc => ({
        ...doc.data(),
        id: doc.id
      } as OnDemandSession));

      if (user && isSuperAdmin(user)) {
        // Super Admins see everything
      } else if (user && user.marketCenterId) {
        fetched = fetched.filter(s => !s.marketCenterId || s.marketCenterId === user.marketCenterId);
      } else {
        fetched = fetched.filter(s => !s.marketCenterId);
      }

      setSessions(fetched);
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, [user]);

  const filtered = sessions.filter(s => {
    const matchesSearch = (s.title || '').toLowerCase().includes(search.toLowerCase()) || 
                         (s.description || '').toLowerCase().includes(search.toLowerCase());
    const matchesCategory = !selectedCategory || s.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const featuredSession = sessions[0];
  const remainingSessions = filtered.filter(s => s.id !== featuredSession?.id);

  const handleCreateOrUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const data = {
        ...formData,
        marketCenterId: user?.marketCenterId || null,
        date: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
        updatedAt: serverTimestamp()
      };

      if (editingSession) {
        await updateDoc(doc(db, 'on_demand', editingSession.id), data);
      } else {
        await addDoc(collection(db, 'on_demand'), {
          ...data,
          createdAt: serverTimestamp()
        });
      }

      setShowCreateModal(false);
      setEditingSession(null);
      setFormData({ title: '', description: '', videoUrl: '', thumbnail: '', duration: '', category: 'General', resources: [] });
    } catch (err) {
      console.error("Error saving session:", err);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Are you sure you want to delete this resource?")) return;
    try {
      await deleteDoc(doc(db, 'on_demand', id));
    } catch (err) {
      console.error("Error deleting session:", err);
    }
  };

  const openEdit = (session: OnDemandSession) => {
    setEditingSession(session);
    setFormData({
      title: session.title,
      description: session.description,
      videoUrl: session.videoUrl,
      thumbnail: session.thumbnail,
      duration: session.duration,
      category: session.category,
      resources: session.resources || []
    });
    setShowCreateModal(true);
  };

  return (
    <div className="min-h-screen bg-[#FDFCFB] text-[#1A1A1A] font-sans">
      {/* Editorial Header */}
      <header className="relative pt-24 pb-16 px-8 border-b border-black/5 overflow-hidden">
        <div className="max-w-7xl mx-auto relative z-10">
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col md:flex-row md:items-end justify-between gap-8"
          >
            <div className="max-w-2xl">
              <h1 className="text-7xl md:text-8xl font-black tracking-tighter uppercase leading-[0.85] mb-6">
                Resource<br />Library
              </h1>
              <p className="text-xl text-slate-500 font-medium max-w-lg leading-relaxed">
                The definitive archive of KW training, strategy, and market intelligence. 
                Replay any session, anywhere, anytime.
              </p>
            </div>
            
            <div className="flex flex-col gap-4">
              {isMCAdmin(user || null) && (
                <button 
                  onClick={() => { setEditingSession(null); setShowCreateModal(true); }}
                  className="px-8 py-4 bg-kw-black text-white rounded-full font-black text-xs uppercase tracking-widest hover:bg-primary transition-all shadow-xl flex items-center gap-2"
                >
                  <span className="material-icons text-sm">add</span> Build New Resource
                </button>
              )}
              <div className="relative w-full md:w-80">
                <span className="material-icons absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">search</span>
                <input 
                  type="text" 
                  placeholder="Search archives..." 
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full bg-white border border-black/5 rounded-full pl-12 pr-4 py-4 focus:ring-2 focus:ring-primary/40 transition-all outline-none text-sm font-bold shadow-sm"
                />
              </div>
            </div>
          </motion.div>
        </div>
        
        {/* Background Accents */}
        <div className="absolute top-0 right-0 w-1/3 h-full bg-gradient-to-l from-primary/5 to-transparent pointer-events-none" />
      </header>

      {/* Category Navigation */}
      <nav className="sticky top-0 z-40 bg-white/80 backdrop-blur-md border-b border-black/5 px-8 py-4">
        <div className="max-w-7xl mx-auto flex items-center gap-2 overflow-x-auto no-scrollbar">
          <button 
            onClick={() => setSelectedCategory(null)}
            className={`px-6 py-2 rounded-full text-[10px] font-black uppercase tracking-widest transition-all ${!selectedCategory ? 'bg-kw-black text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
          >
            All Archives
          </button>
          {CATEGORIES.map(cat => (
            <button 
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-6 py-2 rounded-full text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap ${selectedCategory === cat ? 'bg-kw-black text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
            >
              {cat}
            </button>
          ))}
        </div>
      </nav>

      <main className="p-8 max-w-7xl mx-auto">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-32">
            <div className="w-16 h-16 border-4 border-primary/10 border-t-primary rounded-full animate-spin mb-6"></div>
            <p className="text-slate-400 font-black uppercase tracking-[0.3em] text-[10px]">Accessing Vault...</p>
          </div>
        ) : (
          <div className="space-y-24">
            {/* Featured Section */}
            {!selectedCategory && !search && featuredSession && (
              <section className="relative group">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
                  <div className="lg:col-span-7 relative aspect-video rounded-[3rem] overflow-hidden shadow-2xl">
                    <img 
                      src={featuredSession.thumbnail || `https://picsum.photos/seed/${featuredSession.id}/1280/720`} 
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-1000" 
                      alt={featuredSession.title} 
                    />
                    <div className="absolute inset-0 bg-kw-black/20 group-hover:bg-kw-black/40 transition-all flex items-center justify-center">
                      <a 
                        href={featuredSession.videoUrl} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="w-24 h-24 bg-white/90 backdrop-blur rounded-full flex items-center justify-center shadow-2xl hover:scale-110 transition-all"
                      >
                        <span className="material-icons text-primary text-5xl ml-2">play_arrow</span>
                      </a>
                    </div>
                    <div className="absolute top-8 left-8">
                      <span className="px-6 py-2 bg-primary text-white text-[10px] font-black uppercase tracking-widest rounded-full shadow-lg">
                        Featured Replay
                      </span>
                    </div>
                  </div>
                  <div className="lg:col-span-5 space-y-6">
                    <div className="flex items-center gap-4 text-[10px] font-black uppercase tracking-widest text-slate-400">
                      <span>{featuredSession.category}</span>
                      <span className="w-1 h-1 bg-slate-300 rounded-full" />
                      <span>{featuredSession.date}</span>
                    </div>
                    <h2 className="text-5xl font-black tracking-tight leading-[0.9] uppercase">{featuredSession.title}</h2>
                    <p className="text-lg text-slate-500 font-medium leading-relaxed line-clamp-4">
                      {featuredSession.description}
                    </p>
                    <div className="flex items-center gap-6 pt-4">
                      <a 
                        href={featuredSession.videoUrl} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="px-10 py-5 bg-kw-black text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-primary transition-all shadow-xl"
                      >
                        Watch Full Session
                      </a>
                      {isMCAdmin(user || null) && (
                        <button onClick={() => openEdit(featuredSession)} className="text-slate-400 hover:text-kw-black transition-colors">
                          <span className="material-icons">edit_note</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Grid Section */}
            <section>
              <div className="flex items-center justify-between mb-12">
                <h3 className="text-xs font-black uppercase tracking-[0.3em] text-slate-400">
                  {selectedCategory ? `${selectedCategory} Archives` : 'Recent Recordings'}
                </h3>
                <p className="text-xs font-bold text-slate-400">{filtered.length} Resources Found</p>
              </div>

              {filtered.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-16">
                  {remainingSessions.map((session) => (
                    <motion.div 
                      key={session.id}
                      layout
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="group flex flex-col"
                    >
                      <div className="relative aspect-video rounded-[2.5rem] overflow-hidden mb-6 shadow-sm group-hover:shadow-xl transition-all">
                        <img 
                          src={session.thumbnail || `https://picsum.photos/seed/${session.id}/640/360`} 
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" 
                          alt={session.title} 
                        />
                        <div className="absolute inset-0 bg-kw-black/10 group-hover:bg-kw-black/40 transition-all flex items-center justify-center">
                          <a 
                            href={session.videoUrl} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="w-14 h-14 bg-white/90 backdrop-blur rounded-full flex items-center justify-center shadow-lg opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100 transition-all"
                          >
                            <span className="material-icons text-primary text-3xl ml-1">play_arrow</span>
                          </a>
                        </div>
                        <div className="absolute bottom-4 right-4 bg-kw-black/80 backdrop-blur text-white text-[9px] font-black px-2 py-1 rounded-lg">
                          {session.duration}
                        </div>
                      </div>
                      
                      <div className="px-2 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3 text-[9px] font-black uppercase tracking-widest text-slate-400">
                            <span className="text-primary">{session.category}</span>
                            <span className="w-1 h-1 bg-slate-200 rounded-full" />
                            <span>{session.date}</span>
                          </div>
                          {isMCAdmin(user || null) && (
                            <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                              <button onClick={() => openEdit(session)} className="text-slate-300 hover:text-yellow-600"><span className="material-icons text-sm">edit</span></button>
                              <button onClick={() => handleDelete(session.id)} className="text-slate-300 hover:text-red-500"><span className="material-icons text-sm">delete</span></button>
                            </div>
                          )}
                        </div>
                        <h4 className="text-xl font-black tracking-tight leading-tight group-hover:text-primary transition-colors uppercase">
                          {session.title}
                        </h4>
                        <p className="text-sm text-slate-500 font-medium line-clamp-2 leading-relaxed">
                          {session.description}
                        </p>
                        
                        {session.resources && session.resources.length > 0 && (
                          <div className="pt-4 flex flex-wrap gap-2">
                            {session.resources.map((res, i) => (
                              <a 
                                key={i} 
                                href={res.url} 
                                target="_blank" 
                                rel="noopener noreferrer" 
                                className="flex items-center gap-2 px-3 py-1.5 bg-slate-50 hover:bg-slate-100 rounded-xl text-[9px] font-black text-slate-600 transition-colors border border-slate-100"
                              >
                                <span className="material-icons text-[10px]">file_download</span> {res.label}
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-32 bg-white rounded-[4rem] border border-dashed border-slate-200">
                  <span className="material-icons text-7xl text-slate-100 mb-6">inventory_2</span>
                  <h3 className="text-2xl font-black text-slate-300 uppercase tracking-widest">No matching archives found</h3>
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Resource Builder Modal */}
      <AnimatePresence>
        {showCreateModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-kw-black/60 backdrop-blur-sm" 
              onClick={() => setShowCreateModal(false)} 
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-2xl bg-white rounded-[3rem] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div className="p-10 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
                <div>
                  <h2 className="text-3xl font-black tracking-tight uppercase">{editingSession ? 'Edit Resource' : 'Build New Resource'}</h2>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-1">Archive training to the vault</p>
                </div>
                <button onClick={() => setShowCreateModal(false)} className="p-3 hover:bg-white rounded-full transition-all shadow-sm">
                  <span className="material-icons">close</span>
                </button>
              </div>

              <form onSubmit={handleCreateOrUpdate} className="p-10 overflow-y-auto space-y-8">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Title</label>
                    <input 
                      required
                      type="text" 
                      value={formData.title}
                      onChange={e => setFormData({...formData, title: e.target.value})}
                      className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                      placeholder="e.g. Q4 Market Update"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Category</label>
                    <select 
                      value={formData.category}
                      onChange={e => setFormData({...formData, category: e.target.value})}
                      className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                    >
                      {CATEGORIES.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                    </select>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Video Stream URL</label>
                  <input 
                    required
                    type="text" 
                    value={formData.videoUrl}
                    onChange={e => setFormData({...formData, videoUrl: e.target.value})}
                    className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                    placeholder="YouTube, Vimeo, or Loom link"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Thumbnail</label>
                    <div className="flex items-center gap-4">
                      {formData.thumbnail && (
                        <img src={formData.thumbnail} className="w-16 h-16 object-cover rounded-xl border border-slate-200" alt="Thumbnail" />
                      )}
                      <input 
                        type="file" 
                        accept="image/*"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            try {
                              const url = await uploadThumbnail(editingSession?.id || 'temp', file, 'session');
                              setFormData({...formData, thumbnail: url});
                            } catch (err) {
                              console.error('Thumbnail upload failed', err);
                            }
                          }
                        }}
                        className="text-[10px] font-bold text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-[10px] file:font-black file:bg-primary/10 file:text-primary hover:file:bg-primary/20"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Duration</label>
                    <input 
                      type="text" 
                      value={formData.duration}
                      onChange={e => setFormData({...formData, duration: e.target.value})}
                      className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold"
                      placeholder="e.g. 45:00"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Description</label>
                  <textarea 
                    rows={4}
                    value={formData.description}
                    onChange={e => setFormData({...formData, description: e.target.value})}
                    className="w-full bg-slate-50 border-none rounded-2xl px-6 py-4 focus:ring-2 focus:ring-primary/40 outline-none text-sm font-bold resize-none"
                    placeholder="What will agents learn in this session?"
                  />
                </div>

                <div className="bg-slate-50 p-8 rounded-[2rem] border border-slate-100">
                  <label className="block text-[10px] font-black uppercase text-primary mb-6 tracking-[0.2em]">Downloadable Resources</label>
                  <div className="space-y-3 mb-6">
                    {formData.resources.map((res, i) => (
                      <div key={i} className="flex items-center justify-between bg-white px-6 py-3 rounded-xl border border-slate-100 shadow-sm">
                        <div className="flex items-center gap-3">
                          <span className="material-icons text-slate-300 text-sm">description</span>
                          <span className="text-xs font-bold">{res.label}</span>
                        </div>
                        <button 
                          type="button" 
                          onClick={() => setFormData({...formData, resources: formData.resources.filter((_, idx) => idx !== i)})}
                          className="text-red-400 hover:text-red-600 transition-colors"
                        >
                          <span className="material-icons text-sm">close</span>
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-3">
                    <input 
                      type="text" 
                      placeholder="Resource Name" 
                      value={newResource.label} 
                      onChange={e => setNewResource({...newResource, label: e.target.value})} 
                      className="flex-1 bg-white border-none rounded-xl px-4 py-3 text-xs font-bold outline-none shadow-sm" 
                    />
                    <input 
                      type="text" 
                      placeholder="URL" 
                      value={newResource.url} 
                      onChange={e => setNewResource({...newResource, url: e.target.value})} 
                      className="flex-1 bg-white border-none rounded-xl px-4 py-3 text-xs font-bold outline-none shadow-sm" 
                    />
                    <button 
                      type="button" 
                      onClick={() => {
                        if (newResource.label && newResource.url) {
                          setFormData({...formData, resources: [...formData.resources, newResource]});
                          setNewResource({ label: '', url: '' });
                        }
                      }}
                      className="bg-kw-black text-white w-12 h-12 rounded-xl flex items-center justify-center shrink-0 hover:bg-primary transition-all shadow-lg"
                    >
                      <span className="material-icons">add</span>
                    </button>
                  </div>
                </div>

                <button 
                  type="submit" 
                  className="w-full py-6 bg-kw-black text-white rounded-[2rem] font-black text-xs uppercase tracking-[0.3em] shadow-2xl hover:bg-primary active:scale-[0.98] transition-all"
                >
                  {editingSession ? 'Update Archive' : 'Build & Archive Resource'}
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default OnDemandLibrary;
