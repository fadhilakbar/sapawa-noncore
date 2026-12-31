import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { DataTable, Column } from '../components/DataTable';

type LogRow = { id: number; phone: string; member_name: string; direction: string; kind: string; body: string; status: string; error_message: string | null; created_at: string };
type SysLogRow = { id: number; level: string; module: string; message: string; created_at: string };
type PageRes<T> = { rows: T[]; total: number; page: number; limit: number; totalPages: number };

export const LogsPage: React.FC = () => {
  const [tab, setTab] = useState<'messages' | 'system'>('messages');
  const [kind, setKind] = useState('ALL');
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<any[]>([]);
  const [pg, setPg] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(false);

  const load = async (nextPage = pg.page, nextLimit = pg.limit) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        tab,
        page: String(nextPage),
        limit: String(nextLimit),
        kind,
        level: levelFilter,
        search
      });
      const res = await api<PageRes<any>>(`/api/logs?${qs.toString()}`);
      setRows(res.rows);
      setPg({ page: res.page, limit: res.limit, total: res.total, totalPages: res.totalPages });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(1, pg.limit);
  }, [tab, kind, levelFilter]);

  const clearSystemLogs = async () => {
    await api('/api/system-logs', { method: 'DELETE' });
    load(1, pg.limit);
  };

  const msgCols: Column<LogRow>[] = [
    { key: 'time', header: 'Waktu', render: (m) => <span className="font-mono-num text-xs text-[var(--muted-30)] whitespace-nowrap">{m.created_at}</span> },
    { key: 'dir', header: 'Arah', render: (m) => <span className="font-mono-num text-xs">{m.direction}</span> },
    { key: 'kind', header: 'Jenis', render: (m) => <span className="font-mono-num text-xs">{m.kind}</span> },
    {
      key: 'target',
      header: 'Nomor / Nama',
      render: (m) => (
        <div>
          <div className="font-medium text-xs">{m.member_name || '-'}</div>
          <div className="font-mono-num text-[11px] text-[var(--muted-30)]">{m.phone}</div>
        </div>
      )
    },
    { key: 'body', header: 'Pesan', render: (m) => <div className="text-xs max-w-md truncate">{m.body}</div> },
    {
      key: 'status',
      header: 'Status',
      render: (m) => (
        <span className={`font-mono-num text-xs font-semibold ${m.status === 'FAILED' ? 'text-[var(--danger-10)]' : 'text-[var(--accent-10)]'}`}>
          {m.status}
        </span>
      )
    }
  ];

  const sysCols: Column<SysLogRow>[] = [
    { key: 'time', header: 'Waktu', render: (s) => <span className="font-mono-num text-xs text-[var(--muted-30)] whitespace-nowrap">{s.created_at}</span> },
    {
      key: 'level',
      header: 'Level',
      render: (s) => (
        <span className={`font-mono-num text-xs font-semibold ${s.level === 'ERROR' ? 'text-[var(--danger-10)]' : s.level === 'WARN' ? 'text-[var(--warn-10)]' : 'text-[var(--accent-10)]'}`}>
          {s.level}
        </span>
      )
    },
    { key: 'mod', header: 'Modul', render: (s) => <span className="font-mono-num text-xs">{s.module}</span> },
    { key: 'msg', header: 'Pesan', render: (s) => <div className="text-xs break-words">{s.message}</div> }
  ];

  return (
    <div className="panel p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setTab('messages')} className={tab === 'messages' ? 'btn-primary text-xs' : 'btn-ghost text-xs'}>
            Riwayat Pesan
          </button>
          <button type="button" onClick={() => setTab('system')} className={tab === 'system' ? 'btn-primary text-xs' : 'btn-ghost text-xs'}>
            System Logs
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            placeholder="Cari..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load(1, pg.limit)}
            className="input-ctrl w-44 text-xs"
          />
          {tab === 'messages' && (
            <select value={kind} onChange={(e) => setKind(e.target.value)} className="input-ctrl w-40 text-xs">
              <option value="ALL">Semua Jenis</option>
              <option value="BLAST">Broadcast</option>
              <option value="MANUAL">Kirim Manual</option>
              <option value="INCOMING">Pesan Masuk</option>
            </select>
          )}
          {tab === 'system' && (
            <>
              <select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} className="input-ctrl w-32 text-xs">
                <option value="ALL">Semua Level</option>
                <option value="INFO">INFO</option>
                <option value="WARN">WARN</option>
                <option value="ERROR">ERROR</option>
              </select>
              <button type="button" onClick={clearSystemLogs} className="btn-danger-ghost text-xs">Bersihkan</button>
            </>
          )}
          <button type="button" onClick={() => load(1, pg.limit)} className="btn-ghost text-xs">Refresh</button>
        </div>
      </div>

      <DataTable
        columns={tab === 'messages' ? msgCols : sysCols}
        rows={rows}
        rowKey={(r) => r.id}
        loading={loading}
        emptyText="Belum ada data log."
        page={pg.page}
        limit={pg.limit}
        total={pg.total}
        totalPages={pg.totalPages}
        onPageChange={(p) => load(p, pg.limit)}
        onLimitChange={(l) => load(1, l)}
      />
    </div>
  );
};
