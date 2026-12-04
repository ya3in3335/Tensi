import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { friendly } from '../lib/format';
import { Icon, Logo, useToast } from '../components/ui';

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const auth = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const next = params.get('next') || '/';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetMode, setResetMode] = useState(false);

  useEffect(() => { if (auth.state.kind === 'signedIn') nav(next.startsWith('/') ? next : '/', { replace: true }); }, [auth.state.kind]);
  useEffect(() => { if (auth.state.kind === 'failed') setError(auth.state.message); }, [auth.state]);

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(friendly(e)); } finally { setBusy(false); }
  }

  if (auth.state.kind === 'verify') return <VerifyPage />;
  const reg = mode === 'register';
  const valid = /\S+@\S+\.\S+/.test(email) && (resetMode || password.length >= 6) && (!reg || name.trim().length >= 2);

  return (
    <div className="auth-page">
      <div className="auth-card card">
        <div className="auth-logo"><Logo /></div>
        <h1>{resetMode ? 'استعادة كلمة المرور' : reg ? 'إنشاء حساب جديد' : 'تسجيل الدخول'}</h1>
        <p className="muted small">{resetMode ? 'سنرسل لك رابطاً لتعيين كلمة مرور جديدة.' : 'نفس حسابك في تطبيق MED-K على أندرويد.'}</p>
        <form onSubmit={(e) => {
          e.preventDefault(); if (!valid) return;
          if (resetMode) void run(async () => { await auth.resetPassword(email); toast('تم إرسال رابط الاستعادة إلى بريدك'); setResetMode(false); });
          else void run(() => (reg ? auth.register(name, email, password) : auth.signIn(email, password)));
        }}>
          {reg && <input className="input" autoComplete="name" placeholder="الاسم الكامل" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />}
          <input className="input" type="email" dir="ltr" autoComplete="email" placeholder="البريد الإلكتروني" value={email} onChange={(e) => setEmail(e.target.value)} />
          {!resetMode && (
            <div className="pw">
              <input className="input" type={show ? 'text' : 'password'} dir="ltr" autoComplete={reg ? 'new-password' : 'current-password'}
                placeholder="كلمة المرور (6 أحرف على الأقل)" value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="link small" onClick={() => setShow((s) => !s)}>{show ? 'إخفاء' : 'إظهار'}</button>
            </div>
          )}
          {error && <p className="danger small">{error}</p>}
          <button className="btn btn-primary block" disabled={busy || !valid}>
            {busy ? 'لحظة…' : resetMode ? 'إرسال الرابط' : reg ? 'إنشاء الحساب' : 'دخول'}
          </button>
        </form>
        {!reg && !resetMode && <button className="link small" onClick={() => setResetMode(true)}>نسيت كلمة المرور؟</button>}
        {resetMode && <button className="link small" onClick={() => setResetMode(false)}>رجوع لتسجيل الدخول</button>}
        {!resetMode && (
          <>
            <div className="or"><span>أو</span></div>
            <button className="btn btn-google block" disabled={busy} onClick={() => run(auth.google)}><Icon name="google" size={20} />المتابعة باستخدام Google</button>
            <p className="small center">
              {reg ? <>لديك حساب؟ <Link className="link" to={`/login?next=${encodeURIComponent(next)}`}>سجّل الدخول</Link></>
                : <>ليس لديك حساب؟ <Link className="link" to={`/register?next=${encodeURIComponent(next)}`}>أنشئ حساباً</Link></>}
            </p>
          </>
        )}
        <p className="muted tiny center">بالمتابعة فإنك توافق على <Link to="/privacy" className="link">سياسة الخصوصية</Link>.</p>
      </div>
    </div>
  );
}

export function VerifyPage() {
  const auth = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const email = auth.state.kind === 'verify' ? auth.state.email : auth.user?.email ?? '';
  // Comes back to the tab after opening the link in the mail app: check automatically.
  useEffect(() => {
    const f = () => { if (!document.hidden) auth.checkVerified().catch(() => undefined); };
    document.addEventListener('visibilitychange', f);
    const t = setInterval(f, 8000);
    return () => { document.removeEventListener('visibilitychange', f); clearInterval(t); };
  }, []);
  return (
    <div className="auth-page">
      <div className="auth-card card center">
        <span className="empty-icon"><Icon name="shield" size={34} /></span>
        <h1>أكّد بريدك الإلكتروني</h1>
        <p className="muted">أرسلنا رابط التأكيد إلى <b dir="ltr">{email}</b>. افتح الرابط (تحقق من البريد غير المرغوب فيه) ثم ارجع هنا.</p>
        <button className="btn btn-primary block" disabled={busy} onClick={async () => {
          setBusy(true);
          try { if (!(await auth.checkVerified())) toast('لم يتم التأكيد بعد. افتح الرابط في بريدك ثم أعد المحاولة.'); }
          catch (e) { toast(friendly(e)); } finally { setBusy(false); }
        }}>فتحت الرابط — متابعة</button>
        <button className="btn btn-secondary block" disabled={busy} onClick={() => auth.resendVerification().then(() => toast('تم إرسال رابط جديد'), (e) => toast(friendly(e)))}>إعادة إرسال الرابط</button>
        <button className="link small" onClick={() => auth.signOut()}>تسجيل الخروج</button>
      </div>
    </div>
  );
}
