
import React, { useMemo } from 'react';
import { TrainingEvent, EventCategory, ViewMode, User } from '../types';

interface CalendarGridProps {
  events: TrainingEvent[];
  onEventClick: (event: TrainingEvent) => void;
  viewMode: ViewMode;
  currentDate: Date;
  onDateChange: (date: Date) => void;
  categoryColors: Record<string, string>;
  onFilterClick?: () => void;
  currentTheme?: 'modern' | 'editorial';
  user: User | null;
}

const CalendarGrid: React.FC<CalendarGridProps> = ({ 
  events, 
  onEventClick, 
  viewMode,
  currentDate,
  onDateChange,
  categoryColors,
  onFilterClick,
  currentTheme = 'modern',
  user
}) => {
  const isEditorial = currentTheme === 'editorial';
  
  // Get User's Timezone
  const userTimezone = useMemo(() => {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  }, []);

  const hexToRgba = (hex: string, alpha: number) => {
    if (!hex) return 'rgba(0,0,0,0.1)';
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  };

  const getEventStyle = (event: TrainingEvent) => {
      const color = categoryColors[event.category] || categoryColors[EventCategory.SYNCED] || '#3b82f6';
      if (isEditorial) {
        return {
          backgroundColor: 'transparent',
          borderColor: color,
          borderLeftWidth: '2px',
          paddingLeft: '8px'
        };
      }
      return {
          backgroundColor: hexToRgba(color, 0.1),
          borderColor: color,
          borderLeftWidth: '4px'
      };
  };

  const isSameDay = (d1: Date, d2: Date) => {
    return d1.getFullYear() === d2.getFullYear() &&
           d1.getMonth() === d2.getMonth() &&
           d1.getDate() === d2.getDate();
  };

  // --- Dynamic Date Logic ---

  // Navigation Handlers
  const handlePrev = () => {
    const newDate = new Date(currentDate);
    if (viewMode === ViewMode.MONTH) newDate.setMonth(newDate.getMonth() - 1);
    else if (viewMode === ViewMode.WEEK) newDate.setDate(newDate.getDate() - 7);
    else newDate.setDate(newDate.getDate() - 1);
    onDateChange(newDate);
  };

  const handleNext = () => {
    const newDate = new Date(currentDate);
    if (viewMode === ViewMode.MONTH) newDate.setMonth(newDate.getMonth() + 1);
    else if (viewMode === ViewMode.WEEK) newDate.setDate(newDate.getDate() + 7);
    else newDate.setDate(newDate.getDate() + 1);
    onDateChange(newDate);
  };

  const handleToday = () => {
    onDateChange(new Date());
  };

  // --- Data Generation for Views ---

  const renderMonthView = () => {
    // 1. Determine first day of month
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstDayOfMonth = new Date(year, month, 1);
    
    // 2. Determine padding for previous month (0 = Sunday)
    const startDayOfWeek = firstDayOfMonth.getDay(); 
    const prevMonthDays = [];
    for (let i = startDayOfWeek - 1; i >= 0; i--) {
      const d = new Date(year, month, -i); // Works backwards
      prevMonthDays.push(d);
    }

    // 3. Days in current month
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const currentMonthDays = [];
    for (let i = 1; i <= daysInMonth; i++) {
      currentMonthDays.push(new Date(year, month, i));
    }

    // 4. Calculate total cells needed to fill complete weeks
    const totalDaysInGrid = prevMonthDays.length + currentMonthDays.length;
    const rowCount = Math.ceil(totalDaysInGrid / 7);
    const totalSlots = rowCount * 7;
    
    // 5. Padding for next month to complete the row
    const nextMonthDays = [];
    const remainingSlots = totalSlots - totalDaysInGrid;
    for (let i = 1; i <= remainingSlots; i++) {
      nextMonthDays.push(new Date(year, month + 1, i));
    }

    const allDays = [...prevMonthDays, ...currentMonthDays, ...nextMonthDays];

    return (
      <div 
        className="grid grid-cols-7 h-full min-h-[600px]"
        style={{ gridTemplateRows: `repeat(${rowCount}, minmax(0, 1fr))` }}
      >
        {allDays.map((date, idx) => {
            const isCurrentMonth = date.getMonth() === month;
            const isToday = isSameDay(date, new Date());
            const dayEvents = events.filter(e => isSameDay(e.start, date));
            
            return (
                <div 
                    key={idx} 
                    className={`calendar-cell p-2 border-r border-b transition-colors relative group flex flex-col min-w-0 ${isEditorial ? 'border-black/5 hover:bg-slate-50' : 'border-primary/5 hover:bg-slate-50/50'} ${isToday && !isEditorial ? 'bg-primary/[0.02]' : ''} ${!isCurrentMonth ? 'bg-slate-50/30' : ''}`}
                >
                    {isEditorial && isCurrentMonth && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.03] select-none">
                        <span className="text-8xl font-heading font-black italic">{date.getDate()}</span>
                      </div>
                    )}
                    <div className="flex justify-between items-start mb-1 shrink-0 relative z-10">
                        <span className={`text-sm font-bold ${isToday ? (isEditorial ? 'text-white bg-black w-6 h-6 flex items-center justify-center' : 'text-primary') : (isCurrentMonth ? 'text-slate-900' : 'text-slate-300')}`}>
                            {date.getDate()}
                        </span>
                        {isToday && !isEditorial && <span className="text-[8px] font-black bg-primary text-white px-1.5 py-0.5 rounded-full uppercase">Today</span>}
                        {isToday && isEditorial && <span className="text-[8px] font-black text-black uppercase tracking-widest mt-1">Today</span>}
                    </div>
                    <div className="flex-1 space-y-1 overflow-y-auto custom-scrollbar pr-1 min-h-0">
                        {dayEvents.map(event => (
                            <div 
                                key={event.id}
                                onClick={() => onEventClick(event)}
                                className="p-1.5 rounded-md cursor-pointer hover:brightness-95 transition-all shadow-sm overflow-hidden"
                                style={getEventStyle(event)}
                            >
                                <div className="flex items-center justify-between">
                                    <p className={`text-[8px] font-black uppercase ${event.source === 'synced' ? 'text-blue-600' : 'text-kw-black'}`}>
                                        {new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(event.start)}
                                    </p>
                                    <div className="flex items-center gap-0.5">
                                      {user && event.attendees?.includes(user.id) && (
                                        <span className="material-icons text-[10px] text-green-500 font-black">check_circle</span>
                                      )}
                                      {event.source === 'synced' && <span className="material-icons text-[10px] text-blue-400">sync</span>}
                                    </div>
                                </div>
                                <p className="text-[9px] font-bold text-slate-800 leading-tight truncate">{event.title}</p>
                            </div>
                        ))}
                    </div>
                </div>
            );
        })}
      </div>
    );
  };

  const renderWeekView = () => {
    // Determine start of week (Sunday)
    const startOfWeek = new Date(currentDate);
    const day = startOfWeek.getDay();
    const diff = startOfWeek.getDate() - day; // Adjust date back to Sunday
    startOfWeek.setDate(diff);

    const weekDays = [];
    for (let i = 0; i < 7; i++) {
        const d = new Date(startOfWeek);
        d.setDate(startOfWeek.getDate() + i);
        weekDays.push(d);
    }

    return (
      <div className="grid grid-cols-7 h-full min-h-[600px] overflow-y-auto" style={{ gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }}>
        {weekDays.map(date => {
          const isToday = isSameDay(date, new Date());
          const dayEvents = events.filter(e => isSameDay(e.start, date));
          
          return (
            <div key={date.toISOString()} className={`calendar-cell p-4 border-r border-b border-primary/5 ${isToday ? 'bg-primary/[0.02]' : ''} min-h-[200px] min-w-0 flex flex-col`}>
               <div className="text-center mb-6 shrink-0">
                 <p className="text-[10px] font-black uppercase text-slate-400 mb-1">
                    {new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(date)}
                 </p>
                 <p className={`text-2xl font-black ${isToday ? 'text-primary' : 'text-kw-black'}`}>
                    {date.getDate()}
                 </p>
               </div>
               <div className="space-y-3 flex-1">
                 {dayEvents.map(event => (
                   <div 
                     key={event.id}
                     onClick={() => onEventClick(event)}
                     className="p-3 rounded-xl cursor-pointer hover:scale-[1.02] transition-all shadow-md overflow-hidden flex flex-col min-w-0"
                     style={getEventStyle(event)}
                   >
                     <div className="flex items-center justify-between mb-1 shrink-0">
                        <p className="text-[10px] font-black text-slate-500">
                            {new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(event.start)}
                        </p>
                        <div className="flex items-center gap-1">
                          {user && event.attendees?.includes(user.id) && (
                            <span className="material-icons text-[12px] text-green-500">check_circle</span>
                          )}
                          {event.source === 'synced' && <span className="material-icons text-[10px] text-blue-400">sync</span>}
                        </div>
                     </div>
                     <p className="text-xs font-bold text-slate-900 leading-snug break-words">{event.title}</p>
                     <p className="text-[10px] font-medium text-slate-500 mt-2 flex items-start gap-1 overflow-hidden">
                        <span className="material-icons text-[12px] mt-0.5 shrink-0">place</span>
                        <span className="break-all line-clamp-2">{event.location}</span>
                     </p>
                   </div>
                 ))}
               </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderDayView = () => {
    const dayEvents = events.filter(e => isSameDay(e.start, currentDate));
    
    return (
      <div className="p-8 h-full overflow-y-auto bg-white">
        <div className="max-w-3xl mx-auto">
          <div className="mb-10 flex items-end gap-4">
             <h3 className="text-6xl font-heading font-black tracking-tighter">{currentDate.getDate()}</h3>
             <div className="mb-2">
               <p className="text-xl font-bold text-kw-black">
                   {new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(currentDate)}
               </p>
               <p className="text-sm font-bold text-slate-400 uppercase tracking-widest">
                   {new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(currentDate)}
               </p>
             </div>
          </div>
          <div className="space-y-6">
            {dayEvents.length > 0 ? dayEvents.map(event => (
              <div 
                key={event.id}
                onClick={() => onEventClick(event)}
                className={`flex gap-6 p-6 rounded-[2rem] border-2 transition-all cursor-pointer bg-slate-50 group relative hover:shadow-lg`}
                style={{ borderColor: getEventStyle(event).borderColor }}
              >
                {event.source === 'synced' && (
                  <div className="absolute top-4 right-6 flex items-center gap-2 bg-blue-50 px-3 py-1 rounded-full border border-blue-100">
                    <span className="material-icons text-blue-500 text-sm">sync</span>
                    <span className="text-[10px] font-black text-blue-600 uppercase">External Feed</span>
                  </div>
                )}
                <div className="w-24 shrink-0 text-center border-r border-slate-200">
                  <p className="text-lg font-black text-kw-black">{new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false }).format(event.start)}:00</p>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">{new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }).format(event.start).split(' ')[1]}</p>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: getEventStyle(event).borderColor }}></span>
                      <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">{event.category}</span>
                    </div>
                    {user && event.attendees?.includes(user.id) && (
                      <div className="flex items-center gap-1 bg-green-50 text-green-600 px-2 py-0.5 rounded-full border border-green-100">
                        <span className="material-icons text-[10px]">check_circle</span>
                        <span className="text-[8px] font-black uppercase">Registered</span>
                      </div>
                    )}
                  </div>
                  <h4 className="text-xl font-bold mb-2 group-hover:text-primary transition-colors break-words">{event.title}</h4>
                  <p className="text-sm text-slate-500 font-medium leading-relaxed mb-4 break-words line-clamp-3">{event.description}</p>
                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-2">
                       <img src={event.instructor.avatar} className="w-6 h-6 rounded-full" alt="" />
                       <span className="text-xs font-bold">{event.instructor.name}</span>
                    </div>
                    <div className="flex items-center gap-1 text-slate-400 overflow-hidden">
                       <span className="material-icons text-xs shrink-0">location_on</span>
                       <span className="text-[10px] font-bold truncate">{event.location}</span>
                    </div>
                  </div>
                </div>
              </div>
            )) : (
              <div className="text-center py-20 bg-slate-50 rounded-[3rem] border border-dashed border-slate-200">
                <span className="material-icons text-4xl text-slate-300 mb-4">event_busy</span>
                <p className="text-slate-500 font-bold">No events scheduled for today.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

    return (
      <div className={`flex flex-col h-full ${isEditorial ? '' : 'p-4 lg:p-6'}`}>
        {!isEditorial && (
          <div className="flex items-center justify-between mb-4 shrink-0">
            <div className="flex items-center gap-6">
              <h2 className="text-3xl font-heading font-extrabold tracking-tight">
                {new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(currentDate)}
              </h2>
              <div className="flex items-center gap-2">
                <button onClick={handlePrev} className="p-2 hover:bg-white rounded-xl transition-all border border-transparent hover:border-slate-200">
                  <span className="material-icons">chevron_left</span>
                </button>
                <button onClick={handleToday} className="px-5 py-2 bg-white rounded-xl font-bold text-sm border border-primary/10 shadow-sm hover:bg-slate-50">Today</button>
                <button onClick={handleNext} className="p-2 hover:bg-white rounded-xl transition-all border border-transparent hover:border-slate-200">
                  <span className="material-icons">chevron_right</span>
                </button>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <span className="text-xs font-bold text-slate-400 italic">
                  {userTimezone.replace(/_/g, ' ')}
              </span>
              <div className="w-px h-6 bg-slate-200"></div>
              <button 
                onClick={onFilterClick}
                className="flex items-center gap-2 bg-primary/5 text-primary px-5 py-2 rounded-xl font-bold text-sm hover:bg-primary/10 transition-all"
              >
                <span className="material-icons text-lg">filter_list</span>
                Advanced Filters
              </button>
            </div>
          </div>
        )}

        <div className={`flex-1 bg-white overflow-hidden flex flex-col ${isEditorial ? '' : 'rounded-[2rem] border border-primary/10 shadow-2xl shadow-primary/5'}`}>
          {viewMode !== ViewMode.DAY && (
            <div className={`grid grid-cols-7 border-b shrink-0 ${isEditorial ? 'border-black bg-white' : 'border-primary/10 bg-slate-50/50'}`}>
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                <div key={day} className={`py-3 text-center text-[10px] font-black uppercase tracking-widest ${isEditorial ? 'text-black' : 'text-slate-400'}`}>
                  {day}
                </div>
              ))}
            </div>
          )}

          <div className="flex-1 overflow-hidden relative">
             {viewMode === ViewMode.MONTH && renderMonthView()}
             {viewMode === ViewMode.WEEK && renderWeekView()}
             {viewMode === ViewMode.DAY && renderDayView()}
          </div>
        </div>
    </div>
  );
};

export default CalendarGrid;
