import React from 'react';

export type Column<T> = {
  key: string;
  header: string;
  align?: 'left' | 'right';
  className?: string;
  render: (row: T) => React.ReactNode;
};

type DataTableProps<T> = {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  loading?: boolean;
  emptyText?: string;
  selectable?: boolean;
  selectedKeys?: Record<string | number, boolean>;
  isRowSelectable?: (row: T) => boolean;
  onToggleRow?: (row: T, checked: boolean) => void;
  onToggleAll?: (checked: boolean) => void;
  onRowClick?: (row: T) => void;
  activeKey?: string | number | null;
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onLimitChange?: (limit: number) => void;
  maxHeightClass?: string;
};

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  emptyText = 'Tidak ada data.',
  selectable = false,
  selectedKeys = {},
  isRowSelectable,
  onToggleRow,
  onToggleAll,
  onRowClick,
  activeKey,
  page,
  limit,
  total,
  totalPages,
  onPageChange,
  onLimitChange,
  maxHeightClass = 'max-h-[30rem]'
}: DataTableProps<T>) {
  const selectableRows = isRowSelectable ? rows.filter(isRowSelectable) : rows;
  const allChecked = selectableRows.length > 0 && selectableRows.every((r) => selectedKeys[rowKey(r)]);
  const colSpan = columns.length + (selectable ? 1 : 0);
  const startIdx = total === 0 ? 0 : (page - 1) * limit + 1;
  const endIdx = Math.min(page * limit, total);

  return (
    <div className="space-y-2.5">
      <div className={`border border-[var(--border-30)] rounded-lg overflow-auto ${maxHeightClass}`}>
        <table className="w-full text-xs sm:text-sm">
          <thead className="bg-[var(--surface-30)] text-xs uppercase text-[var(--muted-30)] sticky top-0 z-[1]">
            <tr>
              {selectable && (
                <th className="p-2.5 text-left w-10">
                  <input
                    type="checkbox"
                    checked={allChecked}
                    onChange={(e) => onToggleAll?.(e.target.checked)}
                  />
                </th>
              )}
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={`p-2.5 ${c.align === 'right' ? 'text-right' : 'text-left'} ${c.className || ''}`}
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={colSpan} className="p-6 text-center text-[var(--muted-30)]">
                  Memuat data...
                </td>
              </tr>
            )}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={colSpan} className="p-6 text-center text-[var(--muted-30)]">
                  {emptyText}
                </td>
              </tr>
            )}
            {!loading && rows.map((row) => {
              const key = rowKey(row);
              const canSelect = isRowSelectable ? isRowSelectable(row) : true;
              const isActive = activeKey !== undefined && activeKey !== null && activeKey === key;
              return (
                <tr
                  key={key}
                  onClick={() => onRowClick?.(row)}
                  className={`border-t border-[var(--border-30)] ${onRowClick ? 'cursor-pointer' : ''} ${
                    isActive ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--surface-30)]'
                  }`}
                >
                  {selectable && (
                    <td className="p-2.5" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        disabled={!canSelect}
                        checked={Boolean(selectedKeys[key]) && canSelect}
                        onChange={(e) => onToggleRow?.(row, e.target.checked)}
                      />
                    </td>
                  )}
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      className={`p-2.5 ${c.align === 'right' ? 'text-right' : 'text-left'} ${c.className || ''}`}
                    >
                      {c.render(row)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-30)]">
        <div className="font-mono-num">
          Menampilkan {startIdx}–{endIdx} dari {total} data
        </div>
        <div className="flex items-center gap-2">
          {onLimitChange && (
            <select
              value={limit}
              onChange={(e) => onLimitChange(Number(e.target.value))}
              className="input-ctrl text-xs py-1 px-2 w-24 font-mono-num"
            >
              <option value={15}>15 / hal</option>
              <option value={25}>25 / hal</option>
              <option value={50}>50 / hal</option>
              <option value={100}>100 / hal</option>
            </select>
          )}
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="btn-ghost text-xs py-1 px-2.5"
          >
            Prev
          </button>
          <span className="font-mono-num">
            {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className="btn-ghost text-xs py-1 px-2.5"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
