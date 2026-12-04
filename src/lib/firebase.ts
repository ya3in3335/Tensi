import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeFirestore } from 'firebase/firestore';

/**
 * Same Firebase project as the MED-K Android apps (medk-app-261126-7730).
 * These values are public identifiers, not secrets: access is enforced by the Firestore security rules.
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyC-fOqkcM83mFHHllnZvHEgq9tYFqUf8Hc',
  authDomain: 'medk-app-261126-7730.firebaseapp.com',
  projectId: 'medk-app-261126-7730',
  storageBucket: 'medk-app-261126-7730.firebasestorage.app',
  messagingSenderId: '141304364420',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
auth.languageCode = 'ar';
export const db = initializeFirestore(app, { ignoreUndefinedProperties: true });

/** Android download (redirect served by the Appnova site → latest GitHub release). */
export const ANDROID_APK_URL = 'https://github.com/ya3in3335/M/releases/latest/download/MED-K.apk';
