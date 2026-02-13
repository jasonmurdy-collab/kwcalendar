
export enum EventCategory {
  LEAD_GEN = 'Lead Gen',
  TECHNOLOGY = 'Technology',
  LUXURY = 'Luxury',
  COMMERCIAL = 'Commercial',
  OFFICE_MEETING = 'Office Meeting',
  NETWORKING = 'Networking',
  SYNCED = 'Synced'
}

export enum UserRole {
  GUEST = 'guest',
  ADMIN = 'admin'
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatar?: string;
}

export interface Instructor {
  id: string;
  name: string;
  role: string;
  avatar: string;
}

export interface MarketCenter {
  id: string;
  number: string; // e.g. "1172"
  name: string;   // e.g. "KW Advantage"
  location: string;
  logo: string;
}

export interface TrainingEvent {
  id: string;
  title: string;
  description: string;
  start: Date;
  end: Date;
  category: EventCategory;
  location: string;
  instructor: Instructor;
  isVirtual: boolean;
  registrationLink?: string;
  source?: 'local' | 'synced';
  feedId?: string;
}

export interface ResourceLink {
  label: string;
  url: string;
}

export interface OnDemandSession {
  id: string;
  title: string;
  description: string;
  thumbnail: string;
  videoUrl: string;
  duration: string;
  category: string;
  date: string;
  resources?: ResourceLink[];
}

export enum ViewMode {
  MONTH = 'month',
  WEEK = 'week',
  DAY = 'day',
  ON_DEMAND = 'on_demand',
  ADMIN = 'admin'
}

export interface CalendarFeed {
  id: string;
  name: string;
  url: string;
  status: 'active' | 'syncing' | 'error';
  lastSync: string;
}
