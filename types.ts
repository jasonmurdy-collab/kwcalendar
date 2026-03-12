
export enum EventCategory {
  LEAD_GEN = 'Lead Gen',
  TECHNOLOGY = 'Technology',
  LUXURY = 'Luxury',
  COMMERCIAL = 'Commercial',
  OFFICE_MEETING = 'Office Meeting',
  NETWORKING = 'Networking',
  MASTERY = 'Mastery',
  SYNCED = 'Synced'
}

export enum UserRole {
  AGENT = 'agent',
  MC_ADMIN = 'mc_admin',
  SUPER_ADMIN = 'super_admin'
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatar?: string;
  marketCenterId?: string;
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
  description?: string;
  website?: string;
  phone?: string;
  email?: string;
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
  attendees?: string[];
  capacity?: number;
  marketCenterId?: string; // Links event to a specific MC
  thumbnail?: string;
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
  marketCenterId?: string; // Links session to a specific MC
}

export enum ViewMode {
  MONTH = 'month',
  WEEK = 'week',
  DAY = 'day',
  ON_DEMAND = 'on_demand',
  // Admin Views
  ADMIN_SCHEDULE = 'admin_schedule',
  ADMIN_LIBRARY = 'admin_library',
  ADMIN_FEEDS = 'admin_feeds',
  ADMIN_MC = 'admin_market_centers',
  ADMIN_USERS = 'admin_users',
  ADMIN_SETTINGS = 'admin_settings'
}

export interface CalendarFeed {
  id: string;
  name: string;
  url: string;
  status: 'active' | 'syncing' | 'error';
  lastSync: string;
}

export interface SystemSettings {
  categoryColors: Record<string, string>;
  currentThemeId?: 'modern' | 'editorial';
}

export interface FilterState {
  instructorIds: string[];
  marketCenterIds: string[];
  format: 'all' | 'virtual' | 'in-person';
}
