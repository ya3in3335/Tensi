/**
 * MED-K website worker.
 * Static files (dist/) are served by Cloudflare assets. Only /__/auth/* and /__/firebase/* reach this code:
 * they are Firebase's sign-in pages, proxied from the project's firebaseapp.com so Google sign-in runs on the
 * site's own domain (browsers that isolate third-party storage — Safari / iPhone, Chrome — otherwise lose the result).
 */
const FIREBASE_HOST = 'medk-app-261126-7730.firebaseapp.com';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/__/auth/') || url.pathname.startsWith('/__/firebase/')) {
      const target = new URL(url.pathname + url.search, `https://${FIREBASE_HOST}`);
      const init = { method: request.method, headers: new Headers(request.headers), redirect: 'manual' };
      init.headers.delete('host');
      if (!['GET', 'HEAD'].includes(request.method)) init.body = request.body;
      return fetch(target, init);
    }
    return env.ASSETS.fetch(request);
  },
};
