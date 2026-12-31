import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { IconTrash } from '../icons';

type UserRow = {
  id: number;
  username: string;
  full_name: string;
  role: 'ADMIN' | 'CS';
  is_active: number;
  created_at: string;
};

export const UsersPage: React.FC = () => {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'CS' | 'ADMIN'>('CS');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState<string | null>(null);

  const load = async () => {
    const rows = await api<UserRow[]>('/api/users');
    setUsers(rows);
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    try {
      await api('/api/users', {
        method: 'POST',
        body: JSON.stringify({ username, full_name: fullName, role, password })
      });
      setUsername('');
      setFullName('');
      setPassword('');
      setStatus('User CS/Admin baru berhasil ditambahkan.');
      load();
    } catch (err: any) {
      setStatus(err.message);
    }
  };

  const toggleActive = async (u: UserRow) => {
    await api(`/api/users/${u.id}`, {
      method: 'PUT',
      body: JSON.stringify({ is_active: u.is_active !== 1 })
    });
    load();
  };

  const resetPassword = async (u: UserRow) => {
    const np = window.prompt(`Masukkan password baru untuk ${u.username} (min. 8 karakter):`);
    if (!np) return;
    try {
      await api(`/api/users/${u.id}`, { method: 'PUT', body: JSON.stringify({ newPassword: np }) });
      setStatus(`Password ${u.username} berhasil direset.`);
    } catch (err: any) {
      setStatus(err.message);
    }
  };

  const handleDelete = async (u: UserRow) => {
    if (!window.confirm(`Hapus user ${u.username}?`)) return;
    try {
      await api(`/api/users/${u.id}`, { method: 'DELETE' });
      load();
    } catch (err: any) {
      setStatus(err.message);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <section className="panel p-5 lg:col-span-8 space-y-4">
        <div>
          <h2 className="text-base font-semibold">Daftar Petugas CS &amp; Admin</h2>
          <p className="text-xs text-[var(--muted-30)] mt-0.5">Role CS dapat menangani Inbox (Ambil/Selesai), Broadcast, Laporan, dan Log Pesan.</p>
        </div>

        <div className="border border-[var(--border-30)] rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[var(--surface-30)] text-xs uppercase text-[var(--muted-30)]">
              <tr>
                <th className="p-2.5 text-left">Username</th>
                <th className="p-2.5 text-left">Nama Lengkap</th>
                <th className="p-2.5 text-left">Role</th>
                <th className="p-2.5 text-left">Status</th>
                <th className="p-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-t border-[var(--border-30)]">
                  <td className="p-2.5 font-mono-num text-xs font-semibold">{u.username}</td>
                  <td className="p-2.5">{u.full_name}</td>
                  <td className="p-2.5 font-mono-num text-xs">{u.role}</td>
                  <td className="p-2.5">
                    <button
                      type="button"
                      onClick={() => toggleActive(u)}
                      className={`text-xs font-mono-num cursor-pointer ${u.is_active === 1 ? 'text-[var(--accent-10)]' : 'text-[var(--danger-10)]'}`}
                    >
                      {u.is_active === 1 ? 'AKTIF' : 'NONAKTIF'}
                    </button>
                  </td>
                  <td className="p-2.5 text-right space-x-2">
                    <button type="button" onClick={() => resetPassword(u)} className="btn-ghost text-xs py-1 px-2">Reset Sandi</button>
                    <button type="button" onClick={() => handleDelete(u)} className="btn-danger-ghost py-1 px-2" title="Hapus user">
                      <IconTrash className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <form onSubmit={handleCreate} className="panel p-5 lg:col-span-4 space-y-4">
        <h2 className="text-base font-semibold">Tambah Petugas Baru</h2>
        <div>
          <label className="block text-xs text-[var(--muted-30)] mb-1">Username</label>
          <input className="input-ctrl font-mono-num" placeholder="cs_putri" value={username} onChange={(e) => setUsername(e.target.value)} required />
        </div>
        <div>
          <label className="block text-xs text-[var(--muted-30)] mb-1">Nama Lengkap</label>
          <input className="input-ctrl" placeholder="Ni Putu Sari" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
        </div>
        <div>
          <label className="block text-xs text-[var(--muted-30)] mb-1">Role Akses</label>
          <select className="input-ctrl" value={role} onChange={(e) => setRole(e.target.value as 'CS' | 'ADMIN')}>
            <option value="CS">CS (Inbox, Broadcast, Laporan)</option>
            <option value="ADMIN">ADMIN (Akses Penuh)</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-[var(--muted-30)] mb-1">Password Awal (min. 8 karakter)</label>
          <input type="password" className="input-ctrl" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        {status && <div className="text-xs text-[var(--accent-10)] font-medium">{status}</div>}
        <button type="submit" className="btn-primary w-full">Tambah User</button>
      </form>
    </div>
  );
};
