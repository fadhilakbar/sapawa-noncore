import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { subscribeWs } from '../ws';
import { IconSend } from '../icons';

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

type Msg = { id: number; direction: string; kind: string; body: string; status: string; created_at: string };
type Template = { id: number; name: string; category: string; body: string };

const TAGS = ['', 'Tanya', 'Order', 'Komplain', 'Follow-up', 'Lainnya'];
const DEFAULT_QUICK = [
  'Selamat pagi/siang, ada yang bisa kami bantu?',
  'Terima kasih, pesan Anda sudah kami terima dan sedang kami proses.',
  'Jika ada informasi lain yang dibutuhkan, silakan balas pesan ini.'
];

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
  const [noteSaved, setNoteSaved] = useState(false);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [attachment, setAttachment] = useState<{ base64: string; mimetype: string; fileName: string } | null>(null);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newPhone, setNewPhone] = useState('');
  const [newName, setNewName] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const loadThreads = async (silent = false) => {
    const rows = await api<Thread[]>('/api/inbox/threads', { silent });
    setThreads(rows);
    if (!selected && rows.length > 0) setSelected(rows[0].phone);
  };

  const loadMessages = async (phone: string, silent = false) => {
    const rows = await api<Msg[]>(`/api/inbox/threads/${encodeURIComponent(phone)}`, { silent });
    setMessages(rows);
    if (!silent) {
      api(`/api/inbox/threads/${encodeURIComponent(phone)}/read`, { method: 'POST', silent: true }).catch(() => {});
    }
  };

  useEffect(() => {
    loadThreads(false);
    api<Template[]>('/api/templates', { silent: true }).then(setTemplates).catch(() => {});
    const unsub = subscribeWs((ev) => {
      if (ev.event === 'NEW_MESSAGE' || ev.event === 'QUEUE_UPDATE') {
        loadThreads(true);
        if (selected && ev.data?.phone === selected) {
          loadMessages(selected, true);
        }
      }
    });
    const timer = setInterval(() => loadThreads(true), 15000);
    return () => {
      unsub();
      clearInterval(timer);
    };
  }, [selected]);

  useEffect(() => {
    if (!selected) return;
    const t = threads.find((x) => x.phone === selected);
    setNotes(t?.notes || '');
    setNoteSaved(false);
    loadMessages(selected, false);
    const timer = setInterval(() => loadMessages(selected, true), 4000);
    return () => clearInterval(timer);
  }, [selected]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, selected]);

  const handleAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const bytes = new Uint8Array(await file.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    setAttachment({ base64: btoa(bin), mimetype: file.type || 'application/octet-stream', fileName: file.name });
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || (!reply.trim() && !attachment)) return;
    setSending(true);
    try {
      const thread = threads.find((t) => t.phone === selected);
      await api('/api/wa/send', {
        method: 'POST',
        body: JSON.stringify({
          phone: selected,
          message: reply,
          memberName: thread?.member_name || newName || null,
          media: attachment
        })
      });
      setReply('');
      setAttachment(null);
      await loadMessages(selected, false);
      loadThreads(true);
    } finally {
      setSending(false);
    }
  };

  const handleTicketAction = async (action: 'claim' | 'resolve' | 'reopen') => {
    if (!selected) return;
    await api(`/api/inbox/threads/${encodeURIComponent(selected)}/${action}`, { method: 'POST' });
    loadThreads(true);
  };

  const handleSaveMeta = async (nextTag?: string) => {
    if (!selected) return;
    const activeThread = threads.find((t) => t.phone === selected);
    const tagVal = nextTag !== undefined ? nextTag : (activeThread?.tag || '');
    await api(`/api/inbox/threads/${encodeURIComponent(selected)}/meta`, {
      method: 'PATCH',
      body: JSON.stringify({ tag: tagVal, notes })
    });
    setNoteSaved(true);
    loadThreads(true);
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

  const filtered = threads.filter((t) => {
    const q = search.trim().toLowerCase();
    const matchesSearch = !q || t.member_name.toLowerCase().includes(q) || t.phone.includes(q) || (t.tag || '').toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (ticketFilter === 'OPEN') return (t.ticket_status || 'OPEN') === 'OPEN';
    if (ticketFilter === 'MINE') return t.assigned_to === currentUsername && t.ticket_status !== 'RESOLVED';
    if (ticketFilter === 'RESOLVED') return t.ticket_status === 'RESOLVED';
    return true;
  });

  const activeThread = threads.find((t) => t.phone === selected);
  const quickList = templates.length > 0 ? templates.map((t) => t.body) : DEFAULT_QUICK;

  return (
    <div className="panel grid grid-cols-1 md:grid-cols-12 h-[calc(100vh-8.5rem)] overflow-hidden">
      <aside className={`${mobileShowChat ? 'hidden md:flex' : 'flex'} md:col-span-3 border-b md:border-b-0 md:border-r border-[var(--border-30)] flex-col min-h-0`}>
        <div className="p-3 border-b border-[var(--border-30)] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-30)]">
              Percakapan ({filtered.length})
            </div>
            <button type="button" onClick={() => setNewChatOpen((o) => !o)} className="btn-ghost text-[11px] py-1 px-2">
              + Chat Baru
            </button>
          </div>
          {newChatOpen && (
            <form onSubmit={startNewChat} className="space-y-1.5 p-2 rounded-lg bg-[var(--surface-30)] border border-[var(--border-30)]">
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
            placeholder="Filter nama, nomor, atau tag..."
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
            <div className="p-6 text-sm text-[var(--muted-30)]">Belum ada percakapan untuk filter ini.</div>
          )}
          {filtered.map((t) => (
            <button
              key={t.phone}
              type="button"
              onClick={() => {
                setSelected(t.phone);
                setMobileShowChat(true);
              }}
              className={`w-full text-left p-3 border-b border-[var(--border-30)] transition-colors cursor-pointer ${
                selected === t.phone ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--surface-30)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-sm truncate">{t.member_name}</span>
                <div className="flex items-center gap-1 shrink-0">
                  {Number(t.unread_count || 0) > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-[var(--accent-10)] text-white text-[10px] font-mono-num font-bold">
                      {t.unread_count}
                    </span>
                  )}
                  <span className={`text-[10px] font-mono-num font-semibold ${
                    t.ticket_status === 'RESOLVED'
                      ? 'text-[var(--muted-30)]'
                      : t.ticket_status === 'CLAIMED'
                        ? 'text-[var(--accent-10)]'
                        : 'text-[var(--warn-10)]'
                  }`}>
                    {t.ticket_status || 'OPEN'}
                  </span>
                </div>
              </div>
              <div className="text-xs text-[var(--muted-30)] truncate mt-0.5">{t.last_body}</div>
              <div className="flex items-center justify-between text-[11px] font-mono-num text-[var(--muted-30)] mt-1">
                <span>{t.tag ? `[${t.tag}] ` : ''}{t.assigned_to ? `@${t.assigned_to}` : t.phone}</span>
                <span>{t.last_at.slice(11, 16)}</span>
              </div>
            </button>
          ))}
        </div>
      </aside>

      <section className={`${mobileShowChat ? 'flex' : 'hidden md:flex'} ${showNotes ? 'md:col-span-6' : 'md:col-span-9'} flex-col min-h-0 border-b md:border-b-0 ${showNotes ? 'md:border-r border-[var(--border-30)]' : ''}`}>
        {!selected ? (
          <div className="flex-1 flex items-center justify-center text-sm text-[var(--muted-30)]">
            Pilih percakapan atau klik + Chat Baru.
          </div>
        ) : (
          <>
            <header className="px-4 py-2.5 border-b border-[var(--border-30)] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileShowChat(false)}
                  className="md:hidden btn-ghost px-2 py-1 text-xs"
                >
                  Kembali
                </button>
                <div className="min-w-0">
                  <div className="font-semibold text-sm truncate">{activeThread?.member_name || selected}</div>
                  <div className="text-xs font-mono-num text-[var(--muted-30)]">
                    {selected} {activeThread?.assigned_to ? `· CS: ${activeThread.assigned_to}` : ''}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <select
                  value={activeThread?.tag || ''}
                  onChange={(e) => handleSaveMeta(e.target.value)}
                  className="input-ctrl text-xs py-1 px-2 w-auto"
                >
                  {TAGS.map((tg) => (
                    <option key={tg || 'none'} value={tg}>{tg || 'Tanpa Tag'}</option>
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
                  {showNotes ? 'Tutup Catatan' : 'Catatan'}
                </button>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[var(--surface-30)]">
              {messages.map((m) => {
                const isOut = m.direction === 'OUT';
                const kindLabel =
                  m.kind === 'INCOMING' ? 'Masuk' :
                  m.kind === 'MANUAL' ? 'CS' :
                  m.kind === 'BLAST' ? 'Broadcast' : m.kind;
                return (
                  <div key={m.id} className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[82%] rounded-xl px-3.5 py-2.5 text-sm border ${
                        isOut
                          ? 'bg-[var(--accent-soft)] border-[var(--accent-10)]/25 rounded-tr-xs'
                          : 'bg-[var(--card-30)] border-[var(--border-30)] rounded-tl-xs'
                      }`}
                    >
                      <div className="whitespace-pre-wrap break-words leading-relaxed">{m.body}</div>
                      <div className={`text-[10px] font-mono-num mt-1 flex items-center gap-2 ${isOut ? 'justify-end' : 'justify-start'} text-[var(--muted-30)]`}>
                        <span>{kindLabel}</span>
                        {isOut && (
                          <span className={m.status === 'FAILED' ? 'text-[var(--danger-10)]' : 'text-[var(--accent-10)]'}>
                            {m.status === 'FAILED' ? 'Gagal' : 'Terkirim'}
                          </span>
                        )}
                        <span>{m.created_at.slice(11, 16)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={chatEndRef} />
            </div>

            <div className="px-3 pt-2 border-t border-[var(--border-30)] bg-[var(--card-30)] flex gap-1.5 overflow-x-auto">
              {quickList.slice(0, 5).map((q, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setReply(q)}
                  className="px-2.5 py-1 rounded-md text-[11px] bg-[var(--surface-30)] hover:bg-[var(--accent-soft)] text-[var(--muted-30)] hover:text-[var(--accent-10)] whitespace-nowrap cursor-pointer max-w-[200px] truncate"
                >
                  {q}
                </button>
              ))}
            </div>

            {attachment && (
              <div className="px-3 pt-2 flex items-center justify-between text-xs bg-[var(--card-30)]">
                <span className="font-mono-num text-[var(--accent-10)] truncate">Lampiran: {attachment.fileName}</span>
                <button type="button" onClick={() => setAttachment(null)} className="text-[var(--danger-10)] text-xs cursor-pointer">
                  Hapus
                </button>
              </div>
            )}

            <form onSubmit={handleReply} className="p-3 bg-[var(--card-30)] flex gap-2">
              <button type="button" onClick={() => fileRef.current?.click()} className="btn-ghost text-xs px-3 shrink-0">
                Lampiran
              </button>
              <input ref={fileRef} type="file" accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip" className="hidden" onChange={handleAttach} />
              <input
                type="text"
                placeholder="Ketik balasan..."
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                className="input-ctrl flex-1"
              />
              <button type="submit" disabled={sending || (!reply.trim() && !attachment)} className="btn-primary shrink-0">
                <IconSend className="w-4 h-4" />
                <span>{sending ? 'Mengirim...' : 'Kirim'}</span>
              </button>
            </form>
          </>
        )}
      </section>

      {showNotes && selected && (
        <aside className="hidden md:flex md:col-span-3 flex-col min-h-0 overflow-y-auto p-3.5 space-y-4 bg-[var(--card-30)]">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-30)]">Catatan Internal CS</span>
              {noteSaved && <span className="text-[11px] text-[var(--accent-10)]">Tersimpan</span>}
            </div>
            <textarea
              rows={6}
              value={notes}
              onChange={(e) => { setNotes(e.target.value); setNoteSaved(false); }}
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
