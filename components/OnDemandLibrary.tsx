
import React, { useState, useEffect } from 'react';
import { collection, query, orderBy, onSnapshot } from 'firebase/firestore';
import { db } from '../services/firebase';
import { OnDemandSession } from '../types';

const OnDemandLibrary: React.FC = () => {
  const [search, setSearch] = useState('');
  const [sessions, setSessions] = useState<OnDemandSession[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const q = query(collection(db, 'on_demand'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetched = snapshot.docs.map(doc => ({
        ...doc.data(),
        id: doc.id
      } as OnDemandSession));
      setSessions(fetched);
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const filtered = sessions.filter(s => 
    s.title.toLowerCase().includes(search.toLowerCase()) || 
    s.description.toLowerCase().includes(search.toLowerCase()) ||
    s.category.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="p-8">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-12">
          <div>
            <h2 className="text-4xl font-black tracking-tight mb-2 uppercase">Library</h2>
            <p className="text-slate-500 font-medium text-lg">Replay training sessions anywhere, anytime.</p>
          </div>
          <div className="relative w-full md:w-96">
            <span className="material-icons absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">search</span>
            <input 
              type="text" 
              placeholder="Search library..." 
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-white border-none rounded-2xl pl-12 pr-4 py-3 focus:ring-2 focus:ring-primary/40 transition-all outline-none text-sm font-bold shadow-sm"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-20">
            <div className="w-12 h-12 border-4 border-primary/20 border-t-primary rounded-full animate-spin mb-4"></div>
            <p className="text-slate-400 font-bold uppercase tracking-widest text-xs">Accessing Archives...</p>
          </div>
        ) : filtered.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {filtered.map((session) => (
              <div key={session.id} className="group bg-white rounded-3xl overflow-hidden border border-primary/5 shadow-sm hover:shadow-xl transition-all flex flex-col">
                <div className="relative aspect-video overflow-hidden">
                  <img src={session.thumbnail} alt={session.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" />
                  <div className="absolute inset-0 bg-kw-black/20 group-hover:bg-kw-black/40 transition-all flex items-center justify-center">
                    <div className="w-14 h-14 bg-white/90 backdrop-blur rounded-full flex items-center justify-center shadow-2xl group-hover:scale-110 transition-all">
                      <span className="material-icons text-primary text-3xl ml-1">play_arrow</span>
                    </div>
                  </div>
                  <div className="absolute bottom-3 right-3 bg-kw-black/80 backdrop-blur text-white text-[10px] font-black px-2 py-1 rounded">{session.duration}</div>
                </div>
                <div className="p-6 flex-1 flex flex-col">
                  <div className="flex items-center gap-3 mb-3">
                    <span className="px-2 py-0.5 bg-primary/10 text-primary text-[10px] font-black uppercase rounded">{session.category}</span>
                    <span className="text-[10px] font-bold text-slate-400 uppercase">{session.date}</span>
                  </div>
                  <h3 className="text-xl font-bold mb-2 group-hover:text-primary transition-colors">{session.title}</h3>
                  <p className="text-sm text-slate-500 line-clamp-2 mb-6 font-medium leading-relaxed">{session.description}</p>
                  
                  {session.resources && session.resources.length > 0 && (
                    <div className="mb-6 pt-4 border-t border-slate-50">
                      <p className="text-[10px] font-black uppercase text-slate-400 mb-3 tracking-widest">Training Resources</p>
                      <div className="flex flex-wrap gap-2">
                        {session.resources.map((res, i) => (
                          <a key={i} href={res.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 px-3 py-1.5 bg-slate-50 hover:bg-slate-100 rounded-lg text-[10px] font-black text-slate-600 transition-colors border border-slate-100">
                            <span className="material-icons text-xs">file_download</span> {res.label}
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                  <button className="mt-auto w-full py-3 bg-slate-900 text-white rounded-xl text-xs font-black uppercase tracking-widest hover:bg-black transition-all">Watch Replay</button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-20 bg-white rounded-[3rem] border border-dashed border-slate-200">
             <span className="material-icons text-6xl text-slate-200 mb-4">video_library</span>
             <h3 className="text-xl font-bold text-slate-400">No recordings found matching your search.</h3>
          </div>
        )}
      </div>
    </div>
  );
};

export default OnDemandLibrary;
