
import React, { useMemo } from 'react';
import { TrainingEvent, EventCategory, ViewMode } from '../types';

interface CalendarGridProps {
  events: TrainingEvent[];
  onEventClick: (event: TrainingEvent) => void;
  viewMode: ViewMode;
  currentDate: Date;
  onDateChange: (date: Date) => void;
}

const CalendarGrid: React.FC<CalendarGridProps> = ({ 
  events, 
  onEventClick, 
  viewMode,
  currentDate,
  onDateChange
}) => {
  
  // Get User's Timezone
  const userTimezone = useMemo(() => {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  }, []);

  const getCategoryColor = (event: TrainingEvent) => {
    // Removed the 'synced' override so the visual shader always reflects the actual category
    switch(event.category) {
      case EventCategory.LEAD_GEN: return 'bg-primary border-primary';
      case EventCategory.TECHNOLOGY: return 'bg-kw-black border-kw-black';
      case EventCategory.LUXURY: return 'bg-amber-600 border-amber-600';
      case EventCategory.COMMERCIAL: return 'bg-blue-600 border-blue-600';
      case EventCategory.OFFICE_MEETING: return 'bg-slate-500 border-slate-500';
      case EventCategory.NETWORKING: return 'bg-purple-600 border-purple-600';
      default: return 'bg-blue-600 border-blue-600'; // Fallback for generic 'Synced' if no specific category matched
    }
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

    // 4. Padding for next month to complete the grid (usually 35 or 42 cells)
    const totalSlots = 42; // 6 rows * 7 cols to be safe
    const filledSlots = prevMonthDays.length + currentMonthDays.length;
    const nextMonthDays = [];
    for (let i = 1; i <= (totalSlots - filledSlots); i++) {
      nextMonthDays.push(new Date(year, month + 1, i));
    }

    const allDays = [...prevMonthDays, ...currentMonthDays, ...nextMonthDays];

    return (
      <div className="grid grid-cols-7 grid-rows-6 min-h-[700px]">
        {allDays.map((date, idx) => {
            const isCurrentMonth = date.getMonth() === month;
            const isToday = isSameDay(date, new Date());
            const dayEvents = events.filter(e => isSameDay(e.start, date));
            
            return (
                <div 
                    key={idx} 
                    className={`p-3 border-r border-b border-primary/5 transition-colors relative group hover:bg-slate-50/50 ${isToday ? 'bg-primary/[0.02]' : ''} ${!isCurrentMonth ? 'bg-slate-50/30' : ''}`}
                >
                    <div className="flex justify-between items-start mb-2">
                        <span className={`text-sm font-bold ${isToday ? 'text-primary' : (isCurrentMonth ? 'text-slate-900' : 'text-slate-300')}`}>
                            {date.getDate()}
                        </span>
                        {isToday && <span className="text-[9px] font-black bg-primary text-white px-2 py-0.5 rounded-full uppercase">Today</span>}
                    </div>
                    <div className="space-y-1.5 overflow-y-auto max-h-[80px] custom-scrollbar pr-1">
                        {dayEvents.map(event => (
                            <div 
                                key={event.id}
                                onClick={() => onEventClick(event)}
                                className={`p-2 rounded-lg border-l-4 cursor-pointer hover:brightness-95 transition-all shadow-sm ${getCategoryColor(event)} bg-opacity-10 border-opacity-100`}
                            >
                                <div className="flex items-center justify-between">
                                    <p className={`text-[9px] font-black uppercase ${event.source === 'synced' ? 'text-blue-600' : 'text-kw-black'}`}>
                                        {new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(event.start)}
                                    </p>
                                    {event.source === 'synced' && <span className="material-icons text-[10px] text-blue-400">sync</span>}
                                </div>
                                <p className="text-[10px] font-bold text-slate-800 leading-tight truncate">{event.title}</p>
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
      <div className="grid grid-cols-7 min-h-[600px]">
        {weekDays.map(date => {
          const isToday = isSameDay(date, new Date());
          const dayEvents = events.filter(e => isSameDay(e.start, date));
          
          return (
            <div key={date.toISOString()} className={`p-4 border-r border-b border-primary/5 ${isToday ? 'bg-primary/[0.02]' : ''}`}>
               <div className="text-center mb-6">
                 <p className="text-[10px] font-black uppercase text-slate-400 mb-1">
                    {new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(date)}
                 </p>
                 <p className={`text-2xl font-black ${isToday ? 'text-primary' : 'text-kw-black'}`}>
                    {date.getDate()}
                 </p>
               </div>
               <div className="space-y-3">
                 {dayEvents.map(event => (
                   <div 
                     key={event.id}
                     onClick={() => onEventClick(event)}
                     className={`p-3 rounded-xl border-l-4 cursor-pointer hover:scale-[1.02] transition-all shadow-md ${getCategoryColor(event)} bg-opacity-10 border-opacity-100`}
                   >
                     <div className="flex items-center justify-between mb-1">
                        <p className="text-[10px] font-black text-slate-500">
                            {new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(event.start)}
                        </p>
                        {event.source === 'synced' && <span className="material-icons text-[10px] text-blue-400">sync</span>}
                     </div>
                     <p className="text-xs font-bold text-slate-900 leading-snug">{event.title}</p>
                     <p className="text-[10px] font-medium text-slate-500 mt-2 flex items-center gap-1">
                        <span className="material-icons text-[12px]">place</span> {event.location}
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
      <div className="p-8 min-h-[600px] bg-white">
        <div className="max-w-3xl mx-auto">
          <div className="mb-10 flex items-end gap-4">
             <h3 className="text-6xl font-black tracking-tighter">{currentDate.getDate()}</h3>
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
                className={`flex gap-6 p-6 rounded-[2rem] border-2 border-primary/5 hover:border-primary/20 transition-all cursor-pointer bg-slate-50 group relative`}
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
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-2">
                    <span className={`w-2 h-2 rounded-full ${getCategoryColor(event).split(' ')[0]}`}></span>
                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">{event.category}</span>
                  </div>
                  <h4 className="text-xl font-bold mb-2 group-hover:text-primary transition-colors">{event.title}</h4>
                  <p className="text-sm text-slate-500 font-medium leading-relaxed mb-4">{event.description}</p>
                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-2">
                       <img src={event.instructor.avatar} className="w-6 h-6 rounded-full" alt="" />
                       <span className="text-xs font-bold">{event.instructor.name}</span>
                    </div>
                    <div className="flex items-center gap-1 text-slate-400">
                       <span className="material-icons text-xs">location_on</span>
                       <span className="text-[10px] font-bold">{event.location}</span>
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
    <div className="flex-1 p-8">
      <div className="max-w-7xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-6">
            <h2 className="text-3xl font-extrabold tracking-tight">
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
            <button className="flex items-center gap-2 bg-primary/5 text-primary px-5 py-2 rounded-xl font-bold text-sm hover:bg-primary/10 transition-all">
              <span className="material-icons text-lg">filter_list</span>
              Advanced Filters
            </button>
          </div>
        </div>

        <div className="bg-white rounded-[2rem] border border-primary/10 shadow-2xl shadow-primary/5 overflow-hidden">
          {viewMode !== ViewMode.DAY && (
            <div className="grid grid-cols-7 border-b border-primary/10 bg-slate-50/50">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                <div key={day} className="py-4 text-center text-[10px] font-black uppercase tracking-widest text-slate-400">
                  {day}
                </div>
              ))}
            </div>
          )}

          {viewMode === ViewMode.MONTH && renderMonthView()}
          {viewMode === ViewMode.WEEK && renderWeekView()}
          {viewMode === ViewMode.DAY && renderDayView()}
        </div>
      </div>
    </div>
  );
};

export default CalendarGrid;
