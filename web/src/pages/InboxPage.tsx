import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { subscribeWs } from '../ws';
import { IconSend, IconTrash } from '../icons';

type Thread = {
  phone: string;
  member_name: string;
  last_at: string;
  last_body: string;
  total_messages: number;
  assigned_to?: string | null;
  ticket_status?: 'OPEN' | 'CLAIMED' | 'RESOLVED';
  tag?: string;
  notes?: string;
  unread_count?: number;
};

type Msg = {
  id: number | string;
  direction: string;
  kind: string;
  body: string;
  status: string;
  error_message?: string | null;
  created_at: string;
};

type Template = { id: number; name: string; category: string; body: string };
type Attachment = { base64: string; mimetype: string; fileName: string; size: number; previewUrl?: string };

const TAGS = ['', 'Tanya', 'Order', 'Komplain', 'Follow-up', 'Lainnya'];
const MAX_FILE_BYTES = 15 * 1024 * 1024;

const DEFAULT_QUICK = [
  'Selamat pagi/siang, ada yang bisa kami bantu?',
  'Terima kasih, pesan Anda sudah kami terima dan sedang kami proses.',
  'Jika ada informasi lain yang dibutuhkan, silakan balas pesan ini.'
];

const fmtSize = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / (1024 * 1024)).toFixed(1)} MB`);

function getInitials(name: string) {
  const clean = String(name || '').trim();
  if (!clean) return '?';
  const parts = clean.split(/\s+/).filter(Boolean);
  return (parts.length >= 2 ? parts[0][0] + parts[1][0] : clean.slice(0, 2)).toUpperCase();
}

function fmtDateLabel(dateStr: string) {
  const day = String(dateStr || '').slice(0, 10);
  if (!day) return '';
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
  if (day === today) return 'Hari ini';
  if (day === yesterday) return 'Kemarin';
  const [y, m, d] = day.split('-');
  return d && m && y ? `${d}/${m}/${y}` : day;
}

function nowLocalSql() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export const InboxPage: React.FC<{ currentUsername?: string }> = ({ currentUsername }) => {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [search, setSearch] = useState('');
  const [ticketFilter, setTicketFilter] = useState<'ALL' | 'OPEN' | 'MINE' | 'RESOLVED'>('ALL');
  const [selected, setSelected] = useState<string | null>(null);
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const [showNotes, setShowNotes] = useState(true);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [notes, setNotes] = useState('');
  const [noteState, setNoteState] = useState<'idle' | 'saved'>('idle');
  const [reply, setReply] = useState('');
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newPhone, setNewPhone] = useState('');
  const [newName, setNewName] = useState('');
  const [contactSavedMsg, setContactSavedMsg] = useState<string | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);

  const selectedRef = useRef<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  selectedRef.current = selected;

  const scrollToBottom = (smooth = true) => {
    chatEndRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
  };

  const loadThreads = async (silent = false) => {
    const rows = await api<Thread[]>('/api/inbox/threads', { silent });
    setThreads(rows);
    if (!selectedRef.current && rows.length > 0) setSelected(rows[0].phone);
  };

  const loadMessages = async (phone: string, silent = false) => {
    const rows = await api<Msg[]>(`/api/inbox/threads/${encodeURIComponent(phone)}`, { silent });
    if (selectedRef.current !== phone) return;
    setMessages((prev) => {
      const pending = prev.filter((m) => m.status === 'PENDING');
      return pending.length > 0 ? [...rows, ...pending] : rows;
    });
    if (!silent) {
      api(`/api/inbox/threads/${encodeURIComponent(phone)}/read`, { method: 'POST', silent: true }).catch(() => {});
      setThreads((prev) => prev.map((t) => (t.phone === phone ? { ...t, unread_count: 0 } : t)));
    }
  };

  useEffect(() => {
    loadThreads(false).catch(() => {});
    api<Template[]>('/api/templates', { silent: true }).then(setTemplates).catch(() => {});
    const unsub = subscribeWs((ev) => {
      if (ev.event === 'NEW_MESSAGE' || ev.event === 'QUEUE_UPDATE') {
        loadThreads(true).catch(() => {});
        const activePhone = selectedRef.current;
        if (activePhone && ev.data?.phone === activePhone) {
          loadMessages(activePhone, true).catch(() => {});
        }
      }
    });
    const timer = setInterval(() => {
      if (document.hidden) return;
      loadThreads(true).catch(() => {});
    }, 30000);
    return () => {
      unsub();
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!selected) return;
    const t = threads.find((x) => x.phone === selected);
    setNotes(t?.notes || '');
    setNoteState('idle');
    setContactSavedMsg(null);
    setAttachError(null);
    setShowScrollBtn(false);
    loadMessages(selected, false).then(() => {
      requestAnimationFrame(() => scrollToBottom(false));
    }).catch(() => {});
  }, [selected]);

  useEffect(() => {
    return () => {
      if (attachment?.previewUrl) URL.revokeObjectURL(attachment.previewUrl);
    };
  }, [attachment?.previewUrl]);

  const attachFile = async (file: File) => {
    setAttachError(null);
    if (file.size > MAX_FILE_BYTES) {
      setAttachError('Ukuran file maksimal 15 MB.');
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const mimetype = file.type || 'application/octet-stream';
    const previewUrl = mimetype.startsWith('image/') ? URL.createObjectURL(file) : undefined;
    setAttachment({ base64: btoa(bin), mimetype, fileName: file.name, size: file.size, previewUrl });
  };

  const handleAttachInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) await attachFile(file);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await attachFile(file);
  };

  const sendMessage = async () => {
    const targetPhone = selectedRef.current;
    const text = reply.trim();
    const media = attachment;
    if (!targetPhone || (!text && !media)) return;

    const tempId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const displayBody = media ? `[Lampiran: ${media.fileName}]${text ? ' ' + text : ''}` : text;
    const thread = threads.find((t) => t.phone === targetPhone);

    setMessages((prev) => [
      ...prev,
      { id: tempId, direction: 'OUT', kind: 'MANUAL', body: displayBody, status: 'PENDING', created_at: nowLocalSql() }
    ]);
    setReply('');
    setAttachment(null);
    setAttachError(null);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    requestAnimationFrame(() => scrollToBottom(true));

    try {
      await api('/api/wa/send', {
        method: 'POST',
        silent: true,
        body: JSON.stringify({
          phone: targetPhone,
          message: text,
          memberName: thread?.member_name || newName || null,
          media: media ? { base64: media.base64, mimetype: media.mimetype, fileName: media.fileName } : null
        })
      });
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      await loadMessages(targetPhone, true);
      loadThreads(true).catch(() => {});
    } catch (err: any) {
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, status: 'FAILED', error_message: err.message } : m))
      );
    }
  };

  const handleReplySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBtn(distance > 160);
  };

  const handleTicketAction = async (action: 'claim' | 'resolve' | 'reopen') => {
    if (!selected) return;
    await api(`/api/inbox/threads/${encodeURIComponent(selected)}/${action}`, { method: 'POST', silent: true });
    loadThreads(true).catch(() => {});
  };

  const handleSaveMeta = async (nextTag?: string) => {
    if (!selected) return;
    const activeThread = threads.find((t) => t.phone === selected);
    const tagVal = nextTag !== undefined ? nextTag : (activeThread?.tag || '');
    await api(`/api/inbox/threads/${encodeURIComponent(selected)}/meta`, {
      method: 'PATCH',
      silent: true,
      body: JSON.stringify({ tag: tagVal, notes })
    });
    setNoteState('saved');
    setThreads((prev) => prev.map((t) => (t.phone === selected ? { ...t, tag: tagVal, notes } : t)));
  };

  const handleSaveContact = async () => {
    if (!selected) return;
    const name = activeThread?.member_name || selected;
    try {
      const res = await api<{ added: number; duplicate: number }>('/api/contacts', {
        method: 'POST',
        silent: true,
        body: JSON.stringify({ nama: name, phone: selected })
      });
      setContactSavedMsg(res.added > 0 ? 'Tersimpan ke kontak' : 'Sudah ada di kontak');
    } catch (err: any) {
      setContactSavedMsg(err.message);
    }
  };

  const handleCopyPhone = async () => {
    if (!selected) return;
    await navigator.clipboard?.writeText(selected).catch(() => {});
    setCopiedPhone(true);
    window.setTimeout(() => setCopiedPhone(false), 1800);
  };

  const startNewChat = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newPhone.replace(/\D/g, '');
    if (!cleaned) return;
    const norm = cleaned.startsWith('0') ? `62${cleaned.slice(1)}` : cleaned.startsWith('8') ? `62${cleaned}` : cleaned;
    setSelected(norm);
    setMobileShowChat(true);
    setNewChatOpen(false);
    setNewPhone('');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return threads.filter((t) => {
      const matchesSearch = !q || t.member_name.toLowerCase().includes(q) || t.phone.includes(q) || (t.tag || '').toLowerCase().includes(q);
      if (!matchesSearch) return false;
      if (ticketFilter === 'OPEN') return (t.ticket_status || 'OPEN') === 'OPEN';
      if (ticketFilter === 'MINE') return t.assigned_to === currentUsername && t.ticket_status !== 'RESOLVED';
      if (ticketFilter === 'RESOLVED') return t.ticket_status === 'RESOLVED';
      return true;
    });
  }, [threads, search, ticketFilter, currentUsername]);

  const activeThread = threads.find((t) => t.phone === selected);
  const quickList = templates.length > 0 ? templates : DEFAULT_QUICK.map((body, idx) => ({ id: idx + 1, name: body.slice(0, 26), category: 'UMUM', body }));

  return (
    <div
      className="panel grid grid-cols-1 md:grid-cols-12 h-[calc(100vh-8.5rem)] overflow-hidden"
      onDragOver={(e) => { e.preventDefault(); if (selected) setDragging(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={handleDrop}
    >
      <aside className={`${mobileShowChat ? 'hidden md:flex' : 'flex'} md:col-span-3 border-b md:border-b-0 md:border-r border-[var(--border-30)] flex-col min-h-0`}>
        <div className="p-3 border-b border-[var(--border-30)] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-30)]">
              Percakapan ({filtered.length})
            </span>
            <button type="button" onClick={() => setNewChatOpen((o) => !o)} className="btn-ghost text-[11px] py-1 px-2">
              {newChatOpen ? 'Tutup' : '+ Chat Baru'}
            </button>
          </div>
          {newChatOpen && (
            <form onSubmit={startNewChat} className="space-y-1.5 p-2.5 rounded-lg bg-[var(--surface-30)] border border-[var(--border-30)]">
              <input
                type="text"
                placeholder="No. HP (0812...)"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                className="input-ctrl text-xs font-mono-num"
                required
              />
              <input
                type="text"
                placeholder="Nama (opsional)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="input-ctrl text-xs"
              />
              <button type="submit" className="btn-primary w-full text-xs py-1">Buka Chat</button>
            </form>
          )}
          <input
            type="text"
            placeholder="Cari nama, nomor, atau tag..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-ctrl text-xs"
          />
          <div className="grid grid-cols-4 gap-1">
            {([
              { id: 'ALL', label: 'Semua' },
              { id: 'OPEN', label: 'Baru' },
              { id: 'MINE', label: 'Saya' },
              { id: 'RESOLVED', label: 'Selesai' }
            ] as const).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTicketFilter(f.id)}
                className={`py-1 rounded text-[11px] font-semibold cursor-pointer ${
                  ticketFilter === f.id ? 'bg-[var(--accent-soft)] text-[var(--accent-10)]' : 'text-[var(--muted-30)] hover:bg-[var(--surface-30)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {filtered.length === 0 && (
            <div className="p-6 text-center text-xs text-[var(--muted-30)]">Belum ada percakapan untuk filter ini.</div>
          )}
          {filtered.map((t) => {
            const isActive = selected === t.phone;
            const hasUnread = Number(t.unread_count || 0) > 0;
            return (
              <button
                key={t.phone}
                type="button"
                onClick={() => {
                  setSelected(t.phone);
                  setMobileShowChat(true);
                }}
                className={`w-full text-left px-3 py-2.5 border-b border-[var(--border-30)] transition-colors flex items-start gap-2.5 cursor-pointer ${
                  isActive ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--surface-30)]'
                }`}
              >
                <div className={`w-9 h-9 rounded-lg shrink-0 flex items-center justify-center text-xs font-semibold ${
                  isActive ? 'bg-[var(--accent-10)] text-white' : 'bg-[var(--surface-30)] text-[var(--text-30)] border border-[var(--border-30)]'
                }`}>
                  {getInitials(t.member_name)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-sm truncate ${hasUnread ? 'font-semibold' : 'font-medium'}`}>{t.member_name}</span>
                    <span className="text-[10px] font-mono-num text-[var(--muted-30)] shrink-0">{t.last_at.slice(11, 16)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <span className={`text-xs truncate ${hasUnread ? 'text-[var(--text-30)] font-medium' : 'text-[var(--muted-30)]'}`}>{t.last_body}</span>
                    {hasUnread && (
                      <span className="px-1.5 py-0.5 rounded bg-[var(--accent-10)] text-white text-[10px] font-mono-num font-bold shrink-0">
                        {t.unread_count}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono-num text-[var(--muted-30)] mt-1">
                    <span className="truncate">{t.tag ? `${t.tag} · ` : ''}{t.assigned_to ? `@${t.assigned_to}` : t.phone}</span>
                    <span className={
                      t.ticket_status === 'RESOLVED'
                        ? 'text-[var(--muted-30)]'
                        : t.ticket_status === 'CLAIMED'
                          ? 'text-[var(--accent-10)]'
                          : 'text-[var(--warn-10)]'
                    }>
                      {t.ticket_status || 'OPEN'}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      <section className={`relative ${mobileShowChat ? 'flex' : 'hidden md:flex'} ${showNotes ? 'md:col-span-6' : 'md:col-span-9'} flex-col min-h-0 border-b md:border-b-0 ${showNotes ? 'md:border-r border-[var(--border-30)]' : ''}`}>
        {dragging && selected && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[var(--accent-soft)]/90 border-2 border-dashed border-[var(--accent-10)] text-sm font-semibold text-[var(--accent-10)] pointer-events-none">
            Lepas file di sini untuk melampirkan
          </div>
        )}

        {!selected ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 text-sm text-[var(--muted-30)]">
            <div>Pilih percakapan atau klik + Chat Baru.</div>
          </div>
        ) : (
          <>
            <header className="px-4 py-2.5 border-b border-[var(--border-30)] flex flex-wrap items-center justify-between gap-2 bg-[var(--card-30)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileShowChat(false)}
                  className="md:hidden btn-ghost px-2 py-1 text-xs"
                >
                  Kembali
                </button>
                <div className="w-8 h-8 rounded-lg shrink-0 flex items-center justify-center text-xs font-semibold bg-[var(--accent-soft)] text-[var(--accent-10)]">
                  {getInitials(activeThread?.member_name || selected)}
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-sm truncate leading-tight">{activeThread?.member_name || selected}</div>
                  <button
                    type="button"
                    onClick={handleCopyPhone}
                    className="text-[11px] font-mono-num text-[var(--muted-30)] hover:text-[var(--accent-10)] cursor-pointer"
                    title="Klik untuk salin nomor"
                  >
                    {copiedPhone ? 'Disalin' : selected}{activeThread?.assigned_to ? ` · @${activeThread.assigned_to}` : ''}
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <select
                  value={activeThread?.tag || ''}
                  onChange={(e) => handleSaveMeta(e.target.value)}
                  className="input-ctrl text-xs py-1 px-2 w-auto"
                >
                  {TAGS.map((tg) => (
                    <option key={tg || 'none'} value={tg}>{tg || 'Tag'}</option>
                  ))}
                </select>
                {activeThread?.ticket_status !== 'RESOLVED' ? (
                  <>
                    <button type="button" onClick={() => handleTicketAction('claim')} className="btn-ghost text-xs py-1 px-2">
                      Klaim
                    </button>
                    <button type="button" onClick={() => handleTicketAction('resolve')} className="btn-primary text-xs py-1 px-2.5">
                      Selesai
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => handleTicketAction('reopen')} className="btn-ghost text-xs py-1 px-2">
                    Buka Lagi
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowNotes((p) => !p)}
                  className="btn-ghost text-xs py-1 px-2 hidden md:inline-flex"
                >
                  {showNotes ? 'Tutup Info' : 'Info'}
                </button>
              </div>
            </header>

            <div
              ref={listRef}
              onScroll={handleScroll}
              className="flex-1 overflow-y-auto px-4 py-3 space-y-2"
              style={{
                backgroundColor: 'light-dark(oklch(0.955 0.008 95), oklch(0.145 0.01 220))',
                backgroundImage: 'radial-gradient(oklch(0.5 0.02 160 / 0.06) 1px, transparent 1px)',
                backgroundSize: '16px 16px'
              }}
            >
              {messages.length === 0 && (
                <div className="h-full flex items-center justify-center text-xs text-[var(--muted-30)]">
                  Belum ada riwayat pesan. Kirim pesan pertama di bawah.
                </div>
              )}
              {messages.map((m, idx) => {
                const isOut = m.direction === 'OUT';
                const prevDay = idx > 0 ? String(messages[idx - 1].created_at || '').slice(0, 10) : '';
                const curDay = String(m.created_at || '').slice(0, 10);
                const showDate = curDay && curDay !== prevDay;
                const kindLabel = m.kind === 'BLAST' ? 'Broadcast' : m.kind === 'MANUAL' ? 'CS' : '';

                return (
                  <React.Fragment key={m.id}>
                    {showDate && (
                      <div className="flex justify-center py-1.5">
                        <span className="px-2.5 py-0.5 rounded-md bg-[var(--card-30)] border border-[var(--border-30)] text-[10px] font-mono-num text-[var(--muted-30)]">
                          {fmtDateLabel(m.created_at)}
                        </span>
                      </div>
                    )}
                    <div className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[82%] rounded-xl px-3 py-2 text-[13px] border shadow-xs ${
                          isOut
                            ? 'border-[var(--accent-10)]/20 rounded-tr-xs'
                            : 'bg-[var(--card-30)] border-[var(--border-30)] rounded-tl-xs'
                        }`}
                        style={isOut ? { background: 'light-dark(oklch(0.935 0.05 152), oklch(0.25 0.048 158))' } : undefined}
                      >
                        <div className="whitespace-pre-wrap break-words leading-relaxed">{m.body}</div>
                        <div className={`text-[10px] font-mono-num mt-1 flex items-center gap-1.5 ${isOut ? 'justify-end' : 'justify-start'} text-[var(--muted-30)]`}>
                          {kindLabel && <span>{kindLabel}</span>}
                          <span>{String(m.created_at || '').slice(11, 16)}</span>
                          {isOut && (
                            <span className={m.status === 'FAILED' ? 'text-[var(--danger-10)] font-semibold' : m.status === 'PENDING' ? 'text-[var(--warn-10)]' : 'text-[var(--accent-10)]'}>
                              {m.status === 'FAILED' ? 'Gagal' : m.status === 'PENDING' ? 'Mengirim...' : 'Terkirim'}
                            </span>
                          )}
                        </div>
                        {m.status === 'FAILED' && m.error_message && (
                          <div className="text-[10px] text-[var(--danger-10)] mt-1">{m.error_message}</div>
                        )}
                      </div>
                    </div>
                  </React.Fragment>
                );
              })}
              <div ref={chatEndRef} />
            </div>

            {showScrollBtn && (
              <button
                type="button"
                onClick={() => scrollToBottom(true)}
                className="absolute bottom-24 right-5 px-2.5 py-1.5 rounded-lg bg-[var(--card-30)] border border-[var(--border-30)] shadow-md text-[11px] font-medium hover:text-[var(--accent-10)] cursor-pointer"
              >
                Ke bawah ↓
              </button>
            )}

            {showTemplates && (
              <div className="border-t border-[var(--border-30)] bg-[var(--card-30)] p-2.5 max-h-40 overflow-y-auto space-y-1">
                {quickList.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setReply(t.body.replaceAll('{nama}', activeThread?.member_name || 'Kak'));
                      setShowTemplates(false);
                      textareaRef.current?.focus();
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-md hover:bg-[var(--surface-30)] text-xs flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="font-medium truncate">{t.name}</span>
                    <span className="text-[10px] font-mono-num text-[var(--muted-30)] shrink-0">{t.category}</span>
                  </button>
                ))}
              </div>
            )}

            {attachError && (
              <div className="px-3 pt-1.5 text-xs text-[var(--danger-10)] bg-[var(--card-30)] border-t border-[var(--border-30)]">
                {attachError}
              </div>
            )}

            {attachment && (
              <div className="px-3 pt-2 flex items-center justify-between gap-2 text-xs bg-[var(--card-30)] border-t border-[var(--border-30)]">
                <div className="flex items-center gap-2 min-w-0">
                  {attachment.previewUrl && (
                    <img src={attachment.previewUrl} alt={attachment.fileName} className="w-9 h-9 rounded object-cover border border-[var(--border-30)] shrink-0" />
                  )}
                  <span className="font-mono-num text-[var(--accent-10)] truncate">
                    {attachment.fileName} ({fmtSize(attachment.size)})
                  </span>
                </div>
                <button type="button" onClick={() => setAttachment(null)} className="text-[var(--danger-10)] p-1 cursor-pointer" title="Hapus lampiran">
                  <IconTrash className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <form onSubmit={handleReplySubmit} className="p-2.5 bg-[var(--card-30)] border-t border-[var(--border-30)] flex items-end gap-2">
              <button
                type="button"
                onClick={() => setShowTemplates((v) => !v)}
                className={`btn-ghost text-xs px-2.5 py-2 shrink-0 ${showTemplates ? 'text-[var(--accent-10)] bg-[var(--accent-soft)]' : ''}`}
                title="Pilih template cepat"
              >
                Template
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="btn-ghost text-xs px-2.5 py-2 shrink-0"
                title="Lampirkan file"
              >
                File
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
                className="hidden"
                onChange={handleAttachInput}
              />
              <textarea
                ref={textareaRef}
                rows={1}
                placeholder="Ketik balasan... (Enter kirim, Shift+Enter baris baru)"
                value={reply}
                onChange={(e) => {
                  setReply(e.target.value);
                  e.target.style.height = 'auto';
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
                }}
                onKeyDown={handleKeyDown}
                className="input-ctrl flex-1 resize-none py-2 text-sm leading-snug"
              />
              <button type="submit" disabled={!reply.trim() && !attachment} className="btn-primary px-3.5 py-2 shrink-0">
                <IconSend className="w-4 h-4" />
              </button>
            </form>
          </>
        )}
      </section>

      {showNotes && selected && (
        <aside className="hidden md:flex md:col-span-3 flex-col min-h-0 overflow-y-auto p-3.5 space-y-4 bg-[var(--card-30)]">
          <div className="p-3 rounded-lg bg-[var(--surface-30)] border border-[var(--border-30)] space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-lg flex items-center justify-center text-sm font-semibold bg-[var(--accent-soft)] text-[var(--accent-10)] shrink-0">
                {getInitials(activeThread?.member_name || selected)}
              </div>
              <div className="min-w-0">
                <div className="font-semibold text-sm truncate">{activeThread?.member_name || selected}</div>
                <div className="text-[11px] font-mono-num text-[var(--muted-30)]">{selected}</div>
              </div>
            </div>
            <div className="flex gap-1.5">
              <button type="button" onClick={handleSaveContact} className="btn-ghost flex-1 text-xs py-1.5">
                Simpan Kontak
              </button>
              <button type="button" onClick={handleCopyPhone} className="btn-ghost text-xs py-1.5 px-2.5">
                {copiedPhone ? 'Disalin' : 'Salin'}
              </button>
            </div>
            {contactSavedMsg && <div className="text-[11px] text-[var(--accent-10)]">{contactSavedMsg}</div>}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-30)]">Catatan Internal</span>
              {noteState === 'saved' && <span className="text-[11px] text-[var(--accent-10)]">Tersimpan</span>}
            </div>
            <textarea
              rows={5}
              value={notes}
              onChange={(e) => { setNotes(e.target.value); setNoteState('idle'); }}
              placeholder="Catatan internal sesama CS (tidak dikirim ke kontak)..."
              className="input-ctrl text-xs"
            />
            <button type="button" onClick={() => handleSaveMeta()} className="btn-ghost w-full text-xs">
              Simpan Catatan
            </button>
          </div>
        </aside>
      )}
    </div>
  );
};
