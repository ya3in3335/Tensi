import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeFirestore } from 'firebase/firestore';

/**
 * Same Firebase project as the MED-K Android apps (medk-app-261126-7730).
 * These are public identifiers (they also ship inside the APK), not secrets: every read and write is
 * enforced by the Firestore security rules. A separate browser key restricted to the site's domains
 * can be supplied at build time with VITE_FIREBASE_API_KEY (Cloudflare build variable).
 */
const env = import.meta.env;
/** Domains whose worker proxies /__/auth/* (worker/index.js) and that are registered in the Google OAuth client:
 *  Google sign-in then stays on the site's own domain. Anywhere else (previews, localhost) uses firebaseapp.com. */
const OWN_AUTH_HOSTS = ['tensi9ya.site', 'www.tensi9ya.site', 'tensi.yacincianai.workers.dev'];
const host = typeof location !== 'undefined' ? location.hostname : '';
export const firebaseConfig = {
  apiKey: (env.VITE_FIREBASE_API_KEY as string | undefined) || 'AIzaSyC-fOqkcM83mFHHllnZvHEgq9tYFqUf8Hc',
  authDomain: OWN_AUTH_HOSTS.includes(host) ? host : 'medk-app-261126-7730.firebaseapp.com',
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
