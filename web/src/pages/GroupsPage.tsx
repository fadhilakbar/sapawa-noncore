import React, { useEffect, useRef, useState } from 'react';
import { api, getToken } from '../api';
import { IconTrash, IconUsers } from '../icons';
import { DataTable, Column } from '../components/DataTable';

type SavedContact = { id: number; nama: string; phone: string; phone_normalized: string; notes: string; is_active: number };
type ContactGroup = { id: number; name: string; description: string; is_active: number; total_count: number; active_count: number };
type GroupMember = { id: number; group_id: number; nama: string; phone: string; phone_normalized: string; is_active: number };
type PageRes<T> = { rows: T[]; total: number; page: number; limit: number; totalPages: number };

export const GroupsPage: React.FC = () => {
  const [section, setSection] = useState<'contacts' | 'groups'>('contacts');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [contacts, setContacts] = useState<SavedContact[]>([]);
  const [cPage, setCPage] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [cSearch, setCSearch] = useState('');
  const [cName, setCName] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cNotes, setCNotes] = useState('');
  const [cBulk, setCBulk] = useState('');
  const cFileRef = useRef<HTMLInputElement | null>(null);

  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<number | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [memPage, setMemPage] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [gSearch, setGSearch] = useState('');
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [singleName, setSingleName] = useState('');
  const [singlePhone, setSinglePhone] = useState('');
  const [bulkInput, setBulkInput] = useState('');
  const [addMode, setAddMode] = useState<'manual' | 'saved'>('manual');
  const [pickSearch, setPickSearch] = useState('');
  const [pickRows, setPickRows] = useState<SavedContact[]>([]);
  const [pickPage, setPickPage] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [pickSelected, setPickSelected] = useState<Record<number, SavedContact>>({});
  const gFileRef = useRef<HTMLInputElement | null>(null);

  const notify = (msg: string, isErr = false) => {
    setStatusMsg(isErr ? null : msg);
    setErrorMsg(isErr ? msg : null);
  };

  const loadContacts = async (page = cPage.page, limit = cPage.limit, q = cSearch) => {
    const res = await api<PageRes<SavedContact>>(`/api/contacts?page=${page}&limit=${limit}&search=${encodeURIComponent(q)}`);
    setContacts(res.rows);
    setCPage({ page: res.page, limit: res.limit, total: res.total, totalPages: res.totalPages });
  };

  const loadPickContacts = async (page = pickPage.page, limit = pickPage.limit, q = pickSearch) => {
    const res = await api<PageRes<SavedContact>>(`/api/contacts?page=${page}&limit=${limit}&activeOnly=true&search=${encodeURIComponent(q)}`);
    setPickRows(res.rows);
    setPickPage({ page: res.page, limit: res.limit, total: res.total, totalPages: res.totalPages });
  };

  const loadGroupMembers = async (gid: number, page = memPage.page, limit = memPage.limit, q = gSearch) => {
    const res = await api<PageRes<GroupMember>>(`/api/contact-groups/${gid}/members?page=${page}&limit=${limit}&search=${encodeURIComponent(q)}`);
    setMembers(res.rows);
    setMemPage({ page: res.page, limit: res.limit, total: res.total, totalPages: res.totalPages });
  };

  const loadGroups = async (selectId?: number) => {
    const res = await api<{ groups: ContactGroup[] }>('/api/contact-groups');
    setGroups(res.groups);
    const targetId = selectId ?? (res.groups.some((g) => g.id === activeGroupId) ? activeGroupId : res.groups[0]?.id ?? null);
    setActiveGroupId(targetId);
    if (targetId) await loadGroupMembers(targetId, 1, memPage.limit, gSearch);
    else setMembers([]);
  };

  useEffect(() => {
    loadContacts(1, cPage.limit, '').catch(() => {});
    loadGroups().catch(() => {});
  }, []);

  useEffect(() => {
    if (!activeGroupId) return;
    loadGroupMembers(activeGroupId, 1, memPage.limit, gSearch).catch(() => {});
  }, [activeGroupId]);

  useEffect(() => {
    if (section === 'groups' && addMode === 'saved') {
      loadPickContacts(1, pickPage.limit, pickSearch).catch(() => {});
    }
  }, [section, addMode]);

  const downloadTemplate = async () => {
    const res = await fetch('/api/templates-xlsx/contacts', { headers: { Authorization: `Bearer ${getToken()}` } });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'template-kontak.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  };

  const fileToBase64 = async (file: File) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cPhone.trim()) return;
    try {
      const res = await api<{ added: number; duplicate: number; invalid: number }>('/api/contacts', {
        method: 'POST',
        body: JSON.stringify({ nama: cName.trim() || cPhone.trim(), phone: cPhone.trim(), notes: cNotes.trim() })
      });
      setCName('');
      setCPhone('');
      setCNotes('');
      notify(res.added > 0 ? 'Kontak tersimpan.' : (res.duplicate ? 'Nomor sudah tersimpan.' : 'Nomor tidak valid.'), res.added === 0);
      await loadContacts(1, cPage.limit, cSearch);
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  const handleBulkSaveContacts = async () => {
    if (!cBulk.trim()) return;
    try {
      const res = await api<{ added: number; duplicate: number; invalid: number }>('/api/contacts', {
        method: 'POST',
        body: JSON.stringify({ bulkText: cBulk })
      });
      setCBulk('');
      notify(`${res.added} kontak disimpan${res.duplicate ? `, ${res.duplicate} duplikat` : ''}${res.invalid ? `, ${res.invalid} tidak valid` : ''}.`);
      await loadContacts(1, cPage.limit, cSearch);
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  const handleImportContactsXlsx = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const res = await api<{ added: number; duplicate: number; invalid: number }>('/api/contacts/import-xlsx', {
        method: 'POST',
        body: JSON.stringify({ fileBase64: await fileToBase64(file) })
      });
      notify(`${res.added} kontak diimport${res.duplicate ? `, ${res.duplicate} duplikat` : ''}${res.invalid ? `, ${res.invalid} tidak valid` : ''}.`);
      await loadContacts(1, cPage.limit, cSearch);
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  const handleToggleContact = async (c: SavedContact) => {
    await api(`/api/contacts/${c.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: c.is_active !== 1 })
    });
    await loadContacts(cPage.page, cPage.limit, cSearch);
  };

  const handleDeleteContact = async (c: SavedContact) => {
    await api(`/api/contacts/${c.id}`, { method: 'DELETE' });
    await loadContacts(cPage.page, cPage.limit, cSearch);
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      const res = await api<{ id: number }>('/api/contact-groups', {
        method: 'POST',
        body: JSON.stringify({ name: newName.trim(), description: newDesc.trim(), is_active: true })
      });
      setNewName('');
      setNewDesc('');
      notify('Grup berhasil dibuat.');
      await loadGroups(res.id);
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  const handleToggleGroup = async (g: ContactGroup) => {
    await api(`/api/contact-groups/${g.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: g.is_active !== 1 })
    });
    await loadGroups(g.id);
  };

  const handleDeleteGroup = async (id: number) => {
    await api(`/api/contact-groups/${id}`, { method: 'DELETE' });
    await loadGroups();
  };

  const handleAddSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroupId || !singlePhone.trim()) return;
    const res = await api<{ added: number; duplicate: number; invalid: number }>(`/api/contact-groups/${activeGroupId}/members`, {
      method: 'POST',
      body: JSON.stringify({ nama: singleName.trim() || singlePhone.trim(), phone: singlePhone.trim() })
    });
    setSingleName('');
    setSinglePhone('');
    notify(res.added > 0 ? 'Kontak ditambahkan ke grup.' : (res.duplicate ? 'Nomor sudah ada di grup.' : 'Nomor tidak valid.'), res.added === 0);
    await loadGroups(activeGroupId);
    loadContacts(1, cPage.limit, cSearch).catch(() => {});
  };

  const handleAddBulk = async () => {
    if (!activeGroupId || !bulkInput.trim()) return;
    const res = await api<{ added: number; duplicate: number; invalid: number }>(`/api/contact-groups/${activeGroupId}/members`, {
      method: 'POST',
      body: JSON.stringify({ bulkText: bulkInput })
    });
    setBulkInput('');
    notify(`${res.added} nomor ditambahkan${res.duplicate ? `, ${res.duplicate} duplikat` : ''}${res.invalid ? `, ${res.invalid} tidak valid` : ''}.`);
    await loadGroups(activeGroupId);
    loadContacts(1, cPage.limit, cSearch).catch(() => {});
  };

  const handleUploadGroupXlsx = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeGroupId) return;
    try {
      const res = await api<{ added: number; duplicate: number; invalid: number }>(`/api/contact-groups/${activeGroupId}/import-xlsx`, {
        method: 'POST',
        body: JSON.stringify({ fileBase64: await fileToBase64(file) })
      });
      notify(`${res.added} nomor diimport ke grup${res.duplicate ? `, ${res.duplicate} duplikat` : ''}${res.invalid ? `, ${res.invalid} tidak valid` : ''}.`);
      await loadGroups(activeGroupId);
      loadContacts(1, cPage.limit, cSearch).catch(() => {});
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  const handleAddFromSaved = async () => {
    if (!activeGroupId) return;
    const picked = Object.values(pickSelected);
    if (picked.length === 0) return;
    const res = await api<{ added: number; duplicate: number }>(`/api/contact-groups/${activeGroupId}/members`, {
      method: 'POST',
      body: JSON.stringify({
        items: picked.map((r) => ({ nama: r.nama || r.phone_normalized, phone: r.phone_normalized })),
        saveToContacts: false
      })
    });
    setPickSelected({});
    notify(`${res.added} kontak ditambahkan ke grup${res.duplicate ? ` (${res.duplicate} sudah ada)` : ''}.`);
    await loadGroups(activeGroupId);
  };

  const handleToggleMember = async (m: GroupMember) => {
    await api(`/api/contact-groups/${m.group_id}/members/${m.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: m.is_active !== 1 })
    });
    await loadGroups(m.group_id);
  };

  const handleDeleteMember = async (m: GroupMember) => {
    await api(`/api/contact-groups/${m.group_id}/members/${m.id}`, { method: 'DELETE' });
    await loadGroups(m.group_id);
  };

  const currentGroup = groups.find((g) => g.id === activeGroupId) || null;
  const pickSelectedKeys: Record<number, boolean> = {};
  for (const k of Object.keys(pickSelected)) pickSelectedKeys[Number(k)] = true;

  const contactCols: Column<SavedContact>[] = [
    { key: 'nama', header: 'Nama', render: (c) => <span className="font-medium">{c.nama}</span> },
    { key: 'hp', header: 'No. HP', render: (c) => <span className="font-mono-num text-xs text-[var(--muted-30)]">{c.phone_normalized}</span> },
    { key: 'notes', header: 'Catatan', render: (c) => <span className="text-xs text-[var(--muted-30)]">{c.notes || '-'}</span> },
    {
      key: 'status',
      header: 'Status',
      align: 'right',
      render: (c) => (
        <button
          type="button"
          onClick={() => handleToggleContact(c)}
          className={`text-xs font-medium cursor-pointer ${c.is_active === 1 ? 'text-[var(--accent-10)]' : 'text-[var(--muted-30)]'}`}
        >
          {c.is_active === 1 ? 'Aktif' : 'Nonaktif'}
        </button>
      )
    },
    {
      key: 'del',
      header: '',
      align: 'right',
      render: (c) => (
        <button type="button" onClick={() => handleDeleteContact(c)} className="text-[var(--muted-30)] hover:text-[var(--danger-10)] cursor-pointer">
          <IconTrash className="w-3.5 h-3.5" />
        </button>
      )
    }
  ];

  const memberCols: Column<GroupMember>[] = [
    { key: 'nama', header: 'Nama', render: (m) => <span className="font-medium">{m.nama}</span> },
    { key: 'hp', header: 'No. HP', render: (m) => <span className="font-mono-num text-xs text-[var(--muted-30)]">{m.phone_normalized}</span> },
    {
      key: 'status',
      header: 'Status',
      align: 'right',
      render: (m) => (
        <button
          type="button"
          onClick={() => handleToggleMember(m)}
          className={`text-xs font-medium cursor-pointer ${m.is_active === 1 ? 'text-[var(--accent-10)]' : 'text-[var(--muted-30)]'}`}
        >
          {m.is_active === 1 ? 'Aktif' : 'Nonaktif'}
        </button>
      )
    },
    {
      key: 'del',
      header: '',
      align: 'right',
      render: (m) => (
        <button type="button" onClick={() => handleDeleteMember(m)} className="text-[var(--muted-30)] hover:text-[var(--danger-10)] cursor-pointer">
          <IconTrash className="w-3.5 h-3.5" />
        </button>
      )
    }
  ];

  const pickCols: Column<SavedContact>[] = [
    { key: 'nama', header: 'Nama', render: (r) => <span className="font-medium">{r.nama}</span> },
    { key: 'hp', header: 'No. HP', render: (r) => <span className="font-mono-num text-xs text-[var(--muted-30)]">{r.phone_normalized}</span> },
    { key: 'notes', header: 'Catatan', render: (r) => <span className="text-xs text-[var(--muted-30)]">{r.notes || '-'}</span> }
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSection('contacts')}
            className={section === 'contacts' ? 'btn-primary text-xs' : 'btn-ghost text-xs'}
          >
            Kontak Tersimpan ({cPage.total})
          </button>
          <button
            type="button"
            onClick={() => setSection('groups')}
            className={section === 'groups' ? 'btn-primary text-xs' : 'btn-ghost text-xs'}
          >
            Grup Kontak ({groups.length})
          </button>
        </div>
        {statusMsg && <span className="text-xs font-medium text-[var(--accent-10)]">{statusMsg}</span>}
        {errorMsg && <span className="text-xs font-medium text-[var(--danger-10)]">{errorMsg}</span>}
      </div>

      {section === 'contacts' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section className="panel p-5 lg:col-span-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold">Simpan Kontak Baru</h2>
              <p className="text-xs text-[var(--muted-30)]">Simpan kontak satu per satu, massal via teks, atau import file Excel.</p>
            </div>

            <form onSubmit={handleSaveContact} className="space-y-2.5 p-3.5 rounded-lg bg-[var(--surface-30)] border border-[var(--border-30)]">
              <input type="text" placeholder="Nama kontak" value={cName} onChange={(e) => setCName(e.target.value)} className="input-ctrl text-xs" />
              <input type="text" placeholder="No. HP (0812... / 628...)" value={cPhone} onChange={(e) => setCPhone(e.target.value)} className="input-ctrl text-xs font-mono-num" required />
              <input type="text" placeholder="Catatan / Label (opsional)" value={cNotes} onChange={(e) => setCNotes(e.target.value)} className="input-ctrl text-xs" />
              <button type="submit" className="btn-primary w-full text-xs">+ Simpan Kontak</button>
            </form>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-[var(--muted-30)]">Import Massal (Teks / Excel)</label>
              <textarea
                rows={4}
                value={cBulk}
                onChange={(e) => setCBulk(e.target.value)}
                placeholder={'1 kontak per baris:\nBudi Santoso, 081234567890, Pelanggan\nSiti Aminah, 6285611223344'}
                className="input-ctrl text-xs font-mono-num"
              />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={handleBulkSaveContacts} className="btn-ghost text-xs">Simpan Teks</button>
                <button type="button" onClick={downloadTemplate} className="btn-ghost text-xs">Template (.xlsx)</button>
                <button type="button" onClick={() => cFileRef.current?.click()} className="btn-primary text-xs">Import Excel</button>
                <input ref={cFileRef} type="file" accept=".xlsx" className="hidden" onChange={handleImportContactsXlsx} />
              </div>
            </div>
          </section>

          <section className="panel p-5 lg:col-span-7 space-y-4">
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Cari nama, nomor HP, atau catatan..."
                value={cSearch}
                onChange={(e) => setCSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadContacts(1, cPage.limit, cSearch)}
                className="input-ctrl text-xs flex-1"
              />
              <button type="button" onClick={() => loadContacts(1, cPage.limit, cSearch)} className="btn-ghost text-xs px-4">Cari</button>
            </div>

            <DataTable
              columns={contactCols}
              rows={contacts}
              rowKey={(c) => c.id}
              emptyText="Belum ada kontak tersimpan."
              page={cPage.page}
              limit={cPage.limit}
              total={cPage.total}
              totalPages={cPage.totalPages}
              onPageChange={(p) => loadContacts(p, cPage.limit, cSearch)}
              onLimitChange={(l) => loadContacts(1, l, cSearch)}
            />
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section className="panel p-5 lg:col-span-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold">Daftar Grup Kontak</h2>
              <p className="text-xs text-[var(--muted-30)]">Kelompokkan kontak agar broadcast lebih cepat dan terarah.</p>
            </div>

            <form onSubmit={handleCreateGroup} className="space-y-2 p-3.5 rounded-lg bg-[var(--surface-30)] border border-[var(--border-30)]">
              <input type="text" placeholder="Nama grup (misal: Pelanggan VIP, Tim Sales)" value={newName} onChange={(e) => setNewName(e.target.value)} className="input-ctrl text-xs" required />
              <input type="text" placeholder="Keterangan singkat (opsional)" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} className="input-ctrl text-xs" />
              <button type="submit" className="btn-primary w-full text-xs">
                <IconUsers className="w-4 h-4" />
                <span>Buat Grup Baru</span>
              </button>
            </form>

            <div className="space-y-2">
              {groups.length === 0 && (
                <div className="p-6 text-center text-xs text-[var(--muted-30)] border border-dashed border-[var(--border-30)] rounded-lg">
                  Belum ada grup kontak.
                </div>
              )}
              {groups.map((g) => (
                <div
                  key={g.id}
                  className={`p-3 rounded-lg border transition-colors flex items-center justify-between gap-3 ${
                    g.id === activeGroupId ? 'border-[var(--accent-10)] bg-[var(--surface-30)]' : 'border-[var(--border-30)] hover:bg-[var(--surface-30)]'
                  }`}
                >
                  <button type="button" onClick={() => setActiveGroupId(g.id)} className="text-left flex-1 min-w-0 cursor-pointer">
                    <div className="text-sm font-semibold truncate">{g.name}</div>
                    <div className="text-xs text-[var(--muted-30)] truncate">
                      {g.description || 'Tanpa keterangan'} · {g.active_count}/{g.total_count} aktif
                    </div>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleGroup(g)}
                      className={`text-xs font-medium px-2.5 py-1 rounded-md border border-[var(--border-30)] cursor-pointer ${
                        g.is_active === 1 ? 'text-[var(--accent-10)]' : 'text-[var(--muted-30)]'
                      }`}
                    >
                      {g.is_active === 1 ? 'Aktif' : 'Nonaktif'}
                    </button>
                    <button type="button" onClick={() => handleDeleteGroup(g.id)} className="p-1.5 text-[var(--muted-30)] hover:text-[var(--danger-10)] cursor-pointer">
                      <IconTrash className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="panel p-5 lg:col-span-7 space-y-4">
            {!currentGroup ? (
              <div className="p-10 text-center text-sm text-[var(--muted-30)]">
                Pilih atau buat grup di sebelah kiri untuk mengelola anggota.
              </div>
            ) : (
              <>
                <div>
                  <h2 className="text-base font-semibold">Anggota Grup: {currentGroup.name}</h2>
                  <p className="text-xs text-[var(--muted-30)]">
                    {currentGroup.active_count} aktif dari {currentGroup.total_count} nomor tersimpan
                  </p>
                </div>

                <div className="flex gap-1.5">
                  <button type="button" onClick={() => setAddMode('manual')} className={addMode === 'manual' ? 'btn-primary text-xs py-1.5' : 'btn-ghost text-xs py-1.5'}>
                    Input Manual / Excel
                  </button>
                  <button type="button" onClick={() => setAddMode('saved')} className={addMode === 'saved' ? 'btn-primary text-xs py-1.5' : 'btn-ghost text-xs py-1.5'}>
                    Pilih dari Kontak Tersimpan
                  </button>
                </div>

                {addMode === 'manual' ? (
                  <>
                    <form onSubmit={handleAddSingle} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <input type="text" placeholder="Nama kontak" value={singleName} onChange={(e) => setSingleName(e.target.value)} className="input-ctrl text-xs sm:col-span-5" />
                      <input type="text" placeholder="No. HP (0812... / 628...)" value={singlePhone} onChange={(e) => setSinglePhone(e.target.value)} className="input-ctrl text-xs sm:col-span-4 font-mono-num" required />
                      <button type="submit" className="btn-primary text-xs sm:col-span-3">+ Tambah</button>
                    </form>

                    <div className="space-y-2">
                      <textarea
                        rows={3}
                        value={bulkInput}
                        onChange={(e) => setBulkInput(e.target.value)}
                        placeholder={'Import banyak nomor per baris:\nBudi Santoso, 08123456789'}
                        className="input-ctrl text-xs font-mono-num"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={handleAddBulk} className="btn-ghost text-xs">Import Teks ke {currentGroup.name}</button>
                        <button type="button" onClick={downloadTemplate} className="btn-ghost text-xs">Template (.xlsx)</button>
                        <button type="button" onClick={() => gFileRef.current?.click()} className="btn-primary text-xs">Import Excel (.xlsx)</button>
                        <input ref={gFileRef} type="file" accept=".xlsx" className="hidden" onChange={handleUploadGroupXlsx} />
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="space-y-2.5 p-3 rounded-lg bg-[var(--surface-30)] border border-[var(--border-30)]">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Cari kontak tersimpan..."
                        value={pickSearch}
                        onChange={(e) => setPickSearch(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && loadPickContacts(1, pickPage.limit, pickSearch)}
                        className="input-ctrl text-xs flex-1"
                      />
                      <button type="button" onClick={() => loadPickContacts(1, pickPage.limit, pickSearch)} className="btn-ghost text-xs px-3">Cari</button>
                    </div>
                    <DataTable
                      columns={pickCols}
                      rows={pickRows}
                      rowKey={(r) => r.id}
                      emptyText="Belum ada kontak tersimpan."
                      selectable
                      selectedKeys={pickSelectedKeys}
                      onToggleRow={(r, checked) => {
                        setPickSelected((p) => {
                          const next = { ...p };
                          if (checked) next[r.id] = r;
                          else delete next[r.id];
                          return next;
                        });
                      }}
                      onToggleAll={(checked) => {
                        setPickSelected((p) => {
                          const next = { ...p };
                          for (const r of pickRows) {
                            if (checked) next[r.id] = r;
                            else delete next[r.id];
                          }
                          return next;
                        });
                      }}
                      page={pickPage.page}
                      limit={pickPage.limit}
                      total={pickPage.total}
                      totalPages={pickPage.totalPages}
                      onPageChange={(p) => loadPickContacts(p, pickPage.limit, pickSearch)}
                      maxHeightClass="max-h-56"
                    />
                    <button
                      type="button"
                      onClick={handleAddFromSaved}
                      disabled={Object.keys(pickSelected).length === 0}
                      className="btn-primary text-xs"
                    >
                      + Tambahkan {Object.keys(pickSelected).length} Kontak ke {currentGroup.name}
                    </button>
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Cari nama atau nomor di grup ini..."
                    value={gSearch}
                    onChange={(e) => setGSearch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && loadGroupMembers(currentGroup.id, 1, memPage.limit, gSearch)}
                    className="input-ctrl text-xs flex-1"
                  />
                  <button type="button" onClick={() => loadGroupMembers(currentGroup.id, 1, memPage.limit, gSearch)} className="btn-ghost text-xs px-3">Cari</button>
                </div>

                <DataTable
                  columns={memberCols}
                  rows={members}
                  rowKey={(m) => m.id}
                  emptyText="Belum ada anggota."
                  page={memPage.page}
                  limit={memPage.limit}
                  total={memPage.total}
                  totalPages={memPage.totalPages}
                  onPageChange={(p) => loadGroupMembers(currentGroup.id, p, memPage.limit, gSearch)}
                  onLimitChange={(l) => loadGroupMembers(currentGroup.id, 1, l, gSearch)}
                />
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
