import { initializeApp } from "firebase/app";
import {
  getAuth,
  browserLocalPersistence,
  setPersistence,
} from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyApE4WDpCqQdWChTklk02sU8gFvOEDwegQ",
  authDomain: "apartment-management-sys-fc8fb.firebaseapp.com",
  projectId: "apartment-management-sys-fc8fb",
  storageBucket: "apartment-management-sys-fc8fb.appspot.com",
  messagingSenderId: "282432545095",
  appId: "1:282432545095:web:d17e831042cca1ba3bac62",
  measurementId: "G-WEVFXS6G20",
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence);

export const db = getFirestore(app);

export default firebaseConfig;