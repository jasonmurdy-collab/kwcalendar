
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
  'mca@kw.com'
];

export const isSuperAdmin = (user: User | null): boolean => {
  if (!user) return false;
  if (user.role === UserRole.SUPER_ADMIN) return true;
  
  const email = user.email.toLowerCase();
  // Provide a default super admin for testing
  if (email === 'jasonmurdy@gmail.com' || email === 'jason.murdy@kw.com') return true;
  
  return false;
};

export const isMCAdmin = (user: User | null): boolean => {
  if (!user) return false;
  if (isSuperAdmin(user)) return true;
  if (user.role === UserRole.MC_ADMIN) return true;
  
  const email = user.email.toLowerCase();
  
  // Rule: Specific whitelist
  if (ADMIN_WHITELIST.includes(email)) return true;
  
  // Rule: Domain and keyword check
  if (email.endsWith('@kw.com') && email.includes('admin')) return true;

  return false;
};

export const isAdmin = (user: User | null): boolean => isSuperAdmin(user) || isMCAdmin(user);

export const canManageEvents = (user: User | null): boolean => isAdmin(user);
export const canManageOnDemand = (user: User | null): boolean => isAdmin(user);
export const canViewAdminDashboard = (user: User | null): boolean => isAdmin(user);
export const canManageGlobalSettings = (user: User | null): boolean => isSuperAdmin(user);
export const canManageMarketCenters = (user: User | null): boolean => isSuperAdmin(user);
export const canManageFeeds = (user: User | null): boolean => isSuperAdmin(user);

export const getSecurityRulesDocumentation = () => {
  return `
    // ==========================================
    // FIRESTORE SECURITY RULES
    // ==========================================
    service cloud.firestore {
      match /databases/{database}/documents {
        function isAuthenticated() { return request.auth != null; }
        function isSuperAdmin() {
          return isAuthenticated() && 
                 request.auth.token.email in ['jasonmurdy@gmail.com', 'jason.murdy@kw.com'];
        }
        function isMCAdmin() {
          return isSuperAdmin() || (isAuthenticated() && 
                 (request.auth.token.email.matches('.*admin.*@kw\\\\.com') || 
                  request.auth.token.email in ['leadership@kw.com', 'mca@kw.com', 'techchair@kw.com']));
        }

        match /events/{eventId} {
          allow read: if true; 
          allow write: if isMCAdmin();
        }
        match /on_demand/{sessionId} {
          allow read: if true;
          allow write: if isMCAdmin();
        }
        match /feeds/{feedId} {
          allow read: if true;
          allow write: if isSuperAdmin();
        }
        match /market_centers/{mcId} {
          allow read: if true;
          allow write: if isSuperAdmin();
        }
        match /settings/{document=**} {
          allow read: if true;
          allow write: if isSuperAdmin();
        }
        match /users/{userId} {
          allow read, write: if isAuthenticated() && (request.auth.uid == userId || isSuperAdmin());
        }
      }
    }

    // ==========================================
    // STORAGE BUCKET RULES
    // ==========================================
    service firebase.storage {
      match /b/{bucket}/o {
        function isAuthenticated() { return request.auth != null; }
        function isAdmin() {
          return isAuthenticated() && (
            request.auth.token.email.matches('.*admin.*@kw\\\\.com') ||
            request.auth.token.email in ['jasonmurdy@gmail.com', 'jason.murdy@kw.com', 'leadership@kw.com', 'mca@kw.com']
          );
        }

        // Profile Pictures: Publicly readable, owner can write
        match /profiles/{userId}/{fileName} {
          allow read: if true;
          allow write: if isAuthenticated() && request.auth.uid == userId;
        }

        // Thumbnails: Publicly readable, Admins can write
        match /thumbnails/{allPaths=**} {
          allow read: if true;
          allow write: if isAdmin();
        }
      }
    }
  `;
};
