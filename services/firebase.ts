
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyCEPT8aYbY8S2UGGnLSJ81aVLN8UQZt10c",
  authDomain: "economic-model-calculator.firebaseapp.com",
  projectId: "economic-model-calculator",
  storageBucket: "economic-model-calculator.firebasestorage.app",
  messagingSenderId: "44374851091",
  appId: "1:44374851091:web:afdb7c00f6518a44c909e6",
  measurementId: "G-JVS8JHS5CT"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
