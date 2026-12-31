import React, { useEffect, useState } from 'react';
import { api } from '../api';

export const SettingsPage: React.FC = () => {
  const [form, setForm] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwdStatus, setPwdStatus] = useState<string | null>(null);

  useEffect(() => {
    api<Record<string, string>>('/api/settings').then(setForm).catch(() => {});
  }, []);

  const setVal = (k: string, v: string) => setForm((p) => ({ ...p, [k]: v }));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    await api('/api/settings', { method: 'PUT', body: JSON.stringify(form) });
    setStatus('Pengaturan tersimpan.');
  };

  return (
    <div className="space-y-6 w-full">
      <form onSubmit={handleSave} className="space-y-5">
        <section className="panel p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold">Identitas Pengirim</h2>
            <p className="text-xs text-[var(--muted-30)] mt-0.5">Nama yang ditampilkan di header aplikasi dan laporan PDF/Excel.</p>
          </div>
          <div className="max-w-md">
            <label className="block text-xs text-[var(--muted-30)] mb-1">Nama Instansi / Brand</label>
            <input className="input-ctrl" value={form.institution_name || ''} onChange={(e) => setVal('institution_name', e.target.value)} />
          </div>
        </section>

        <section className="panel p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold">Mesin Anti-Blok Meta (Human Simulation &amp; Proteksi)</h2>
            <p className="text-xs text-[var(--muted-30)] mt-0.5">Mendukung spintax <code className="font-mono-num">{'{Halo|Selamat pagi|Salam}'}</code> pada pesan broadcast untuk variasi otomatis.</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs text-[var(--muted-30)] mb-1">Jeda Min (ms)</label>
              <input type="number" className="input-ctrl font-mono-num" value={form.antiban_min_delay_ms || '4000'} onChange={(e) => setVal('antiban_min_delay_ms', e.target.value)} />
            </div>
            <div>
              <label className="block text-xs text-[var(--muted-30)] mb-1">Jeda Maks (ms)</label>
              <input type="number" className="input-ctrl font-mono-num" value={form.antiban_max_delay_ms || '9000'} onChange={(e) => setVal('antiban_max_delay_ms', e.target.value)} />
            </div>
            <div>
              <label className="block text-xs text-[var(--muted-30)] mb-1">Batas / Jam</label>
              <input type="number" className="input-ctrl font-mono-num" value={form.antiban_hourly_limit || '60'} onChange={(e) => setVal('antiban_hourly_limit', e.target.value)} />
            </div>
            <div>
              <label className="block text-xs text-[var(--muted-30)] mb-1">Batas / Hari</label>
              <input type="number" className="input-ctrl font-mono-num" value={form.antiban_daily_limit || '350'} onChange={(e) => setVal('antiban_daily_limit', e.target.value)} />
            </div>
            <div>
              <label className="block text-xs text-[var(--muted-30)] mb-1">Jeda Tiap N Pesan</label>
              <input type="number" className="input-ctrl font-mono-num" value={form.antiban_batch_size || '20'} onChange={(e) => setVal('antiban_batch_size', e.target.value)} />
            </div>
            <div>
              <label className="block text-xs text-[var(--muted-30)] mb-1">Durasi Jeda Batch (ms)</label>
              <input type="number" className="input-ctrl font-mono-num" value={form.antiban_batch_pause_ms || '45000'} onChange={(e) => setVal('antiban_batch_pause_ms', e.target.value)} />
            </div>
            <div>
              <label className="block text-xs text-[var(--muted-30)] mb-1">Jam Mulai Kirim (0-23)</label>
              <input type="number" min="0" max="23" className="input-ctrl font-mono-num" value={form.antiban_start_hour || '7'} onChange={(e) => setVal('antiban_start_hour', e.target.value)} />
            </div>
            <div>
              <label className="block text-xs text-[var(--muted-30)] mb-1">Jam Selesai Kirim (0-23)</label>
              <input type="number" min="0" max="23" className="input-ctrl font-mono-num" value={form.antiban_end_hour || '21'} onChange={(e) => setVal('antiban_end_hour', e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div className="flex items-center justify-between gap-4 p-3 rounded-lg bg-[var(--surface-30)]">
              <div>
                <div className="text-sm font-medium">Simulasi Mengetik (Typing)</div>
                <div className="text-xs text-[var(--muted-30)]">Kirim status mengetik 1–3 dtk sebelum kirim pesan</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={form.antiban_typing_sim !== 'false'}
                data-checked={form.antiban_typing_sim !== 'false' ? 'true' : 'false'}
                onClick={() => setVal('antiban_typing_sim', form.antiban_typing_sim === 'false' ? 'true' : 'false')}
                className="switch-ctrl"
              />
            </div>
            <div className="flex items-center justify-between gap-4 p-3 rounded-lg bg-[var(--surface-30)]">
              <div>
                <div className="text-sm font-medium">Validasi Nomor Aktif WA</div>
                <div className="text-xs text-[var(--muted-30)]">Lewati nomor mati/non-WA agar tidak terdeteksi spam</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={form.antiban_check_jid !== 'false'}
                data-checked={form.antiban_check_jid !== 'false' ? 'true' : 'false'}
                onClick={() => setVal('antiban_check_jid', form.antiban_check_jid === 'false' ? 'true' : 'false')}
                className="switch-ctrl"
              />
            </div>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-[var(--muted-30)]">{status}</span>
          <button type="submit" className="btn-primary">Simpan Pengaturan</button>
        </div>
      </form>

      <section className="panel p-5 space-y-4">
        <h2 className="text-base font-semibold">Keamanan Akun Admin</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[var(--muted-30)] mb-1">Password Saat Ini</label>
            <input type="password" className="input-ctrl" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
          </div>
          <div>
            <label className="block text-xs text-[var(--muted-30)] mb-1">Password Baru (min. 8 karakter)</label>
            <input type="password" className="input-ctrl" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </div>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-[var(--muted-30)]">{pwdStatus}</span>
          <button
            type="button"
            className="btn-ghost"
            onClick={async () => {
              setPwdStatus(null);
              try {
                await api('/api/auth/change-password', {
                  method: 'POST',
                  body: JSON.stringify({ currentPassword, newPassword })
                });
                setCurrentPassword('');
                setNewPassword('');
                setPwdStatus('Password admin berhasil diperbarui.');
              } catch (err: any) {
                setPwdStatus(err.message);
              }
            }}
          >
            Ubah Password
          </button>
        </div>
      </section>
    </div>
  );
};
