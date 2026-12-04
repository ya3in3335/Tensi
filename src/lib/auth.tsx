import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  EmailAuthProvider, GoogleAuthProvider, createUserWithEmailAndPassword, onAuthStateChanged, reauthenticateWithCredential,
  sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signInWithRedirect, signOut as fbSignOut,
  updatePassword, updateProfile, type User,
} from 'firebase/auth';
import { doc, getDoc, getDocFromServer, serverTimestamp, setDoc, updateDoc, writeBatch, type DocumentSnapshot } from 'firebase/firestore';
import { auth, db } from './firebase';
import { toProfile, type Profile } from './models';
import { friendly } from './format';
import { clearCart } from './cart';
import { unregisterPush } from './push';

/**
 * Firebase Authentication (e-mail/password + Google) bridged to users/{uid}, exactly like the Android app
 * (data/AuthRepository.kt). The security rules decide what a profile may be: customer, invited seller, or owner.
 */
export type AuthState =
  | { kind: 'loading' }
  | { kind: 'signedOut' }
  | { kind: 'verify'; email: string }
  | { kind: 'signedIn'; profile: Profile }
  | { kind: 'failed'; message: string };

const DEFAULT_PERMS = { manageProducts: false, updateOrders: true, manageP2p: false, viewStats: false };
const OWNER_PERMS = { manageProducts: true, updateOrders: true, manageP2p: true, viewStats: true };

const isPasswordUser = (u: User) => u.providerData.some((p) => p.providerId === 'password');

async function acceptInvite(user: User, existing: DocumentSnapshot | null): Promise<boolean> {
  if (!user.emailVerified || !user.email) return false;
  const email = user.email.toLowerCase();
  try {
    const inv = await getDocFromServer(doc(db, 'invites', email));
    if (!inv.exists() || inv.get('acceptedBy') != null) return false;
    const perms = inv.get('perms'); const sections: string[] = inv.get('sections') ?? [];
    if (!perms) return false;
    const ref = doc(db, 'users', user.uid);
    const b = writeBatch(db);
    if (!existing) b.set(ref, {
      email: user.email, fullName: (inv.get('name') ?? user.displayName ?? null)?.slice(0, 80) ?? null, avatarUrl: user.photoURL ?? null,
      role: 'staff', active: true, perms, sections, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    else b.update(ref, { role: 'staff', perms, sections, updatedAt: serverTimestamp() });
    b.update(inv.ref, { acceptedBy: user.uid, acceptedAt: serverTimestamp() });
    for (const sid of sections) {
      const sec = await getDoc(doc(db, 'sections', sid));
      if (sec.exists() && sec.get('assignedStaffId') == null) b.update(sec.ref, { assignedStaffId: user.uid });
    }
    await b.commit();
    return true;
  } catch {
    return false;
  }
}

const probeKey = (uid: string) => `medk_owner_probe_${uid}`;

async function bootstrap(user: User, fullName: string | null): Promise<Profile> {
  const ref = doc(db, 'users', user.uid);
  let snap = await getDocFromServer(ref);
  const verified = user.emailVerified;
  if (!snap.exists()) {
    const base = (role: string, perms: object) => ({
      email: user.email, fullName: (fullName ?? user.displayName ?? null)?.slice(0, 80) ?? null, avatarUrl: user.photoURL ?? null,
      role, active: true, perms, sections: [], createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    let ok = false;
    if (verified) ok = await setDoc(ref, base('owner', OWNER_PERMS)).then(() => true, () => false);
    if (!ok) ok = await acceptInvite(user, null);
    if (!ok) await setDoc(ref, base('customer', DEFAULT_PERMS));
    if (verified) localStorage.setItem(probeKey(user.uid), '1');
    snap = await getDocFromServer(ref);
  } else if (snap.get('role') === 'customer' && verified && (await acceptInvite(user, snap))) {
    snap = await getDocFromServer(ref);
  } else if (snap.get('role') === 'customer' && verified && !localStorage.getItem(probeKey(user.uid))) {
    await updateDoc(ref, { role: 'owner', perms: OWNER_PERMS, updatedAt: serverTimestamp() }).catch(() => undefined);
    localStorage.setItem(probeKey(user.uid), '1');
    snap = await getDocFromServer(ref);
  }
  const p = toProfile(snap);
  if (!p.active) throw new Error('account_disabled');
  await setDoc(doc(db, 'publicProfiles', p.id), { displayName: p.fullName ?? null, avatarUrl: p.avatarUrl ?? null, role: p.role }).catch(() => undefined);
  return p;
}

interface AuthApi {
  state: AuthState;
  user: User | null;
  profile: Profile | null;
  uid: string | null;
  signIn(email: string, password: string): Promise<void>;
  register(name: string, email: string, password: string): Promise<void>;
  google(): Promise<void>;
  resetPassword(email: string): Promise<void>;
  checkVerified(): Promise<boolean>;
  resendVerification(): Promise<void>;
  ensureEmailVerified(): Promise<void>;
  updateName(name: string): Promise<void>;
  changePassword(current: string, next: string): Promise<void>;
  signOut(): Promise<void>;
  retry(): void;
}

const Ctx = createContext<AuthApi | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ kind: 'loading' });
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const pendingName = useRef<string | null>(null);
  const busy = useRef(false);

  async function finish(u: User) {
    if (busy.current) return;
    busy.current = true;
    try {
      if (!u.emailVerified && isPasswordUser(u)) {
        await u.reload().catch(() => undefined);
        if (!auth.currentUser?.emailVerified) { setState({ kind: 'verify', email: u.email ?? '' }); return; }
        await u.getIdToken(true);
      }
      setState({ kind: 'signedIn', profile: await bootstrap(u, pendingName.current) });
      pendingName.current = null;
    } catch (e) {
      if ((e as Error)?.message === 'account_disabled') { await fbSignOut(auth); setState({ kind: 'failed', message: friendly(e) }); }
      else setState({ kind: 'failed', message: friendly(e) });
    } finally {
      busy.current = false;
    }
  }

  useEffect(() => onAuthStateChanged(auth, (u) => {
    setUser(u);
    if (!u) { setState({ kind: 'signedOut' }); return; }
    void finish(u);
  }), []);

  const api = useMemo<AuthApi>(() => ({
    state, user,
    profile: state.kind === 'signedIn' ? state.profile : null,
    uid: state.kind === 'signedIn' ? state.profile.id : null,
    async signIn(email, password) { await signInWithEmailAndPassword(auth, email.trim(), password); },
    async register(name, email, password) {
      pendingName.current = name.trim();
      const r = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(r.user, { displayName: name.trim() }).catch(() => undefined);
      await sendEmailVerification(r.user).catch(() => undefined);
      setState({ kind: 'verify', email: r.user.email ?? email });
    },
    async google() {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      // Installed on the iPhone home screen a popup opens a separate Safari window: use a full-page redirect there.
      const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
      if (standalone) { await signInWithRedirect(auth, provider); return; }
      try { await signInWithPopup(auth, provider); }
      catch (e) {
        const code = (e as { code?: string }).code ?? '';
        if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') await signInWithRedirect(auth, provider);
        else throw e;
      }
    },
    async resetPassword(email) { await sendPasswordResetEmail(auth, email.trim()); },
    async checkVerified() {
      const u = auth.currentUser; if (!u) return false;
      await u.reload();
      if (!auth.currentUser?.emailVerified) return false;
      await auth.currentUser.getIdToken(true);
      await finish(auth.currentUser);
      return true;
    },
    async resendVerification() {
      const u = auth.currentUser; if (!u) throw new Error('not signed in');
      await sendEmailVerification(u);
    },
    async ensureEmailVerified() {
      const u = auth.currentUser; if (!u) throw new Error('not signed in');
      if (u.emailVerified) return;
      await u.reload();
      if (auth.currentUser?.emailVerified) { await auth.currentUser.getIdToken(true); return; }
      await sendEmailVerification(u).catch(() => undefined);
      throw new Error('email_not_verified');
    },
    async updateName(name) {
      const u = auth.currentUser; if (!u || state.kind !== 'signedIn') return;
      await updateProfile(u, { displayName: name }).catch(() => undefined);
      await updateDoc(doc(db, 'users', u.uid), { fullName: name, updatedAt: serverTimestamp() });
      const p = { ...state.profile, fullName: name };
      await setDoc(doc(db, 'publicProfiles', u.uid), { displayName: name, avatarUrl: p.avatarUrl ?? null, role: p.role }).catch(() => undefined);
      setState({ kind: 'signedIn', profile: p });
    },
    async changePassword(current, next) {
      const u = auth.currentUser; if (!u?.email) throw new Error('not signed in');
      await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, current));
      await updatePassword(u, next);
    },
    async signOut() {
      await unregisterPush();
      clearCart();
      await fbSignOut(auth);
    },
    retry() { if (auth.currentUser) void finish(auth.currentUser); },
  }), [state, user]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('AuthProvider missing');
  return v;
}

export const isPasswordAccount = (u: User | null) => !!u && isPasswordUser(u);
