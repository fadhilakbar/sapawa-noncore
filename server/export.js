import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');

export async function buildExcelReport({ institution, startDate, endDate, summary, rows, byKind }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SapaWA';
  wb.created = new Date();

  const wsSummary = wb.addWorksheet('Ringkasan');
  wsSummary.columns = [
    { header: 'Indikator', key: 'label', width: 32 },
    { header: 'Nilai', key: 'value', width: 22 }
  ];
  wsSummary.addRow({ label: 'Lembaga', value: institution });
  wsSummary.addRow({ label: 'Periode', value: `${startDate} s.d. ${endDate}` });
  wsSummary.addRow({ label: 'Total Terkirim (Sukses)', value: Number(summary?.total_sent || 0) });
  wsSummary.addRow({ label: 'Total Gagal Kirim', value: Number(summary?.total_failed || 0) });
  wsSummary.addRow({ label: 'Total Pesan Masuk', value: Number(summary?.total_in || 0) });
  wsSummary.addRow({ label: 'Broadcast Blast', value: Number(summary?.total_blast || 0) });
  wsSummary.addRow({ label: 'Kirim Manual / CS', value: Number(summary?.total_manual || 0) });

  wsSummary.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  wsSummary.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D8A5C' } };

  wsSummary.addRow({});
  const kindHeader = wsSummary.addRow({ label: 'Rekap Per Jenis Pesan', value: 'Sukses / Gagal' });
  kindHeader.font = { bold: true };
  for (const k of byKind || []) {
    wsSummary.addRow({ label: k.kind, value: `${k.ok_count} / ${k.fail_count}` });
  }

  const wsDetail = wb.addWorksheet('Rincian Pesan');
  wsDetail.columns = [
    { header: 'ID', key: 'id', width: 8 },
    { header: 'Waktu', key: 'created_at', width: 20 },
    { header: 'Nomor HP', key: 'phone', width: 18 },
    { header: 'Nama Kontak', key: 'member_name', width: 26 },
    { header: 'Arah', key: 'direction', width: 8 },
    { header: 'Jenis', key: 'kind', width: 18 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Isi Pesan', key: 'body', width: 55 }
  ];
  const hdr = wsDetail.getRow(1);
  hdr.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  hdr.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D8A5C' } };
  wsDetail.views = [{ state: 'frozen', ySplit: 1 }];

  for (const r of rows) {
    wsDetail.addRow({
      id: r.id,
      created_at: r.created_at,
      phone: r.phone,
      member_name: r.member_name || '-',
      direction: r.direction,
      kind: r.kind,
      status: r.status,
      body: r.body
    });
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function buildPdfReport({ institution, startDate, endDate, summary, rows }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(15).font('Helvetica-Bold').text(`LAPORAN AKTIVITAS WHATSAPP — ${institution}`);
    doc.fontSize(9).font('Helvetica').fillColor('#475569').text(`Periode: ${startDate} s.d. ${endDate} | Dicetak: ${new Date().toLocaleString('id-ID')}`);
    doc.moveDown(0.8);

    const kpiText = [
      `Terkirim: ${summary?.total_sent || 0}`,
      `Gagal: ${summary?.total_failed || 0}`,
      `Masuk: ${summary?.total_in || 0}`,
      `Broadcast: ${summary?.total_blast || 0}`,
      `Manual: ${summary?.total_manual || 0}`
    ].join('   |   ');
    doc.rect(36, doc.y, 770, 24).fill('#ecfdf5');
    doc.fillColor('#065f46').fontSize(9).font('Helvetica-Bold').text(kpiText, 44, doc.y + 7);
    doc.moveDown(1.4);

    const colX = [36, 130, 215, 330, 415, 480, 545];
    const colW = [92, 82, 112, 82, 62, 62, 260];
    const headers = ['Waktu', 'Nomor HP', 'Kontak', 'Jenis', 'Arah', 'Status', 'Isi Pesan'];

    const drawHeader = () => {
      const y = doc.y;
      doc.rect(36, y, 770, 20).fill('#0d8a5c');
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8);
      headers.forEach((h, i) => doc.text(h, colX[i] + 4, y + 6, { width: colW[i] - 6, ellipsis: true }));
      doc.y = y + 22;
    };

    drawHeader();
    doc.font('Helvetica').fontSize(8).fillColor('#0f172a');

    for (const r of rows.slice(0, 500)) {
      if (doc.y > 535) {
        doc.addPage();
        drawHeader();
        doc.font('Helvetica').fontSize(8).fillColor('#0f172a');
      }
      const y = doc.y;
      const vals = [
        String(r.created_at || ''),
        String(r.phone || ''),
        String(r.member_name || '-'),
        String(r.kind || ''),
        String(r.direction || ''),
        String(r.status || ''),
        String(r.body || '').replace(/\s+/g, ' ')
      ];
      vals.forEach((v, i) => doc.text(v, colX[i] + 4, y + 3, { width: colW[i] - 6, height: 14, ellipsis: true }));
      doc.moveTo(36, y + 18).lineTo(806, y + 18).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
      doc.y = y + 19;
    }

    doc.end();
  });
}

function cellText(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object') {
    if (Array.isArray(val.richText)) return val.richText.map((r) => r.text || '').join('').trim();
    if (val.text !== undefined) return String(val.text).trim();
    if (val.result !== undefined) return String(val.result).trim();
  }
  return String(val).trim();
}

export async function buildContactsTemplateXlsx() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Kontak');
  ws.columns = [
    { header: 'Nama', key: 'nama', width: 28 },
    { header: 'No HP', key: 'phone', width: 20, style: { numFmt: '@' } },
    { header: 'Catatan', key: 'notes', width: 28 }
  ];
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D8A5C' } };
  ws.addRow({ nama: 'Budi Santoso', phone: '081234567890', notes: 'Pelanggan' });
  ws.addRow({ nama: 'Siti Aminah', phone: '6285611223344', notes: 'VIP' });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function parseContactsXlsx(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];

  const rows = [];
  ws.eachRow((row, rowNumber) => {
    const c1 = cellText(row.getCell(1).value);
    const c2 = cellText(row.getCell(2).value);
    const c3 = cellText(row.getCell(3).value);
    if (!c1 && !c2) return;
    if (rowNumber === 1 && /nama|name|phone|hp|telp/i.test(`${c1} ${c2}`)) return;

    const firstIsPhone = /\d{7,}/.test(c1.replace(/\D/g, '')) && !/[a-zA-Z]/.test(c1);
    rows.push(firstIsPhone
      ? { phone: c1, nama: c2 || c1, notes: c3 }
      : { nama: c1, phone: c2 || c1, notes: c3 });
  });
  return rows;
}
