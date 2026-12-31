import React from 'react';
import { IconSapaLogo } from '../icons';

type Props = {
  senderName: string;
  text: string;
  timeLabel?: string;
  attachmentName?: string | null;
  attachmentPreviewUrl?: string | null;
};

function renderFormattedLine(line: string, isLast: boolean) {
  const parts = line.split(/(\*[^*]+\*|_[^_]+_|`[^`]+`)/g);
  return (
    <>
      {parts.map((part, idx) => {
        if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
          return <strong key={idx} className="font-semibold">{part.slice(1, -1)}</strong>;
        }
        if (part.startsWith('_') && part.endsWith('_') && part.length > 2) {
          return <em key={idx}>{part.slice(1, -1)}</em>;
        }
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
          return <code key={idx} className="font-mono-num text-[12px] px-1 py-0.5 rounded bg-black/5">{part.slice(1, -1)}</code>;
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
      {!isLast && '\n'}
    </>
  );
}

export const WhatsAppPreview: React.FC<Props> = ({ senderName, text, timeLabel = '08:00', attachmentName, attachmentPreviewUrl }) => {
  const hasText = Boolean(text && text.trim());
  const lines = (hasText ? text : (attachmentName ? '' : 'Ketik pesan untuk melihat pratinjau...')).split('\n');

  return (
    <div className="rounded-xl overflow-hidden border border-[var(--border-30)] shadow-sm">
      <div
        className="px-3.5 py-2.5 flex items-center gap-2.5 text-white"
        style={{ background: 'oklch(0.32 0.065 162)' }}
      >
        <IconSapaLogo className="w-7 h-7 text-[oklch(0.65_0.14_158)] shrink-0" />
        <div className="min-w-0">
          <div className="text-xs font-semibold truncate">{senderName || 'SapaWA'}</div>
          <div className="text-[10px] text-white/75">Online</div>
        </div>
      </div>

      <div
        className="p-4 min-h-[190px] flex flex-col justify-end"
        style={{
          backgroundColor: 'light-dark(oklch(0.935 0.015 95), oklch(0.16 0.012 220))',
          backgroundImage: 'radial-gradient(oklch(0.5 0.02 160 / 0.08) 1px, transparent 1px)',
          backgroundSize: '14px 14px'
        }}
      >
        <div
          className="ml-auto max-w-[92%] rounded-xl rounded-tr-xs px-3 py-2.5 text-[13px] leading-relaxed shadow-sm border border-[var(--border-30)] space-y-2"
          style={{ background: 'light-dark(oklch(0.93 0.055 150), oklch(0.26 0.055 158))' }}
        >
          {attachmentPreviewUrl ? (
            <img src={attachmentPreviewUrl} alt={attachmentName || 'Lampiran'} className="rounded-lg max-h-44 w-full object-cover" />
          ) : attachmentName ? (
            <div className="p-2.5 rounded-lg bg-black/5 text-xs font-mono-num flex items-center gap-2">
              <span className="font-semibold uppercase text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-10)] text-white">
                {attachmentName.split('.').pop() || 'FILE'}
              </span>
              <span className="truncate">{attachmentName}</span>
            </div>
          ) : null}

          {(hasText || !attachmentName) && (
            <div className="whitespace-pre-wrap break-words">
              {lines.map((line, i) => (
                <React.Fragment key={i}>
                  {renderFormattedLine(line, i === lines.length - 1)}
                </React.Fragment>
              ))}
            </div>
          )}

          <div className="flex items-center justify-end gap-1 text-[10px] font-mono-num text-[var(--muted-30)]">
            <span>{timeLabel}</span>
            <svg viewBox="0 0 16 11" className="w-3.5 h-2.5 text-[var(--accent-10)]" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <path d="m1 5.5 3 3L10.5 2M5.5 5.5l3 3L15 2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
};
