import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from './firebase';

/**
 * Tells the MED-K push server (Cloudflare Worker, firebase/push-worker in ya3in3335/M) about an event so the other
 * party gets an instant notification on their phone. The server verifies the ID token and re-reads the document,
 * so the website cannot spoof anything. The URL is read from config/push. Never throws.
 */
let serverUrl: string | null | undefined;

export function notifyServer(type: string, payload: Record<string, string>) {
  void (async () => {
    try {
      if (serverUrl === undefined) serverUrl = ((await getDoc(doc(db, 'config/push'))).get('url') as string | undefined)?.replace(/\/+$/, '') ?? null;
      const token = await auth.currentUser?.getIdToken();
      if (!serverUrl || !token) return;
      await fetch(`${serverUrl}/notify`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ type, ...payload }),
      });
    } catch { /* best effort */ }
  })();
}

/** The website does not register device tokens (no web push yet), so there is nothing to remove on sign-out. */
export async function unregisterPush() { serverUrl = undefined; }
