
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: "AIzaSyCEPT8aYbY8S2UGGnLSJ81aVLN8UQZt10c",
  authDomain: "economic-model-calculator.firebaseapp.com",
  projectId: "economic-model-calculator",
  storageBucket: "kw-calendar",
  messagingSenderId: "44374851091",
  appId: "1:44374851091:web:afdb7c00f6518a44c909e6",
  measurementId: "G-JVS8JHS5CT"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
