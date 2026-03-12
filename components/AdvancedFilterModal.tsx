
import React from 'react';
import { FilterState, Instructor, MarketCenter } from '../types';

interface AdvancedFilterModalProps {
  isOpen: boolean;
  onClose: () => void;
  filters: FilterState;
  onFilterChange: (filters: FilterState) => void;
  instructors: Instructor[];
  marketCenters: MarketCenter[];
}

const AdvancedFilterModal: React.FC<AdvancedFilterModalProps> = ({ 
  isOpen, 
  onClose, 
  filters, 
  onFilterChange,
  instructors,
  marketCenters
}) => {
  if (!isOpen) return null;

  const toggleInstructor = (id: string) => {
    const current = filters.instructorIds;
    if (current.includes(id)) {
      onFilterChange({ ...filters, instructorIds: current.filter(i => i !== id) });
    } else {
      onFilterChange({ ...filters, instructorIds: [...current, id] });
    }
  };

  const toggleMarketCenter = (id: string) => {
    const current = filters.marketCenterIds || [];
    if (current.includes(id)) {
      onFilterChange({ ...filters, marketCenterIds: current.filter(i => i !== id) });
    } else {
      onFilterChange({ ...filters, marketCenterIds: [...current, id] });
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
      <div className="absolute inset-0 bg-kw-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-lg bg-white rounded-[2rem] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[80vh]">
        <div className="p-6 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
             <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                <span className="material-icons text-primary">filter_list</span>
             </div>
             <h2 className="text-xl font-black text-kw-black tracking-tight">Advanced Filters</h2>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full transition-all">
            <span className="material-icons text-slate-400">close</span>
          </button>
        </div>

        <div className="p-8 overflow-y-auto custom-scrollbar space-y-8">
          {/* Format Section */}
          <section>
            <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 mb-4 ml-1">Event Format</h3>
            <div className="grid grid-cols-3 gap-3">
              {(['all', 'in-person', 'virtual'] as const).map(option => (
                <button
                  key={option}
                  onClick={() => onFilterChange({ ...filters, format: option })}
                  className={`py-3 px-2 rounded-xl text-xs font-bold capitalize transition-all border ${
                    filters.format === option 
                      ? 'bg-kw-black text-white border-kw-black shadow-lg' 
                      : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {option === 'all' ? 'Any Format' : option}
                </button>
              ))}
            </div>
          </section>

          {/* Market Centers Section */}
          <section>
            <div className="flex items-center justify-between mb-4">
               <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Hosting Market Center</h3>
               {(filters.marketCenterIds?.length || 0) > 0 && (
                   <button 
                     onClick={() => onFilterChange({...filters, marketCenterIds: []})}
                     className="text-[10px] font-bold text-primary hover:underline"
                   >
                     Clear
                   </button>
               )}
            </div>
            <div className="flex flex-wrap gap-2">
              {marketCenters.map(mc => (
                <button
                  key={mc.id}
                  onClick={() => toggleMarketCenter(mc.id)}
                  className={`px-4 py-2 rounded-full text-[10px] font-black uppercase tracking-widest transition-all border ${
                    filters.marketCenterIds?.includes(mc.id)
                      ? 'bg-primary text-white border-primary shadow-md'
                      : 'bg-slate-50 text-slate-500 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {mc.name}
                </button>
              ))}
              {marketCenters.length === 0 && (
                <p className="text-xs text-slate-400 italic">No market centers available.</p>
              )}
            </div>
          </section>

          {/* Instructors Section */}
          <section>
            <div className="flex items-center justify-between mb-4">
               <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Instructors / Hosts</h3>
               {filters.instructorIds.length > 0 && (
                   <button 
                     onClick={() => onFilterChange({...filters, instructorIds: []})}
                     className="text-[10px] font-bold text-primary hover:underline"
                   >
                     Clear Selection
                   </button>
               )}
            </div>
            <div className="space-y-3">
              {instructors.length > 0 ? instructors.map(inst => (
                <label key={inst.id} className="flex items-center gap-4 p-3 rounded-2xl border border-transparent hover:bg-slate-50 hover:border-slate-100 cursor-pointer group transition-all">
                  <div className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition-colors ${filters.instructorIds.includes(inst.id) ? 'bg-primary border-primary' : 'border-slate-300 bg-white'}`}>
                    {filters.instructorIds.includes(inst.id) && <span className="material-icons text-xs text-white">check</span>}
                  </div>
                  <input 
                    type="checkbox" 
                    className="hidden" 
                    checked={filters.instructorIds.includes(inst.id)}
                    onChange={() => toggleInstructor(inst.id)}
                  />
                  <img src={inst.avatar} className="w-8 h-8 rounded-full object-cover" alt="" />
                  <div className="flex-1">
                    <p className={`text-sm font-bold transition-colors ${filters.instructorIds.includes(inst.id) ? 'text-kw-black' : 'text-slate-600'}`}>{inst.name}</p>
                    <p className="text-[10px] text-slate-400 font-medium truncate">{inst.role}</p>
                  </div>
                </label>
              )) : (
                  <p className="text-xs text-slate-400 font-medium italic p-4 text-center">No instructors found in current events.</p>
              )}
            </div>
          </section>
        </div>

        <div className="p-6 border-t border-slate-100 bg-slate-50/50 flex gap-4">
           <button 
             onClick={() => onFilterChange({ format: 'all', instructorIds: [], marketCenterIds: [] })}
             className="px-6 py-4 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-200 transition-colors uppercase tracking-widest"
           >
             Reset All
           </button>
           <button 
             onClick={onClose}
             className="flex-1 py-4 bg-primary text-white rounded-xl text-xs font-black uppercase tracking-widest shadow-xl hover:bg-kw-red transition-all"
           >
             View Results
           </button>
        </div>
      </div>
    </div>
  );
};

export default AdvancedFilterModal;
