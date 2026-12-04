import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { onSnapshot } from 'firebase/firestore';
import { conversation, conversationsQuery, displayName, listenMessages, mediaUrl, prepareChatFile, publicProfiles, sendMessage } from '../lib/data';
import { useAuth } from '../lib/auth';
import { formatDate, formatShort, formatTime, friendly } from '../lib/format';
import { toConversation, type Conversation, type Message, type PublicProfile } from '../lib/models';
import { markConversationRead, setActiveConversation, useNotifications } from '../lib/notifications';
import { Empty, ErrorBox, Icon, Spinner, TopBar, useAsync, useToast } from '../components/ui';

const ROLE_LABEL: Record<string, string> = { owner: 'إدارة MED-K', staff: 'البائع', customer: 'العميل' };

export function ChatsPage() {
  const { profile } = useAuth();
  const me = profile!;
  const { list: notes } = useNotifications();
  const [convs, setConvs] = useState<Conversation[] | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [people, setPeople] = useState<Map<string, PublicProfile>>(new Map());
  useEffect(() => onSnapshot(conversationsQuery(me.id, me.role), (s) => setConvs(s.docs.map(toConversation)), setErr), [me.id, me.role]);
  useEffect(() => {
    if (!convs) return;
    const ids = convs.map((c) => (me.role === 'customer' ? c.staffId : c.customerId)).filter(Boolean) as string[];
    publicProfiles(ids).then(setPeople, () => undefined);
  }, [convs]);
  const unread = new Set(notes.filter((n) => !n.read && n.conversationId).map((n) => n.conversationId));
  return (
    <div className="page">
      <TopBar title="المحادثات" back={false} />
      {err ? <ErrorBox error={err} /> : !convs ? <Spinner /> : !convs.length ? (
        <Empty icon="chat" title="لا توجد محادثات بعد" text="عند إتمام طلب أو التواصل مع بائع تظهر المحادثة هنا." action={<Link to="/" className="btn btn-primary">تصفح الخدمات</Link>} />
      ) : (
        <div className="list">
          {convs.map((c) => {
            const other = me.role === 'customer' ? c.staffId : c.customerId;
            const name = other ? displayName(people.get(other)) : me.role === 'customer' ? 'فريق MED-K' : 'العميل';
            return (
              <Link key={c.id} to={`/chat/${c.id}`} className={`card conv-row ${unread.has(c.id) ? 'unread' : ''}`}>
                <span className="avatar">{name.slice(0, 1)}</span>
                <div className="grow min0">
                  <div className="order-top"><strong className="ellipsis">{c.subject ?? name}</strong><span className="muted tiny">{formatShort(c.lastMessageAt)}</span></div>
                  <div className="muted small">{name}</div>
                  <div className="muted small ellipsis">{c.lastSenderId === me.id ? 'أنت: ' : ''}{c.lastMessage ?? 'ابدأ المحادثة…'}</div>
                </div>
                {unread.has(c.id) && <span className="dot" />}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Attachment({ m, mine }: { m: Message; mine: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (m.attachment) mediaUrl(m.attachment.path).then(setUrl, () => setUrl('')); }, [m.attachment?.path]);
  if (!m.attachment) return null;
  if (m.attachment.type === 'pdf') return (
    <a className={`file-chip ${mine ? 'mine' : ''}`} href={url || undefined} download={m.attachment.name ?? 'file.pdf'} target="_blank" rel="noreferrer">
      <Icon name="pdf" size={20} /><span className="ellipsis">{m.attachment.name ?? 'ملف PDF'}</span>
    </a>
  );
  if (url === null) return <div className="msg-img shimmer" />;
  if (!url) return <div className="muted small">تعذر تحميل الصورة</div>;
  return (
    <>
      <img src={url} alt="صورة" className="msg-img" onClick={() => setOpen(true)} />
      {open && <div className="lightbox" onClick={() => setOpen(false)}><img src={url} alt="صورة" /><button className="icon-btn"><Icon name="close" /></button></div>}
    </>
  );
}

export function ChatPage() {
  const { id = '' } = useParams();
  const { profile } = useAuth();
  const me = profile!;
  const toast = useToast();
  const head = useAsync(async () => {
    const c = await conversation(id);
    const other = me.role === 'customer' ? c.staffId : c.customerId;
    const ids = [c.customerId, c.staffId].filter(Boolean) as string[];
    return { c, other, people: await publicProfiles(ids) };
  }, [id]);
  const [msgs, setMsgs] = useState<Message[] | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const { list: notes } = useNotifications();

  useEffect(() => { setActiveConversation(id); return () => setActiveConversation(null); }, [id]);
  useEffect(() => { setMsgs(null); return listenMessages(id, setMsgs, setErr); }, [id]);
  useEffect(() => { markConversationRead(id); }, [id, notes.length, msgs?.length]);
  useLayoutEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [msgs?.length]);

  async function send(file?: File) {
    const body = text.trim();
    if (!body && !file) return;
    setSending(true);
    try {
      const prepared = file ? await prepareChatFile(file) : null;
      await sendMessage(id, body || null, prepared);
      setText('');
    } catch (e) { toast(friendly(e)); } finally { setSending(false); if (fileRef.current) fileRef.current.value = ''; }
  }

  const c = head.data?.c;
  const otherName = head.data?.other ? displayName(head.data.people.get(head.data.other)) : me.role === 'customer' ? 'فريق MED-K' : 'العميل';
  let lastDay = '';
  return (
    <div className="chat-page">
      <TopBar title={c?.subject ?? 'المحادثة'} actions={c?.orderId ? <Link to={`/order/${c.orderId}`} className="btn btn-ghost btn-sm"><Icon name="receipt" size={17} />الطلب</Link> : undefined} />
      <div className="chat-sub muted small">{otherName}{!c?.staffId && me.role === 'customer' ? ' — سيتم إسناد بائع قريباً' : ''}</div>
      <div className="messages">
        {err ? <ErrorBox error={err} /> : !msgs ? <Spinner /> : !msgs.length ? <Empty icon="chat" title="ابدأ المحادثة" text="اكتب رسالتك وسيرد عليك البائع في أقرب وقت." /> :
          msgs.map((m) => {
            const mine = m.senderId === me.id;
            const day = formatDate(m.createdAt);
            const sep = day !== lastDay; lastDay = day;
            const sender = head.data?.people.get(m.senderId);
            return (
              <div key={m.id}>
                {sep && <div className="day-sep"><span>{day}</span></div>}
                <div className={`msg ${mine ? 'mine' : ''}`}>
                  {!mine && sender && <div className="msg-from">{displayName(sender)} · {ROLE_LABEL[sender.role] ?? ''}</div>}
                  <Attachment m={m} mine={mine} />
                  {m.body && <div className="msg-body">{m.body}</div>}
                  <div className="msg-time">{formatTime(m.createdAt)}{mine && <Icon name="check" size={13} className={m.pending ? 'muted' : ''} />}</div>
                </div>
              </div>
            );
          })}
        <div ref={endRef} />
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <button type="button" className="icon-btn" onClick={() => fileRef.current?.click()} disabled={sending} aria-label="إرفاق صورة أو PDF"><Icon name="clip" /></button>
        <textarea rows={1} value={text} maxLength={4000} placeholder="اكتب رسالة…" onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); void send(); } }} />
        <button type="submit" className="send-btn" disabled={sending || !text.trim()} aria-label="إرسال"><Icon name="send" size={20} /></button>
        <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void send(f); }} />
      </form>
    </div>
  );
}
