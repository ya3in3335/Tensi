/** Formatting and friendly Arabic errors (same wording as the Android app, core/Util.kt). */

export const usd = (v: number) => '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const dzd = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 0 }) + ' د.ج';

const pad = (n: number) => String(n).padStart(2, '0');
function parse(iso?: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  return isNaN(d.getTime()) ? null : d;
}
export function formatDate(iso?: string | null) {
  const d = parse(iso); return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : '';
}
export function formatTime(iso?: string | null) {
  const d = parse(iso); return d ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : '';
}
export const formatDateTime = (iso?: string | null) => (parse(iso) ? `${formatDate(iso)} - ${formatTime(iso)}` : '');
export function formatShort(iso?: string | null) {
  const d = parse(iso); if (!d) return '';
  return d.toDateString() === new Date().toDateString() ? formatTime(iso) : formatDate(iso);
}

export function friendly(e: unknown): string {
  const err = e as { code?: string; message?: string };
  const m = `${err?.code ?? ''} ${err?.message ?? String(e ?? '')}`.toLowerCase();
  if (m.includes('network') || m.includes('unavailable') || m.includes('failed to fetch') || m.includes('offline'))
    return 'تعذر الاتصال بالخادم. تحقق من اتصالك بالإنترنت.';
  if (m.includes('invalid-credential') || m.includes('wrong-password') || m.includes('invalid-login')) return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  if (m.includes('user-not-found')) return 'لا يوجد حساب بهذا البريد الإلكتروني.';
  if (m.includes('email-already-in-use')) return 'هذا البريد الإلكتروني مستخدم بالفعل.';
  if (m.includes('invalid-email')) return 'صيغة البريد الإلكتروني غير صحيحة.';
  if (m.includes('weak-password')) return 'كلمة المرور ضعيفة (6 أحرف على الأقل).';
  if (m.includes('too-many-requests')) return 'محاولات كثيرة، حاول لاحقاً.';
  if (m.includes('user-disabled') || m.includes('account_disabled')) return 'هذا الحساب موقوف. تواصل مع الإدارة.';
  if (m.includes('requires-recent-login')) return 'لأسباب أمنية، سجّل الدخول من جديد ثم أعد المحاولة.';
  if (m.includes('popup-closed') || m.includes('cancelled-popup') || m.includes('user-cancelled')) return 'تم إلغاء تسجيل الدخول.';
  if (m.includes('popup-blocked')) return 'المتصفح منع النافذة المنبثقة. اسمح بها ثم أعد المحاولة.';
  if (m.includes('unauthorized-domain')) return 'تسجيل الدخول بـ Google غير مفعّل بعد لهذا الموقع. استعمل البريد وكلمة المرور.';
  if (m.includes('email_not_verified')) return 'أكّد بريدك الإلكتروني أولاً لإتمام الطلب. أرسلنا لك رابط التأكيد — افتحه ثم أعد المحاولة.';
  if (m.includes('input_required')) return 'أكمل المعلومة المطلوبة للمنتج (مثلاً ID اللاعب) ثم أعد المحاولة.';
  if (m.includes('insufficient stock')) return 'الكمية المطلوبة غير متوفرة حالياً.';
  if (m.includes('no available products')) return 'المنتجات في السلة لم تعد متوفرة.';
  if (m.includes('resource-exhausted')) return 'طلبات كثيرة خلال وقت قصير، انتظر دقيقة ثم أعد المحاولة.';
  if (m.includes('failed-precondition') && m.includes('index')) return 'قاعدة البيانات قيد التجهيز (الفهارس). أعد المحاولة بعد دقائق.';
  if (m.includes('permission-denied') || m.includes('insufficient permissions')) return 'ليست لديك صلاحية لتنفيذ هذا الإجراء.';
  if (m.includes('unauthenticated') || m.includes('not signed in')) return 'انتهت الجلسة، يرجى تسجيل الدخول مجدداً.';
  const raw = err?.message ?? '';
  return /[؀-ۿ]/.test(raw) ? raw.slice(0, 160) : 'حدث خطأ غير متوقع.';
}
