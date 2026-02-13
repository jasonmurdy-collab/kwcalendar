
import { User, UserRole } from '../types';

/**
 * ADMIN PERMISSION RULES:
 * 1. Must be authenticated via Firebase.
 * 2. Email must belong to the @kw.com domain (Simulation).
 * 3. Email must be present in the designated 'Market Center Admins' whitelist OR have 'admin' in the prefix.
 */

const ADMIN_WHITELIST = [
  'leadership@kw.com',
  'techchair@kw.com',
  'mca@kw.com',
  'jason.murdy@kw.com' // Explicitly added as per request
];

export const isAdmin = (user: User | null): boolean => {
  if (!user) return false;
  if (user.role === UserRole.ADMIN) return true;
  
  const email = user.email.toLowerCase();
  
  // Rule: Specific whitelist
  if (ADMIN_WHITELIST.includes(email)) return true;
  
  // Rule: Domain and keyword check
  if (email.endsWith('@kw.com') && email.includes('admin')) return true;

  return false;
};

export const canManageEvents = (user: User | null): boolean => isAdmin(user);
export const canManageOnDemand = (user: User | null): boolean => isAdmin(user);
export const canViewAdminDashboard = (user: User | null): boolean => isAdmin(user);

export const getSecurityRulesDocumentation = () => {
  return `
    // Firebase Firestore Security Rules
    service cloud.firestore {
      match /databases/{database}/documents {
        // Helper: Check if user is authenticated
        function isAuthenticated() {
          return request.auth != null;
        }

        // Helper: Check if user has admin email pattern
        function isKWAdmin() {
          return isAuthenticated() && 
                 (request.auth.token.email.matches('.*admin.*@kw\\\\.com') || 
                  request.auth.token.email in ['leadership@kw.com', 'mca@kw.com', 'techchair@kw.com', 'jason.murdy@kw.com']);
        }

        match /events/{eventId} {
          allow read: if true; 
          allow write: if isKWAdmin();
        }

        match /on_demand/{sessionId} {
          allow read: if true;
          allow write: if isKWAdmin();
        }
        
        match /feeds/{feedId} {
          allow read: if true;
          allow write: if isKWAdmin();
        }
        
        match /users/{userId} {
          allow read, write: if isAuthenticated() && request.auth.uid == userId;
        }
      }
    }
  `;
};
