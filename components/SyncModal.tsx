
import React, { useState } from 'react';

interface SyncModalProps {
  onClose: () => void;
  onSyncTrigger?: () => void;
  isSyncing?: boolean;
}

const SyncModal: React.FC<SyncModalProps> = ({ onClose, onSyncTrigger, isSyncing }) => {
  const [feedUrl, setFeedUrl] = useState('');

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
      <div className="absolute inset-0 bg-kw-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-2xl bg-white rounded-[2.5rem] shadow-2xl overflow-hidden animate-in slide-in-from-bottom duration-300 flex flex-col max-h-[90vh]">
        <div className="p-10 overflow-y-auto custom-scrollbar">
          <div className="flex justify-between items-start mb-6">
            <div>
              <h2 className="text-3xl font-black text-kw-black tracking-tight mb-2">Sync Calendar Feeds</h2>
              <p className="text-slate-500 font-medium">Aggregating multiple sources into your master view.</p>
            </div>
            <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full transition-all">
              <span className="material-icons text-slate-400">close</span>
            </button>
          </div>

          {/* Help Section */}
          <div className="bg-blue-50 p-6 rounded-2xl border border-blue-100 mb-8">
            <h4 className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-blue-600 mb-3">
              <span className="material-icons text-sm">help</span> How to find your Link
            </h4>
            <ol className="list-decimal list-inside space-y-2 text-xs font-bold text-slate-600 ml-1">
              <li>Open Google Calendar Settings (Gear Icon)</li>
              <li>Select your calendar on the left sidebar</li>
              <li>Scroll down to <span className="text-kw-black">Integrate calendar</span></li>
              <li>Copy the <span className="bg-white px-1 py-0.5 rounded border border-blue-200 text-blue-700">Public address in iCal format</span></li>
              <li className="text-slate-400 font-medium italic mt-1 ml-4">Note: Ensure "Make available to public" is checked in Access Permissions.</li>
            </ol>
          </div>

          <div className="bg-slate-900 rounded-3xl p-8 text-white relative overflow-hidden shrink-0">
            <div className="relative z-10">
              <label className="block text-[10px] font-black uppercase text-slate-400 mb-3 tracking-widest">Manual iCal Integration</label>
              <div className="flex gap-3">
                <input 
                  type="text" 
                  value={feedUrl}
                  onChange={e => setFeedUrl(e.target.value)}
                  className="flex-1 bg-white/10 border-white/10 rounded-xl px-4 py-3 focus:ring-2 focus:ring-primary/40 outline-none text-sm placeholder:text-white/30 font-medium"
                  placeholder="https://calendar.google.com/.../basic.ics"
                />
                <button 
                  onClick={() => {
                    // Logic to pass URL back to parent would go here, 
                    // for now triggering the generic sync as per existing architecture
                    if(feedUrl) {
                        alert("For this demo, please add the feed via the Admin Dashboard. Clicking 'Connect' here will trigger a sync of existing feeds.");
                    }
                    if(onSyncTrigger) onSyncTrigger();
                  }}
                  disabled={isSyncing}
                  className="bg-primary px-6 py-3 rounded-xl font-bold text-sm hover:brightness-110 transition-all shadow-lg shadow-primary/20 disabled:opacity-50 whitespace-nowrap"
                >
                  {isSyncing ? 'Syncing...' : 'Connect'}
                </button>
              </div>
            </div>
            <div className="absolute right-[-20%] top-[-50%] w-64 h-64 bg-primary/20 rounded-full blur-[80px]"></div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SyncModal;
