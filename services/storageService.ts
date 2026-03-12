
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { storage } from "./firebase";

/**
 * Uploads a file to Firebase Storage and returns the download URL.
 * @param file The file to upload
 * @param path The path in the storage bucket (e.g., 'profile_pictures/user123.jpg')
 */
export const uploadFile = async (file: File, path: string): Promise<string> => {
  const storageRef = ref(storage, path);
  const snapshot = await uploadBytes(storageRef, file);
  const downloadURL = await getDownloadURL(snapshot.ref);
  return downloadURL;
};

/**
 * Uploads a profile picture for a user.
 */
export const uploadProfilePicture = async (userId: string, file: File): Promise<string> => {
  const extension = file.name.split('.').pop();
  const path = `profiles/${userId}/avatar_${Date.now()}.${extension}`;
  return uploadFile(file, path);
};

/**
 * Uploads a thumbnail for an on-demand session or event.
 */
export const uploadThumbnail = async (id: string, file: File, type: 'session' | 'event'): Promise<string> => {
  const extension = file.name.split('.').pop();
  const path = `thumbnails/${type}s/${id}/thumb_${Date.now()}.${extension}`;
  return uploadFile(file, path);
};
