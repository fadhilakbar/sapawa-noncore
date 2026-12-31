import React, { useEffect, useState } from 'react';
import { api, getToken } from '../api';

type ReportData = {
  startDate: string;
  endDate: string;
  summary: {
    total_sent: number;
    total_failed: number;
    total_in: number;
    total_blast: number;
    total_manual: number;
  };
  daily: { tgl: string; sent: number; failed: number; incoming: number }[];
  byKind: { kind: string; ok_count: number; fail_count: number }[];
};

export const ReportsPage: React.FC = () => {
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 13 * 86400_000).toISOString().slice(0, 10);
  const [startDate, setStartDate] = useState(weekAgo);
  const [endDate, setEndDate] = useState(today);
  const [data, setData] = useState<ReportData | null>(null);

  const load = async () => {
    const res = await api<ReportData>(`/api/reports?startDate=${startDate}&endDate=${endDate}`);
    setData(res);
  };

  useEffect(() => {
    load();
  }, [startDate, endDate]);

  const handleExport = async (format: 'xlsx' | 'pdf') => {
    const token = getToken();
    const res = await fetch(`/api/reports/export?format=${format}&startDate=${startDate}&endDate=${endDate}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sapawa-report-${startDate}-sd-${endDate}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const s = data?.summary;
  const totalOut = (s?.total_sent || 0) + (s?.total_failed || 0);
  const successRate = totalOut > 0 ? Math.round(((s?.total_sent || 0) / totalOut) * 100) : 100;
  const maxDaily = Math.max(1, ...(data?.daily || []).map((d) => Math.max(d.sent + d.failed, d.incoming)));

  return (
    <div className="space-y-6">
      <div className="panel p-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs text-[var(--muted-30)] mb-1">Dari Tanggal</label>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="input-ctrl font-mono-num text-xs w-40" />
          </div>
          <div>
            <label className="block text-xs text-[var(--muted-30)] mb-1">Sampai Tanggal</label>
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="input-ctrl font-mono-num text-xs w-40" />
          </div>
          <button type="button" onClick={load} className="btn-ghost text-xs">Muat Ulang</button>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => handleExport('xlsx')} className="btn-primary text-xs">Export Excel (.xlsx)</button>
          <button type="button" onClick={() => handleExport('pdf')} className="btn-ghost text-xs">Export PDF (.pdf)</button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="panel p-4">
          <div className="text-xs text-[var(--muted-30)]">Total Terkirim</div>
          <div className="mt-1.5 text-2xl font-bold font-mono-num">{s?.total_sent ?? 0}</div>
          <div className="mt-1 text-[11px] text-[var(--accent-10)] font-mono-num">Sukses {successRate}%</div>
        </div>
        <div className="panel p-4">
          <div className="text-xs text-[var(--muted-30)]">Broadcast Blast</div>
          <div className="mt-1.5 text-2xl font-bold font-mono-num">{s?.total_blast ?? 0}</div>
          <div className="mt-1 text-[11px] text-[var(--muted-30)]">Terkirim massal</div>
        </div>
        <div className="panel p-4">
          <div className="text-xs text-[var(--muted-30)]">Kirim Manual / CS</div>
          <div className="mt-1.5 text-2xl font-bold font-mono-num">{s?.total_manual ?? 0}</div>
          <div className="mt-1 text-[11px] text-[var(--muted-30)]">Masuk: {s?.total_in ?? 0}</div>
        </div>
        <div className="panel p-4">
          <div className="text-xs text-[var(--muted-30)]">Gagal Kirim</div>
          <div className="mt-1.5 text-2xl font-bold font-mono-num text-[var(--danger-10)]">{s?.total_failed ?? 0}</div>
          <div className="mt-1 text-[11px] text-[var(--muted-30)]">Pada rentang ini</div>
        </div>
      </div>

      <section className="panel p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Grafik Trafik Harian</h2>
          <div className="flex items-center gap-4 text-xs text-[var(--muted-30)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[var(--accent-10)] inline-block" /> Keluar
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[var(--border-30)] inline-block" /> Masuk
            </span>
          </div>
        </div>

        {(data?.daily || []).length === 0 ? (
          <div className="py-10 text-center text-sm text-[var(--muted-30)]">Belum ada data transaksi pesan pada rentang tanggal ini.</div>
        ) : (
          <div className="overflow-x-auto">
            <div className="flex items-end gap-3 h-44 pt-4 min-w-[420px]">
              {(data?.daily || []).map((d) => {
                const outH = Math.max(4, Math.round(((d.sent + d.failed) / maxDaily) * 120));
                const inH = Math.max(4, Math.round((d.incoming / maxDaily) * 120));
                return (
                  <div key={d.tgl} className="flex-1 min-w-[36px] flex flex-col items-center gap-1.5">
                    <div className="flex items-end gap-1 h-[124px]">
                      <div
                        className="w-3.5 rounded-t-sm bg-[var(--accent-10)]"
                        style={{ height: `${outH}px` }}
                        title={`${d.tgl} Keluar: ${d.sent} sukses, ${d.failed} gagal`}
                      />
                      <div
                        className="w-3.5 rounded-t-sm bg-[var(--border-30)]"
                        style={{ height: `${inH}px` }}
                        title={`${d.tgl} Masuk: ${d.incoming}`}
                      />
                    </div>
                    <div className="text-[10px] font-mono-num text-[var(--muted-30)]">{d.tgl.slice(5)}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <section className="panel p-5 space-y-3">
        <h2 className="text-base font-semibold">Rekap per Jenis Pesan</h2>
        <div className="border border-[var(--border-30)] rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-[var(--surface-30)] text-xs uppercase text-[var(--muted-30)]">
              <tr>
                <th className="p-2.5 text-left">Jenis</th>
                <th className="p-2.5 text-right">Sukses</th>
                <th className="p-2.5 text-right">Gagal</th>
              </tr>
            </thead>
            <tbody>
              {(data?.byKind || []).length === 0 && (
                <tr><td colSpan={3} className="p-5 text-center text-xs text-[var(--muted-30)]">Belum ada data.</td></tr>
              )}
              {(data?.byKind || []).map((r) => (
                <tr key={r.kind} className="border-t border-[var(--border-30)]">
                  <td className="p-2.5 font-mono-num text-xs">{r.kind}</td>
                  <td className="p-2.5 text-right font-mono-num">{r.ok_count}</td>
                  <td className="p-2.5 text-right font-mono-num text-[var(--danger-10)]">{r.fail_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
