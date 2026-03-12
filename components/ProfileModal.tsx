
import React, { useState, useRef } from 'react';
import { User } from '../types';
import { uploadProfilePicture } from '../services/storageService';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../services/firebase';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User;
}

const ProfileModal: React.FC<ProfileModalProps> = ({ isOpen, onClose, user }) => {
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Basic validation
    if (!file.type.startsWith('image/')) {
      setError('Please select an image file.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('File size must be less than 5MB.');
      return;
    }

    setIsUploading(true);
    setError(null);

    try {
      const downloadURL = await uploadProfilePicture(user.id, file);
      
      // Update user document in Firestore
      const userRef = doc(db, 'users', user.id);
      await updateDoc(userRef, {
        avatar: downloadURL
      });

      onClose();
    } catch (err) {
      console.error('Upload error:', err);
      setError('Failed to upload image. Please try again.');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
      <div className="absolute inset-0 bg-kw-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md bg-white rounded-[2rem] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="p-6 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-xl font-black text-kw-black tracking-tight">Your Profile</h2>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full transition-all">
            <span className="material-icons text-slate-400">close</span>
          </button>
        </div>

        <div className="p-8 flex flex-col items-center">
          <div className="relative group mb-6">
            <div className="w-32 h-32 rounded-full border-4 border-slate-50 overflow-hidden shadow-xl">
              <img 
                src={user.avatar || `https://ui-avatars.com/api/?name=${user.name}&background=e21d24&color=fff`} 
                className="w-full h-full object-cover" 
                alt="Profile" 
              />
            </div>
            <button 
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="absolute inset-0 bg-black/40 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded-full text-white"
            >
              <span className="material-icons">{isUploading ? 'sync' : 'camera_alt'}</span>
              <span className="text-[10px] font-black uppercase tracking-widest mt-1">
                {isUploading ? 'Uploading...' : 'Change'}
              </span>
            </button>
          </div>

          <div className="text-center space-y-1 mb-8">
            <h3 className="text-xl font-bold text-kw-black">{user.name}</h3>
            <p className="text-sm font-medium text-slate-500">{user.email}</p>
            <span className="inline-block px-3 py-1 bg-primary/10 text-primary text-[10px] font-black uppercase tracking-widest rounded-full">
              {user.role.replace('_', ' ')}
            </span>
          </div>

          <input 
            type="file" 
            ref={fileInputRef} 
            onChange={handleFileChange} 
            className="hidden" 
            accept="image/*"
          />

          {error && (
            <div className="w-full p-4 bg-red-50 border border-red-100 rounded-xl mb-6">
              <p className="text-xs font-bold text-red-600 text-center">{error}</p>
            </div>
          )}

          <button 
            onClick={onClose}
            className="w-full py-4 bg-kw-black text-white rounded-xl text-xs font-black uppercase tracking-widest shadow-xl hover:bg-black transition-all"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

export default ProfileModal;
