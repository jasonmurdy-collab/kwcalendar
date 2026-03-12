
import React, { useState } from 'react';
import { ViewMode, User, UserRole, EventCategory } from '../types';
import { isAdmin as checkIsAdmin, isSuperAdmin } from '../services/permissions';
import ProfileModal from './ProfileModal';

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
  categoryColors?: Record<string, string>;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  showMySchedule?: boolean;
  onToggleMySchedule?: (show: boolean) => void;
  currentTheme?: 'modern' | 'editorial';
  onThemeChange?: (theme: 'modern' | 'editorial') => void;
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
  onCategoryToggle,
  categoryColors = {},
  searchQuery = '',
  onSearchChange,
  showMySchedule = false,
  onToggleMySchedule,
  currentTheme = 'modern',
  onThemeChange
}) => {
  const [showProfile, setShowProfile] = useState(false);
  const isAdmin = checkIsAdmin(user);
  const isEditorial = currentTheme === 'editorial';

  // Helper to check if current view is an admin view
  const isAdminView = (view: ViewMode) => {
    return [
      ViewMode.ADMIN_SCHEDULE, 
      ViewMode.ADMIN_LIBRARY, 
      ViewMode.ADMIN_FEEDS, 
      ViewMode.ADMIN_MC, 
      ViewMode.ADMIN_USERS,
      ViewMode.ADMIN_SETTINGS
    ].includes(view);
  };

  return (
    <div className={`flex flex-col h-screen overflow-hidden ${isEditorial ? 'bg-white' : 'bg-kw-slate'}`}>
      {/* Header */}
      <header className={`${isEditorial ? 'bg-white border-b border-black h-24' : 'bg-white border-b border-primary/10 h-16'} flex items-center justify-between px-6 shrink-0 z-50 shadow-sm transition-all`}>
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3 cursor-pointer" onClick={() => onViewChange(ViewMode.MONTH)}>
            {isEditorial ? (
              <div className="flex flex-col">
                <div className="flex items-baseline gap-2">
                  <span className="text-black font-black text-4xl tracking-tighter">KW.</span>
                  <span className="text-[10px] font-bold tracking-[0.2em] text-slate-400 uppercase">The Professional Standard</span>
                </div>
                <h1 className="text-2xl font-heading font-bold tracking-tight -mt-1">
                  Training<span className="italic font-normal">Connect</span>
                </h1>
              </div>
            ) : (
              <>
                <div className="w-10 h-10 bg-primary flex items-center justify-center rounded-lg shadow-lg shadow-primary/20">
                  <span className="text-white font-extrabold text-xl">KW</span>
                </div>
                <h1 className="text-xl font-heading font-bold tracking-tight hidden md:block">
                  Training<span className="text-primary">Connect</span>
                </h1>
              </>
            )}
          </div>
        </div>

        {isEditorial && (
          <nav className="hidden xl:flex items-center gap-8">
            <button 
              onClick={() => onCategoryToggle?.(EventCategory.MASTERY)}
              className={`text-[10px] font-black tracking-[0.2em] transition-colors ${selectedCategories.includes(EventCategory.MASTERY) ? 'text-primary' : 'text-slate-900 hover:text-primary'}`}
            >
              MASTERY
            </button>
            <button 
              onClick={() => onCategoryToggle?.(EventCategory.NETWORKING)}
              className={`text-[10px] font-black tracking-[0.2em] transition-colors ${selectedCategories.includes(EventCategory.NETWORKING) ? 'text-primary' : 'text-slate-900 hover:text-primary'}`}
            >
              GLOBAL EVENTS
            </button>
            <button 
              onClick={() => onViewChange(ViewMode.ON_DEMAND)}
              className="text-[10px] font-black tracking-[0.2em] text-slate-900 hover:text-primary transition-colors"
            >
              ARCHIVE
            </button>
          </nav>
        )}

        <div className="flex items-center gap-4">
          <div className={`flex-1 max-w-xl mx-8 hidden lg:block ${isEditorial ? 'opacity-0 w-0 overflow-hidden' : ''}`}>
            <div className="relative group">
              <span className="material-icons absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-primary transition-colors">search</span>
              <input 
                type="text" 
                placeholder="Search training, instructors, or recordings..." 
                value={searchQuery}
                onChange={(e) => onSearchChange && onSearchChange(e.target.value)}
                className="w-full bg-slate-100 border-none rounded-2xl pl-12 pr-4 py-2 focus:ring-2 focus:ring-primary/40 transition-all outline-none text-sm font-medium"
              />
            </div>
          </div>

          {isEditorial && (
            <div className="relative flex items-center">
              <input 
                type="text" 
                placeholder="Search..." 
                value={searchQuery}
                onChange={(e) => onSearchChange && onSearchChange(e.target.value)}
                className="w-40 bg-transparent border-b border-black py-1 px-2 text-xs font-bold focus:w-64 transition-all outline-none"
              />
              <span className="material-icons text-lg -ml-6 pointer-events-none">search</span>
            </div>
          )}

          <button 
            onClick={() => onThemeChange?.(isEditorial ? 'modern' : 'editorial')}
            className={`flex items-center gap-2 px-4 py-2 transition-all ${isEditorial ? 'text-black hover:text-primary border border-black' : 'text-slate-400 hover:text-primary bg-slate-50 rounded-xl border border-slate-200'}`}
            title="Toggle Theme"
          >
            <span className="material-icons text-lg">{isEditorial ? 'grid_view' : 'newspaper'}</span>
            <span className="text-[10px] font-black uppercase tracking-widest hidden sm:block">
              {isEditorial ? 'Modern View' : 'Editorial View'}
            </span>
          </button>

          <button 
            onClick={onSyncClick}
            className={`flex items-center gap-2 font-bold text-sm transition-all ${isEditorial ? 'bg-black text-white px-6 py-3 uppercase tracking-widest text-[10px]' : 'bg-white text-slate-700 border border-slate-200 px-4 py-2 rounded-xl hover:bg-slate-50'}`}
          >
            {!isEditorial && <span className="material-icons text-lg text-primary">sync</span>}
            <span>Sync Calendar</span>
          </button>

          <div className={`h-8 w-px bg-slate-200 mx-2 ${isEditorial ? 'hidden' : ''}`}></div>

          {!user ? (
            <button 
              onClick={onLoginClick}
              className={`${isEditorial ? 'text-black font-black text-[10px] uppercase tracking-widest border-b-2 border-black pb-1' : 'bg-kw-black text-white px-6 py-2 rounded-xl font-bold text-sm hover:bg-black shadow-lg'}`}
            >
              Sign In
            </button>
          ) : (
            <div className="flex items-center gap-3 pl-2">
              <div className={`text-right hidden sm:block ${isEditorial ? 'hidden' : ''}`}>
                <p className="text-xs font-black text-kw-black leading-none uppercase">{user.name}</p>
                <p className="text-[10px] font-bold text-slate-400 capitalize">{user.role}</p>
              </div>
              <div className="relative group">
                <div className={`overflow-hidden cursor-pointer transition-colors ${isEditorial ? 'h-10 w-10 border border-black p-0.5' : 'h-10 w-10 rounded-full border-2 border-primary/20 p-0.5 hover:border-primary'}`}>
                  <img 
                    src={user.avatar || `https://ui-avatars.com/api/?name=${user.name}&background=e21d24&color=fff`} 
                    className={`w-full h-full object-cover ${isEditorial ? '' : 'rounded-full'}`} 
                    alt="User"
                  />
                </div>
                {/* User Dropdown */}
                <div className={`absolute right-0 top-full mt-2 w-48 bg-white shadow-2xl border border-slate-100 py-2 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50 ${isEditorial ? 'border-black' : 'rounded-2xl'}`}>
                  <div className={`px-4 py-2 border-b border-slate-50 mb-1 ${isEditorial ? 'border-black' : ''}`}>
                    <p className="text-[10px] font-black text-slate-400 uppercase">Account</p>
                  </div>
                  <button 
                    onClick={() => setShowProfile(true)}
                    className="w-full text-left px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50 hover:text-primary transition-colors flex items-center gap-2"
                  >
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
        <aside className={`w-72 bg-white overflow-y-auto custom-scrollbar hidden lg:flex flex-col p-6 shrink-0 transition-all ${isEditorial ? 'border-r border-black' : 'border-r border-primary/10'}`}>
          <div className="space-y-8">
            {isEditorial && (
              <div className="mb-8">
                <button 
                  onClick={() => onThemeChange?.('modern')}
                  className="w-full flex items-center justify-between px-4 py-3 border border-black hover:bg-black hover:text-white transition-all group"
                >
                  <span className="text-[10px] font-black uppercase tracking-widest">Modern Edition</span>
                  <span className="material-icons text-sm group-hover:translate-x-1 transition-transform">east</span>
                </button>
              </div>
            )}

            <div>
              <h3 className={`text-[10px] font-black uppercase tracking-widest mb-4 ${isEditorial ? 'text-black border-b border-black pb-2' : 'text-slate-400'}`}>Discovery</h3>
              <div className="space-y-2">
                <button 
                  onClick={() => { onViewChange(ViewMode.MONTH); onToggleMySchedule?.(false); }}
                  className={`w-full flex items-center gap-3 px-4 py-2.5 font-bold text-sm transition-all ${[ViewMode.MONTH, ViewMode.WEEK, ViewMode.DAY].includes(activeView) && !showMySchedule ? (isEditorial ? 'bg-black text-white' : 'bg-primary/10 text-primary') : 'text-slate-500 hover:bg-slate-50'} ${isEditorial ? 'rounded-none' : 'rounded-xl'}`}
                >
                  <span className="material-icons">calendar_today</span>
                  Live Calendar
                </button>
                {user && (
                  <button 
                    onClick={() => { onViewChange(ViewMode.MONTH); onToggleMySchedule?.(true); }}
                    className={`w-full flex items-center gap-3 px-4 py-2.5 font-bold text-sm transition-all ${[ViewMode.MONTH, ViewMode.WEEK, ViewMode.DAY].includes(activeView) && showMySchedule ? (isEditorial ? 'bg-black text-white' : 'bg-primary/10 text-primary') : 'text-slate-500 hover:bg-slate-50'} ${isEditorial ? 'rounded-none' : 'rounded-xl'}`}
                  >
                    <span className="material-icons">event_available</span>
                    My Schedule
                  </button>
                )}
                <button 
                  onClick={() => { onViewChange(ViewMode.ON_DEMAND); onToggleMySchedule?.(false); }}
                  className={`w-full flex items-center gap-3 px-4 py-2.5 font-bold text-sm transition-all ${activeView === ViewMode.ON_DEMAND ? (isEditorial ? 'bg-black text-white' : 'bg-primary/10 text-primary') : 'text-slate-500 hover:bg-slate-50'} ${isEditorial ? 'rounded-none' : 'rounded-xl'}`}
                >
                  <span className="material-icons">play_circle_outline</span>
                  On-Demand
                </button>
              </div>
            </div>

            {isAdmin && (
              <div>
                <h3 className={`text-[10px] font-black uppercase tracking-widest mb-4 ${isEditorial ? 'text-black border-b border-black pb-2' : 'text-slate-400'}`}>Admin Console</h3>
                <div className="space-y-1">
                  {isSuperAdmin(user) && (
                    <>
                      <button 
                        onClick={() => onViewChange(ViewMode.ADMIN_FEEDS)}
                        className={`w-full flex items-center gap-3 px-4 py-2.5 font-bold text-sm transition-all ${activeView === ViewMode.ADMIN_FEEDS ? (isEditorial ? 'bg-black text-white' : 'bg-kw-black text-white shadow-lg') : 'text-slate-500 hover:bg-slate-50'} ${isEditorial ? 'rounded-none' : 'rounded-xl'}`}
                      >
                        <span className="material-icons text-lg">rss_feed</span>
                        Integrations
                      </button>
                      <button 
                        onClick={() => onViewChange(ViewMode.ADMIN_MC)}
                        className={`w-full flex items-center gap-3 px-4 py-2.5 font-bold text-sm transition-all ${activeView === ViewMode.ADMIN_MC ? (isEditorial ? 'bg-black text-white' : 'bg-kw-black text-white shadow-lg') : 'text-slate-500 hover:bg-slate-50'} ${isEditorial ? 'rounded-none' : 'rounded-xl'}`}
                      >
                        <span className="material-icons text-lg">storefront</span>
                        Market Centers
                      </button>
                      <button 
                        onClick={() => onViewChange(ViewMode.ADMIN_USERS)}
                        className={`w-full flex items-center gap-3 px-4 py-2.5 font-bold text-sm transition-all ${activeView === ViewMode.ADMIN_USERS ? (isEditorial ? 'bg-black text-white' : 'bg-kw-black text-white shadow-lg') : 'text-slate-500 hover:bg-slate-50'} ${isEditorial ? 'rounded-none' : 'rounded-xl'}`}
                      >
                        <span className="material-icons text-lg">people</span>
                        Users
                      </button>
                      <button 
                        onClick={() => onViewChange(ViewMode.ADMIN_SETTINGS)}
                        className={`w-full flex items-center gap-3 px-4 py-2.5 font-bold text-sm transition-all ${activeView === ViewMode.ADMIN_SETTINGS ? (isEditorial ? 'bg-black text-white' : 'bg-kw-black text-white shadow-lg') : 'text-slate-500 hover:bg-slate-50'} ${isEditorial ? 'rounded-none' : 'rounded-xl'}`}
                      >
                        <span className="material-icons text-lg">tune</span>
                        Settings
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {!isAdminView(activeView) && activeView !== ViewMode.ON_DEMAND && (
              <>
                <div>
                  <h3 className={`text-[10px] font-black uppercase tracking-widest mb-4 ${isEditorial ? 'text-black border-b border-black pb-2' : 'text-slate-400'}`}>View Toggle</h3>
                  <div className={`grid grid-cols-3 gap-1 p-1 ${isEditorial ? 'bg-slate-50 border border-black' : 'bg-slate-100 rounded-xl'}`}>
                    {(['month', 'week', 'day'] as const).map((mode) => (
                      <button 
                        key={mode}
                        onClick={() => onViewChange(mode as ViewMode)}
                        className={`py-1.5 text-xs font-bold capitalize transition-all ${activeView === mode ? (isEditorial ? 'bg-black text-white' : 'bg-white shadow-sm text-primary') : 'text-slate-500 hover:text-slate-900'} ${isEditorial ? 'rounded-none' : 'rounded-lg'}`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className={`text-[10px] font-black uppercase tracking-widest mb-4 ${isEditorial ? 'text-black border-b border-black pb-2' : 'text-slate-400'}`}>Category Filters</h3>
                  <div className="space-y-3">
                    {Object.values(EventCategory).filter(c => c !== EventCategory.SYNCED).map((type) => (
                      <label key={type} className="flex items-center gap-3 cursor-pointer group">
                        <input 
                          type="checkbox" 
                          checked={selectedCategories.includes(type)}
                          onChange={() => onCategoryToggle && onCategoryToggle(type)}
                          className={`rounded border-slate-300 text-primary focus:ring-primary ${isEditorial ? 'rounded-none border-black' : ''}`}
                        />
                        <span className={`text-sm font-bold transition-colors ${isEditorial ? 'text-black group-hover:text-primary' : 'text-slate-600 group-hover:text-primary'}`}>{type}</span>
                        <span className="ml-auto w-2 h-2 rounded-full" style={{ backgroundColor: categoryColors[type] || '#ccc' }}></span>
                      </label>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </aside>

        {/* Main Content */}
        <main className={`flex-1 overflow-y-auto flex flex-col relative custom-scrollbar ${isEditorial ? 'bg-white' : 'bg-kw-slate'}`}>
          {children}
        </main>
      </div>

      {user && (
        <ProfileModal 
          isOpen={showProfile} 
          onClose={() => setShowProfile(false)} 
          user={user} 
        />
      )}
    </div>
  );
};

export default Layout;
