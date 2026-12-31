import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { IconInbox, IconSend, IconSliders, IconUsers } from '../icons';

type OverviewData = {
  wa: { status: string; qrDataUrl: string | null; user: { id: string; name: string } | null; error?: string | null; queueLength: number };
  stats: { sentToday: number; failedToday: number; inboxToday: number; contactsCount: number; groupsCount: number };
  institutionName: string;
};

export const OverviewPage: React.FC = () => {
  const [data, setData] = useState<OverviewData | null>(null);
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async (silent = false) => {
    try {
      const res = await api<OverviewData>('/api/overview', { silent });
      setData(res);
    } catch {
    }
  };

  useEffect(() => {
    load(false);
    const timer = setInterval(() => load(true), 4000);
    return () => clearInterval(timer);
  }, []);

  const handleConnect = async () => {
    await api('/api/wa/connect', { method: 'POST' });
    load();
  };

  const handleLogout = async () => {
    await api('/api/wa/logout', { method: 'POST' });
    load();
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setNotice(null);
    try {
      await api('/api/wa/send', { method: 'POST', body: JSON.stringify({ phone, message }) });
      setMessage('');
      setNotice('Pesan masuk antrean pengiriman.');
      load();
    } catch (err: any) {
      setNotice(err.message);
    } finally {
      setSending(false);
    }
  };

  const wa = data?.wa;
  const stats = data?.stats;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="panel p-4 flex items-start justify-between">
          <div>
            <div className="text-xs text-[var(--muted-30)]">Terkirim Hari Ini</div>
            <div className="mt-1.5 text-2xl font-bold font-mono-num">{stats?.sentToday ?? 0}</div>
            <div className="mt-1 text-[11px] text-[var(--muted-30)]">Antrean: {wa?.queueLength ?? 0}</div>
          </div>
          <div className="p-2 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-10)]">
            <IconSend className="w-4 h-4" />
          </div>
        </div>

        <div className="panel p-4 flex items-start justify-between">
          <div>
            <div className="text-xs text-[var(--muted-30)]">Pesan Masuk</div>
            <div className="mt-1.5 text-2xl font-bold font-mono-num">{stats?.inboxToday ?? 0}</div>
            <div className="mt-1 text-[11px] text-[var(--muted-30)]">Inbox kontak</div>
          </div>
          <div className="p-2 rounded-lg bg-[var(--surface-30)] text-[var(--text-30)]">
            <IconInbox className="w-4 h-4" />
          </div>
        </div>

        <div className="panel p-4 flex items-start justify-between">
          <div>
            <div className="text-xs text-[var(--muted-30)]">Kontak Tersimpan</div>
            <div className="mt-1.5 text-2xl font-bold font-mono-num">{stats?.contactsCount ?? 0}</div>
            <div className="mt-1 text-[11px] text-[var(--muted-30)]">{stats?.groupsCount ?? 0} grup aktif</div>
          </div>
          <div className="p-2 rounded-lg bg-[var(--surface-30)] text-[var(--text-30)]">
            <IconUsers className="w-4 h-4" />
          </div>
        </div>

        <div className="panel p-4 flex items-start justify-between">
          <div>
            <div className="text-xs text-[var(--muted-30)]">Gagal Kirim</div>
            <div className="mt-1.5 text-2xl font-bold font-mono-num text-[var(--danger-10)]">{stats?.failedToday ?? 0}</div>
            <div className="mt-1 text-[11px] text-[var(--muted-30)]">Hari ini</div>
          </div>
          <div className="p-2 rounded-lg bg-[var(--surface-30)] text-[var(--muted-30)]">
            <IconSliders className="w-4 h-4" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="panel-elevated p-5 lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold">Perangkat WhatsApp</h2>
              <p className="text-xs text-[var(--muted-30)]">Sesi Baileys persisten</p>
            </div>
            <span className={`text-xs font-mono-num font-semibold ${wa?.status === 'CONNECTED' ? 'text-[var(--accent-10)]' : 'text-[var(--warn-10)]'}`}>
              {wa?.status || '...'}
            </span>
          </div>

          {wa?.status === 'CONNECTED' && (
            <div className="p-4 rounded-lg bg-[var(--accent-soft)] border border-[var(--border-30)] space-y-1">
              <div className="text-sm font-semibold">{wa.user?.name || 'WhatsApp Aktif'}</div>
              <div className="text-xs font-mono-num text-[var(--muted-30)]">{wa.user?.id}</div>
            </div>
          )}

          {wa?.status === 'QR' && wa.qrDataUrl && (
            <div className="flex flex-col items-center gap-3 p-4 rounded-lg bg-[var(--surface-30)] border border-[var(--border-30)]">
              <img src={wa.qrDataUrl} alt="QR WhatsApp" className="w-52 h-52 rounded-lg bg-white p-2" />
              <p className="text-xs text-[var(--muted-30)] text-center">Buka WhatsApp di HP, pilih Perangkat Tertaut, lalu scan kode QR di atas.</p>
            </div>
          )}

          {wa?.status !== 'CONNECTED' && wa?.status !== 'QR' && (
            <div className="p-4 rounded-lg bg-[var(--surface-30)] border border-[var(--border-30)] space-y-2 text-xs text-[var(--muted-30)]">
              <div className="font-semibold text-[var(--text-30)]">Langkah Pairing Perangkat:</div>
              <div>1. Klik tombol Hubungkan WhatsApp di bawah.</div>
              <div>2. Scan kode QR dari aplikasi WhatsApp HP.</div>
              <div>3. Sesi otomatis tersimpan untuk restart berikutnya.</div>
              {wa?.error && <div className="pt-1 font-medium text-[var(--danger-10)]">{wa.error}</div>}
            </div>
          )}

          {wa?.status !== 'CONNECTED' && (
            <details className="rounded-lg border border-[var(--border-30)] bg-[var(--surface-30)] text-xs text-[var(--muted-30)]">
              <summary className="px-3.5 py-2.5 font-semibold text-[var(--text-30)] cursor-pointer select-none">
                Panduan WA Business &amp; Centang Biru (Meta Verified)
              </summary>
              <div className="px-3.5 pb-3.5 pt-1 space-y-2 border-t border-[var(--border-30)] leading-relaxed">
                <div>1. Gunakan <strong>WhatsApp Business App</strong> di HP dengan nomor khusus bisnis (sudah dipakai minimal 1–2 minggu / warm-up).</div>
                <div>2. Lengkapi profil bisnis: nama resmi, kategori, foto logo, alamat, jam operasional, deskripsi, dan email/website.</div>
                <div>3. Aktifkan verifikasi 2 langkah (2FA) dan siapkan dokumen usaha (NIB/NPWP/KTP pemilik sesuai nama akun).</div>
                <div>4. Di WA Business buka <strong>Pengaturan → Meta Verified</strong>, pilih paket bisnis, lalu ikuti verifikasi identitas hingga centang biru aktif.</div>
                <div>5. Setelah aktif dan profil stabil, baru scan QR di atas untuk menautkan ke SapaWA.</div>
                <div className="pt-1.5 text-[11px] text-[var(--warn-10)]">
                  Catatan: Centang biru meningkatkan kepercayaan pelanggan, tapi tidak membuat nomor kebal blokir. Hindari spam ke nomor yang belum mengenal bisnis Anda dan tetap aktifkan jeda anti-ban di menu Pengaturan.
                </div>
              </div>
            </details>
          )}

          <div>
            {wa?.status === 'CONNECTED' ? (
              <button type="button" onClick={handleLogout} className="btn-ghost w-full">Putuskan Sesi Perangkat</button>
            ) : (
              <button type="button" onClick={handleConnect} className="btn-primary w-full">Hubungkan WhatsApp</button>
            )}
          </div>
        </section>

        <section className="lg:col-span-7 space-y-5">
          <form onSubmit={handleSend} className="panel p-5 space-y-3">
            <h2 className="text-base font-semibold">Kirim Pesan Cepat</h2>
            <div className="space-y-3">
              <input
                type="text"
                placeholder="Nomor HP tujuan (contoh: 081234567890)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="input-ctrl font-mono-num"
                required
              />
              <textarea
                rows={4}
                placeholder="Tulis isi pesan WhatsApp..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="input-ctrl"
                required
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-[var(--muted-30)]">{notice || 'Masuk antrean jeda anti-ban otomatis.'}</span>
              <button type="submit" disabled={sending} className="btn-primary shrink-0">
                <IconSend className="w-4 h-4" />
                <span>{sending ? 'Mengirim...' : 'Kirim Pesan'}</span>
              </button>
            </div>
          </form>

          <div className="panel p-5 space-y-2 text-xs text-[var(--muted-30)]">
            <div className="text-sm font-semibold text-[var(--text-30)]">Tips Broadcast Aman</div>
            <div>• Gunakan spintax <code className="font-mono-num">{'{Halo|Selamat pagi|Salam}'}</code> agar isi pesan bervariasi.</div>
            <div>• Gunakan <code className="font-mono-num">{'{nama}'}</code> untuk personalisasi nama penerima dari Kontak atau Grup.</div>
            <div>• Lampirkan gambar, PDF, DOCX, XLSX, atau PPTX langsung dari halaman Broadcast (maks. 15 MB).</div>
          </div>
        </section>
      </div>
    </div>
  );
};
