
import React from 'react';
import { ViewMode, User, UserRole, EventCategory } from '../types';

interface LayoutProps {
  children: React.ReactNode;
  activeView: ViewMode;
  onViewChange: (view: ViewMode) => void;
  user: User | null;
  onLoginClick: () => void;
  onLogout: () => void;
  onSyncClick: () => void;
  selectedCategories?: string[];
  onCategoryToggle?: (category: string) => void;
}

const Layout: React.FC<LayoutProps> = ({ 
  children, 
  activeView, 
  onViewChange, 
  user, 
  onLoginClick, 
  onLogout,
  onSyncClick,
  selectedCategories = [],
  onCategoryToggle
}) => {
  const isAdmin = user?.role === UserRole.ADMIN;

  const getCategoryColorClass = (cat: string) => {
      switch(cat) {
          case EventCategory.LEAD_GEN: return 'bg-primary';
          case EventCategory.TECHNOLOGY: return 'bg-kw-black';
          case EventCategory.LUXURY: return 'bg-amber-500';
          case EventCategory.COMMERCIAL: return 'bg-blue-600';
          default: return 'bg-slate-400';
      }
  };

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-kw-slate">
      {/* Header */}
      <header className="bg-white border-b border-primary/10 h-16 flex items-center justify-between px-6 shrink-0 z-50 shadow-sm">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3 cursor-pointer" onClick={() => onViewChange(ViewMode.MONTH)}>
            <div className="w-10 h-10 bg-primary flex items-center justify-center rounded-lg shadow-lg shadow-primary/20">
              <span className="text-white font-extrabold text-xl">KW</span>
            </div>
            <h1 className="text-xl font-bold tracking-tight hidden md:block">
              Training<span className="text-primary">Connect</span>
            </h1>
          </div>
        </div>

        <div className="flex-1 max-w-xl mx-8">
          <div className="relative group">
            <span className="material-icons absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-primary transition-colors">search</span>
            <input 
              type="text" 
              placeholder="Search training, instructors, or recordings..." 
              className="w-full bg-slate-100 border-none rounded-2xl pl-12 pr-4 py-2 focus:ring-2 focus:ring-primary/40 transition-all outline-none text-sm font-medium"
            />
          </div>
        </div>

        <div className="flex items-center gap-4">
          <button 
            onClick={onSyncClick}
            className="flex items-center gap-2 bg-white text-slate-700 border border-slate-200 px-4 py-2 rounded-xl font-bold text-sm hover:bg-slate-50 transition-all"
          >
            <span className="material-icons text-lg text-primary">sync</span>
            <span className="hidden lg:inline">Sync Feeds</span>
          </button>

          <div className="h-8 w-px bg-slate-200 mx-2"></div>

          {!user ? (
            <button 
              onClick={onLoginClick}
              className="bg-kw-black text-white px-6 py-2 rounded-xl font-bold text-sm hover:bg-black transition-all shadow-lg"
            >
              Sign In
            </button>
          ) : (
            <div className="flex items-center gap-3 pl-2">
              <div className="text-right hidden sm:block">
                <p className="text-xs font-black text-kw-black leading-none uppercase">{user.name}</p>
                <p className="text-[10px] font-bold text-slate-400 capitalize">{user.role}</p>
              </div>
              <div className="relative group">
                <div className="h-10 w-10 rounded-full border-2 border-primary/20 p-0.5 overflow-hidden cursor-pointer hover:border-primary transition-colors">
                  <img 
                    src={user.avatar || `https://ui-avatars.com/api/?name=${user.name}&background=e21d24&color=fff`} 
                    className="w-full h-full object-cover rounded-full" 
                    alt="User"
                  />
                </div>
                {/* User Dropdown */}
                <div className="absolute right-0 top-full mt-2 w-48 bg-white rounded-2xl shadow-2xl border border-slate-100 py-2 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50">
                  <div className="px-4 py-2 border-b border-slate-50 mb-1">
                    <p className="text-[10px] font-black text-slate-400 uppercase">Account</p>
                  </div>
                  <button className="w-full text-left px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50 hover:text-primary transition-colors flex items-center gap-2">
                    <span className="material-icons text-lg">person_outline</span> Profile
                  </button>
                  <button 
                    onClick={onLogout}
                    className="w-full text-left px-4 py-2 text-sm font-bold text-primary hover:bg-red-50 transition-colors flex items-center gap-2"
                  >
                    <span className="material-icons text-lg">logout</span> Sign Out
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <aside className="w-72 bg-white border-r border-primary/10 overflow-y-auto custom-scrollbar hidden lg:flex flex-col p-6 shrink-0">
          <div className="space-y-8">
            <div>
              <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 mb-4">Discovery</h3>
              <div className="space-y-2">
                <button 
                  onClick={() => onViewChange(ViewMode.MONTH)}
                  className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl font-bold text-sm transition-all ${[ViewMode.MONTH, ViewMode.WEEK, ViewMode.DAY].includes(activeView) ? 'bg-primary/10 text-primary' : 'text-slate-500 hover:bg-slate-50'}`}
                >
                  <span className="material-icons">calendar_today</span>
                  Live Calendar
                </button>
                <button 
                  onClick={() => onViewChange(ViewMode.ON_DEMAND)}
                  className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl font-bold text-sm transition-all ${activeView === ViewMode.ON_DEMAND ? 'bg-primary/10 text-primary' : 'text-slate-500 hover:bg-slate-50'}`}
                >
                  <span className="material-icons">play_circle_outline</span>
                  On-Demand
                </button>
              </div>
            </div>

            {isAdmin && (
               <div>
                <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 mb-4">Management</h3>
                <div className="space-y-2">
                  <button 
                    onClick={() => onViewChange(ViewMode.ADMIN)}
                    className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl font-bold text-sm transition-all ${activeView === ViewMode.ADMIN ? 'bg-kw-black text-white' : 'text-slate-500 hover:bg-slate-50'}`}
                  >
                    <span className="material-icons">admin_panel_settings</span>
                    Admin Dashboard
                  </button>
                </div>
              </div>
            )}

            {activeView !== ViewMode.ON_DEMAND && activeView !== ViewMode.ADMIN && (
              <>
                <div>
                  <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 mb-4">View Toggle</h3>
                  <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl">
                    {(['month', 'week', 'day'] as const).map((mode) => (
                      <button 
                        key={mode}
                        onClick={() => onViewChange(mode as ViewMode)}
                        className={`py-1.5 text-xs font-bold rounded-lg capitalize transition-all ${activeView === mode ? 'bg-white shadow-sm text-primary' : 'text-slate-500 hover:text-slate-900'}`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 mb-4">Category Filters</h3>
                  <div className="space-y-3">
                    {[EventCategory.LEAD_GEN, EventCategory.TECHNOLOGY, EventCategory.LUXURY, EventCategory.COMMERCIAL, EventCategory.OFFICE_MEETING].map((type) => (
                      <label key={type} className="flex items-center gap-3 cursor-pointer group">
                        <input 
                          type="checkbox" 
                          checked={selectedCategories.includes(type)}
                          onChange={() => onCategoryToggle && onCategoryToggle(type)}
                          className="rounded border-slate-300 text-primary focus:ring-primary"
                        />
                        <span className="text-sm font-bold text-slate-600 group-hover:text-primary transition-colors">{type}</span>
                        <span className={`ml-auto w-2 h-2 rounded-full ${getCategoryColorClass(type)}`}></span>
                      </label>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 overflow-y-auto bg-kw-slate flex flex-col relative custom-scrollbar">
          {children}
        </main>
      </div>
    </div>
  );
};

export default Layout;
