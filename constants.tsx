
import { Instructor, TrainingEvent, OnDemandSession } from './types';

export const INSTRUCTORS: Instructor[] = [
  {
    id: '1',
    name: 'Sarah Jenkins',
    role: 'Luxury Specialist',
    avatar: 'https://picsum.photos/seed/sarah/100/100'
  },
  {
    id: '2',
    name: 'David Chen',
    role: 'Tech & Command',
    avatar: 'https://picsum.photos/seed/david/100/100'
  },
  {
    id: '3',
    name: 'Maria Rodriguez',
    role: 'KW National Coach',
    avatar: 'https://picsum.photos/seed/maria/100/100'
  }
];

export const INITIAL_EVENTS: TrainingEvent[] = [];
export const ON_DEMAND_LIBRARY: OnDemandSession[] = [];
