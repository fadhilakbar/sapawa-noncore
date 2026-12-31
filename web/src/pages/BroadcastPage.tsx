import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { IconSend, IconTrash } from '../icons';
import { WhatsAppPreview } from '../components/WhatsAppPreview';
import { DataTable, Column } from '../components/DataTable';

type SavedContact = { id: number; nama: string; phone: string; phone_normalized: string; notes: string; is_active: number };
type Template = { id: number; name: string; category: string; body: string };
type ContactGroup = { id: number; name: string; description: string; is_active: number; total_count: number; active_count: number };
type GroupMember = { id: number; group_id: number; nama: string; phone: string; phone_normalized: string; is_active: number };
type PageRes<T> = { rows: T[]; total: number; page: number; limit: number; totalPages: number };
type Attachment = { base64: string; mimetype: string; fileName: string; size: number; previewUrl?: string };

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const fmtSize = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / (1024 * 1024)).toFixed(1)} MB`);

function parseManualLines(text: string): { phone: string; nama: string }[] {
  const out: { phone: string; nama: string }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split(/[,|\t;]+/).map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const firstIsPhone = /^(\+?62|0|8)\d{7,}$/.test(parts[0].replace(/\D/g, ''));
      out.push(firstIsPhone ? { phone: parts[0], nama: parts[1] } : { phone: parts[1], nama: parts[0] });
    } else {
      out.push({ phone: parts[0], nama: parts[0] });
    }
  }
  return out;
}

export const BroadcastPage: React.FC = () => {
  const [sourceTab, setSourceTab] = useState<'groups' | 'contacts' | 'manual'>('groups');
  const [templates, setTemplates] = useState<Template[]>([]);
  const [message, setMessage] = useState('');
  const [tplName, setTplName] = useState('');
  const [tplCat, setTplCat] = useState('BISNIS');
  const [tplFilter, setTplFilter] = useState('ALL');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<number | null>(null);
  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([]);
  const [groupPage, setGroupPage] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [groupSelectedMap, setGroupSelectedMap] = useState<Record<number, GroupMember>>({});

  const [contacts, setContacts] = useState<SavedContact[]>([]);
  const [contactSearch, setContactSearch] = useState('');
  const [contactPage, setContactPage] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [contactSelectedMap, setContactSelectedMap] = useState<Record<number, SavedContact>>({});

  const [manualText, setManualText] = useState('');

  const loadTemplates = () => {
    api<Template[]>('/api/templates').then(setTemplates).catch(() => {});
  };

  const loadContacts = async (nextPage = contactPage.page, nextLimit = contactPage.limit) => {
    const qs = new URLSearchParams({ search: contactSearch, page: String(nextPage), limit: String(nextLimit), activeOnly: 'true' });
    const res = await api<PageRes<SavedContact>>(`/api/contacts?${qs.toString()}`);
    setContacts(res.rows);
    setContactPage({ page: res.page, limit: res.limit, total: res.total, totalPages: res.totalPages });
  };

  const loadGroupMembers = async (gid: number, nextPage = 1, nextLimit = groupPage.limit) => {
    const res = await api<PageRes<GroupMember>>(`/api/contact-groups/${gid}/members?page=${nextPage}&limit=${nextLimit}&activeOnly=true`);
    setGroupMembers(res.rows);
    setGroupPage({ page: res.page, limit: res.limit, total: res.total, totalPages: res.totalPages });
    return res.rows;
  };

  const loadGroups = async () => {
    const res = await api<{ groups: ContactGroup[] }>('/api/contact-groups');
    setGroups(res.groups);
    const targetId = res.groups[0]?.id ?? null;
    setActiveGroupId(targetId);
    if (targetId) {
      const rows = await loadGroupMembers(targetId, 1, groupPage.limit);
      const next: Record<number, GroupMember> = {};
      for (const m of rows) next[m.id] = m;
      setGroupSelectedMap(next);
    }
  };

  useEffect(() => {
    loadTemplates();
    loadGroups().catch(() => {});
    loadContacts(1, contactPage.limit).catch(() => {});
  }, []);

  useEffect(() => {
    if (!activeGroupId) {
      setGroupMembers([]);
      return;
    }
    loadGroupMembers(activeGroupId, 1, groupPage.limit).then((rows) => {
      const next: Record<number, GroupMember> = {};
      for (const m of rows) next[m.id] = m;
      setGroupSelectedMap(next);
    }).catch(() => {});
  }, [activeGroupId]);

  useEffect(() => {
    return () => {
      if (attachment?.previewUrl) URL.revokeObjectURL(attachment.previewUrl);
    };
  }, [attachment?.previewUrl]);

  const handleAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    if (file.size > MAX_FILE_BYTES) {
      setErrorMsg('Ukuran file maksimal 15 MB.');
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const mimetype = file.type || 'application/octet-stream';
    const previewUrl = mimetype.startsWith('image/') ? URL.createObjectURL(file) : undefined;
    setAttachment({ base64: btoa(bin), mimetype, fileName: file.name, size: file.size, previewUrl });
  };

  const selectedGroupMembers = Object.values(groupSelectedMap);
  const selectedContacts = Object.values(contactSelectedMap);
  const manualRecipients = parseManualLines(manualText);

  const activeRecipients =
    sourceTab === 'groups'
      ? selectedGroupMembers.map((m) => ({ phone: m.phone_normalized || m.phone, nama: m.nama }))
      : sourceTab === 'contacts'
        ? selectedContacts.map((c) => ({ phone: c.phone_normalized || c.phone, nama: c.nama }))
        : manualRecipients;

  const sampleName = activeRecipients[0]?.nama || 'Budi Santoso';
  const previewText = message.replaceAll('{nama}', sampleName);

  const handleBlast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeRecipients.length === 0 || (!message.trim() && !attachment)) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setSending(true);
    try {
      const mediaPayload = attachment
        ? { base64: attachment.base64, mimetype: attachment.mimetype, fileName: attachment.fileName }
        : null;
      const res = await api<{ queued: number }>('/api/blast', {
        method: 'POST',
        body: JSON.stringify({ recipients: activeRecipients, message, media: mediaPayload })
      });
      setStatusMsg(`${res.queued} pesan dimasukkan ke antrean anti-ban.`);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSending(false);
    }
  };

  const handleSaveTemplate = async () => {
    if (!tplName.trim() || !message.trim()) return;
    await api('/api/templates', {
      method: 'POST',
      body: JSON.stringify({ name: tplName, category: tplCat, body: message })
    });
    setTplName('');
    loadTemplates();
  };

  const handleDeleteTemplate = async (id: number) => {
    await api(`/api/templates/${id}`, { method: 'DELETE' });
    loadTemplates();
  };

  const filteredTemplates = tplFilter === 'ALL'
    ? templates
    : templates.filter((t) => t.category === tplFilter);

  const groupCols: Column<GroupMember>[] = [
    { key: 'nama', header: 'Nama', render: (m) => <span className="font-medium">{m.nama}</span> },
    { key: 'hp', header: 'No. HP', render: (m) => <span className="font-mono-num text-xs text-[var(--muted-30)]">{m.phone_normalized}</span> },
    { key: 'status', header: 'Status', align: 'right', render: (m) => <span className="text-xs text-[var(--accent-10)] font-medium">{m.is_active === 1 ? 'Aktif' : 'Nonaktif'}</span> }
  ];

  const contactCols: Column<SavedContact>[] = [
    { key: 'nama', header: 'Nama', render: (c) => <span className="font-medium">{c.nama}</span> },
    { key: 'hp', header: 'No. HP', render: (c) => <span className="font-mono-num text-xs text-[var(--muted-30)]">{c.phone_normalized}</span> },
    { key: 'notes', header: 'Catatan', render: (c) => <span className="text-xs text-[var(--muted-30)] truncate max-w-[160px] inline-block">{c.notes || '-'}</span> }
  ];

  const grpSelectedKeys: Record<number, boolean> = {};
  for (const k of Object.keys(groupSelectedMap)) grpSelectedKeys[Number(k)] = true;
  const contactSelectedKeys: Record<number, boolean> = {};
  for (const k of Object.keys(contactSelectedMap)) contactSelectedKeys[Number(k)] = true;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <section className="panel p-5 lg:col-span-7 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSourceTab('groups')}
              className={sourceTab === 'groups' ? 'btn-primary text-xs py-1.5' : 'btn-ghost text-xs py-1.5'}
            >
              Grup Kontak ({groups.length})
            </button>
            <button
              type="button"
              onClick={() => setSourceTab('contacts')}
              className={sourceTab === 'contacts' ? 'btn-primary text-xs py-1.5' : 'btn-ghost text-xs py-1.5'}
            >
              Kontak Tersimpan ({contactPage.total})
            </button>
            <button
              type="button"
              onClick={() => setSourceTab('manual')}
              className={sourceTab === 'manual' ? 'btn-primary text-xs py-1.5' : 'btn-ghost text-xs py-1.5'}
            >
              Input Manual
            </button>
          </div>
          <span className="text-xs font-mono-num text-[var(--muted-30)]">{activeRecipients.length} dipilih</span>
        </div>

        {sourceTab === 'groups' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {groups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setActiveGroupId(g.id)}
                  className={`px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                    g.id === activeGroupId
                      ? 'border-[var(--accent-10)] bg-[var(--surface-30)] font-semibold'
                      : 'border-[var(--border-30)] hover:bg-[var(--surface-30)]'
                  }`}
                >
                  {g.name} ({g.active_count}/{g.total_count})
                </button>
              ))}
              {groups.length === 0 && (
                <div className="text-xs text-[var(--muted-30)]">Belum ada grup kontak. Buat grup di menu <b>Kontak &amp; Grup</b>.</div>
              )}
            </div>

            {activeGroupId && (
              <DataTable
                columns={groupCols}
                rows={groupMembers}
                rowKey={(m) => m.id}
                emptyText="Belum ada anggota aktif di grup ini."
                selectable
                selectedKeys={grpSelectedKeys}
                onToggleRow={(m, checked) => {
                  setGroupSelectedMap((p) => {
                    const next = { ...p };
                    if (checked) next[m.id] = m;
                    else delete next[m.id];
                    return next;
                  });
                }}
                onToggleAll={(checked) => {
                  setGroupSelectedMap((p) => {
                    const next = { ...p };
                    for (const m of groupMembers) {
                      if (checked) next[m.id] = m;
                      else delete next[m.id];
                    }
                    return next;
                  });
                }}
                page={groupPage.page}
                limit={groupPage.limit}
                total={groupPage.total}
                totalPages={groupPage.totalPages}
                onPageChange={(p) => loadGroupMembers(activeGroupId, p, groupPage.limit)}
                onLimitChange={(l) => loadGroupMembers(activeGroupId, 1, l)}
              />
            )}
          </div>
        )}

        {sourceTab === 'contacts' && (
          <div className="space-y-3">
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Cari nama, nomor HP, atau catatan..."
                value={contactSearch}
                onChange={(e) => setContactSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadContacts(1, contactPage.limit)}
                className="input-ctrl text-xs flex-1"
              />
              <button type="button" onClick={() => loadContacts(1, contactPage.limit)} className="btn-ghost text-xs px-4">Cari</button>
            </div>

            <DataTable
              columns={contactCols}
              rows={contacts}
              rowKey={(c) => c.id}
              emptyText="Belum ada kontak tersimpan. Tambahkan di menu Kontak & Grup."
              selectable
              selectedKeys={contactSelectedKeys}
              onToggleRow={(c, checked) => {
                setContactSelectedMap((p) => {
                  const next = { ...p };
                  if (checked) next[c.id] = c;
                  else delete next[c.id];
                  return next;
                });
              }}
              onToggleAll={(checked) => {
                setContactSelectedMap((p) => {
                  const next = { ...p };
                  for (const c of contacts) {
                    if (checked) next[c.id] = c;
                    else delete next[c.id];
                  }
                  return next;
                });
              }}
              page={contactPage.page}
              limit={contactPage.limit}
              total={contactPage.total}
              totalPages={contactPage.totalPages}
              onPageChange={(p) => loadContacts(p, contactPage.limit)}
              onLimitChange={(l) => loadContacts(1, l)}
            />
          </div>
        )}

        {sourceTab === 'manual' && (
          <div className="space-y-2.5">
            <label className="block text-xs text-[var(--muted-30)]">
              Masukkan 1 nomor per baris (format <code className="font-mono-num">Nama, 08123456789</code> atau langsung <code className="font-mono-num">08123456789</code>).
            </label>
            <textarea
              rows={10}
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder={'Budi Santoso, 081234567890\nSiti Aminah, 6285611223344\n089876543210'}
              className="input-ctrl text-xs font-mono-num"
            />
            <div className="text-xs text-[var(--muted-30)]">
              Terdeteksi <span className="font-mono-num font-semibold text-[var(--text-30)]">{manualRecipients.length}</span> penerima.
            </div>
          </div>
        )}
      </section>

      <div className="lg:col-span-5 space-y-5">
        <form onSubmit={handleBlast} className="panel p-5 space-y-4">
          <h2 className="text-base font-semibold">Komposer Broadcast</h2>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-medium text-[var(--muted-30)]">Template Tersimpan ({filteredTemplates.length})</label>
              <div className="flex gap-1">
                {['ALL', 'BISNIS', 'UCAPAN', 'PROMO'].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setTplFilter(cat)}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                      tplFilter === cat
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-10)]'
                        : 'text-[var(--muted-30)] hover:bg-[var(--surface-30)]'
                    }`}
                  >
                    {cat === 'ALL' ? 'Semua' : cat[0] + cat.slice(1).toLowerCase()}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
              {filteredTemplates.map((t) => (
                <div key={t.id} className="inline-flex items-center rounded-md border border-[var(--border-30)] bg-[var(--surface-30)] text-xs">
                  <button type="button" onClick={() => setMessage(t.body)} className="px-2.5 py-1 hover:text-[var(--accent-10)] cursor-pointer">
                    {t.name}
                  </button>
                  <button type="button" onClick={() => handleDeleteTemplate(t.id)} className="px-1.5 py-1 text-[var(--muted-30)] hover:text-[var(--danger-10)] border-l border-[var(--border-30)] cursor-pointer">
                    <IconTrash className="w-3 h-3" />
                  </button>
                </div>
              ))}
              {filteredTemplates.length === 0 && (
                <span className="text-xs text-[var(--muted-30)]">Belum ada template di kategori ini.</span>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--muted-30)] mb-1.5">Isi Pesan / Caption</label>
            <textarea
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Tulis pesan... Gunakan {nama} untuk personalisasi dan {Halo|Salam} untuk spintax."
              className="input-ctrl"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-[var(--muted-30)]">Lampiran (Gambar / PDF / DOCX / dll)</label>
              <span className="text-[11px] text-[var(--muted-30)]">Maks. 15 MB</span>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => fileRef.current?.click()} className="btn-ghost text-xs">
                {attachment ? 'Ganti Lampiran' : '+ Pilih File'}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
                className="hidden"
                onChange={handleAttach}
              />
              {attachment && (
                <div className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--surface-30)] border border-[var(--border-30)] text-xs">
                  <span className="truncate font-mono-num">{attachment.fileName} ({fmtSize(attachment.size)})</span>
                  <button
                    type="button"
                    onClick={() => setAttachment(null)}
                    className="text-[var(--danger-10)] shrink-0 cursor-pointer"
                    title="Hapus lampiran"
                  >
                    <IconTrash className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex gap-2">
            <input type="text" placeholder="Nama template baru..." value={tplName} onChange={(e) => setTplName(e.target.value)} className="input-ctrl flex-1 text-xs" />
            <select value={tplCat} onChange={(e) => setTplCat(e.target.value)} className="input-ctrl w-28 text-xs">
              <option value="BISNIS">Bisnis</option>
              <option value="UCAPAN">Ucapan</option>
              <option value="PROMO">Promo</option>
              <option value="UMUM">Umum</option>
            </select>
            <button type="button" onClick={handleSaveTemplate} className="btn-ghost shrink-0 text-xs">Simpan</button>
          </div>

          {(message || attachment) && (
            <WhatsAppPreview
              senderName="SapaWA Broadcast"
              text={previewText}
              timeLabel="BLAST"
              attachmentName={attachment?.fileName}
              attachmentPreviewUrl={attachment?.previewUrl}
            />
          )}
          {errorMsg && <div className="text-xs text-[var(--danger-10)] font-medium">{errorMsg}</div>}
          {statusMsg && <div className="text-xs text-[var(--accent-10)] font-medium">{statusMsg}</div>}
          <button type="submit" disabled={sending || activeRecipients.length === 0 || (!message.trim() && !attachment)} className="btn-primary w-full">
            <IconSend className="w-4 h-4" />
            <span>{sending ? 'Memproses...' : `Kirim ke ${activeRecipients.length} Penerima`}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
