
import { TrainingEvent } from '../types';

export const formatCalendarDate = (date: Date) => {
  return date.toISOString().replace(/-|:|\.\d+/g, '');
};

export const generateGoogleCalendarUrl = (event: TrainingEvent) => {
  const base = 'https://www.google.com/calendar/render?action=TEMPLATE';
  const text = `&text=${encodeURIComponent(event.title)}`;
  const details = `&details=${encodeURIComponent(event.description)}`;
  const location = `&location=${encodeURIComponent(event.location)}`;
  const dates = `&dates=${formatCalendarDate(event.start)}/${formatCalendarDate(event.end)}`;
  return `${base}${text}${details}${location}${dates}`;
};

export const generateOutlookWebUrl = (event: TrainingEvent) => {
  const base = 'https://outlook.office.com/calendar/0/deeplink/compose?path=/calendar/action/compose&rru=addevent';
  const subject = `&subject=${encodeURIComponent(event.title)}`;
  const body = `&body=${encodeURIComponent(event.description)}`;
  const location = `&location=${encodeURIComponent(event.location)}`;
  const startdt = `&startdt=${event.start.toISOString()}`;
  const enddt = `&enddt=${event.end.toISOString()}`;
  return `${base}${subject}${body}${location}${startdt}${enddt}`;
};

export const downloadIcsFile = (event: TrainingEvent) => {
  // Generate required DTSTAMP (when the file was created)
  const dtstamp = new Date().toISOString().replace(/-|:|\.\d+/g, '');
  
  // Use the existing event ID for the UID if it looks like one, or fallback to a timestamp-based ID to prevent duplicates.
  // Ideally, use the UID from the source feed if available, but event.id is a decent proxy.
  const uid = event.id || `${Date.now()}@kwtrainingconnect.com`;

  const icsContent = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//KW TrainingConnect//NONSGML v1.0//EN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${dtstamp}`,
    `DTSTART:${formatCalendarDate(event.start)}`,
    `DTEND:${formatCalendarDate(event.end)}`,
    `SUMMARY:${event.title}`,
    `DESCRIPTION:${(event.description || '').replace(/\n/g, '\\n')}`,
    `LOCATION:${event.location}`,
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n'); // FIXED: RFC 5545 requires CRLF line endings

  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const link = document.createElement('a');
  link.href = window.URL.createObjectURL(blob);
  link.setAttribute('download', `${event.title.replace(/\s+/g, '_')}.ics`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};
