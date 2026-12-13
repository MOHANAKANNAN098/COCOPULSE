import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { HarvestingSession, ReportData, User } from '../types/index.ts';

export function formatINR(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: num % 1 === 0 ? 0 : 2,
  }).format(num);
}

export function formatNumber(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '0';
  return new Intl.NumberFormat('en-IN').format(num);
}

export function formatDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return isoDate;
  const dateObj = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(dateObj.getTime())) return isoDate;
  return dateObj.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function getTodayInputDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildReceiptDoc(session: HarvestingSession, broker: User | null): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header band
  doc.setFillColor(20, 61, 43);
  doc.rect(0, 0, pageWidth, 96, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('COCOPULSE', 44, 44);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(187, 247, 208);
  doc.text('Smart Counting. Transparent Harvesting.', 44, 62);
  doc.text(broker?.business_name || 'COCOPULSE Trading Co.', 44, 78);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('DIGITAL HARVEST RECEIPT', pageWidth - 44, 44, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Receipt: ${session.receipt_number || 'PENDING'}`, pageWidth - 44, 62, { align: 'right' });
  doc.text(`Session: ${session.session_code}`, pageWidth - 44, 78, { align: 'right' });

  // Farmer & Harvest metadata
  doc.setTextColor(15, 31, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Farmer Details', 44, 130);
  doc.text('Harvest Summary', pageWidth / 2 + 12, 130);

  doc.setDrawColor(226, 232, 228);
  doc.line(44, 138, pageWidth - 44, 138);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const leftLines = [
    `Farmer Name: ${session.farmer_name || '—'}`,
    `Farmer ID: ${session.farmer_code || '—'}`,
    `Mobile: ${session.mobile || '—'}`,
    `Location: ${[session.farm_name, session.village, session.district].filter(Boolean).join(', ') || '—'}`,
  ];
  leftLines.forEach((line, i) => doc.text(line, 44, 158 + i * 18));

  const rightLines = [
    `Collection Date: ${formatDate(session.collection_date)}`,
    `Session Status: ${session.session_status}`,
    `Payment Status: ${session.payment_status}`,
    `Count Record: ${session.manually_corrected ? 'Manually Verified / Adjusted' : 'Direct / AI Count'}`,
  ];
  rightLines.forEach((line, i) => doc.text(line, pageWidth / 2 + 12, 158 + i * 18));

  // Breakdown Table
  autoTable(doc, {
    startY: 245,
    margin: { left: 44, right: 44 },
    head: [['Description', 'Quantity', 'Rate / Coconut', 'Total Amount (INR)']],
    body: [
      [
        'Confirmed Coconut Harvest Collection',
        `${formatNumber(session.coconut_count)} coconuts`,
        `Rs. ${Number(session.rate_per_coconut).toFixed(2)}`,
        `Rs. ${Number(session.total_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`,
      ],
    ],
    headStyles: { fillColor: [20, 61, 43], textColor: [255, 255, 255], fontStyle: 'bold' },
    styles: { fontSize: 10, cellPadding: 10 },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 330;

  // Payment Summary Box
  autoTable(doc, {
    startY: finalY + 20,
    margin: { left: pageWidth / 2 - 20, right: 44 },
    theme: 'plain',
    body: [
      ['Total Harvest Value', `Rs. ${Number(session.total_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`],
      ['Total Amount Paid', `Rs. ${Number(session.paid_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`],
      ['Outstanding Balance', `Rs. ${Number(session.outstanding_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`],
    ],
    styles: { fontSize: 10.5, cellPadding: 6 },
    columnStyles: {
      0: { fontStyle: 'bold', textColor: [71, 85, 78] },
      1: { halign: 'right', fontStyle: 'bold', textColor: [15, 31, 23] },
    },
  });

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 108);
  doc.text(
    'Generated digitally by COCOPULSE Harvest Management Platform. Rate locked to session date.',
    44,
    doc.internal.pageSize.getHeight() - 40,
  );

  return doc;
}

export function getReceiptPDFBase64(session: HarvestingSession, broker: User | null): string {
  const doc = buildReceiptDoc(session, broker);
  return doc.output('datauristring');
}

export function downloadReceiptPDF(session: HarvestingSession, broker: User | null): void {
  const doc = buildReceiptDoc(session, broker);
  doc.save(`${session.receipt_number || session.session_code}.pdf`);
}

export function exportReportsPDF(report: ReportData, broker: User | null, dateRangeLabel: string): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(20, 61, 43);
  doc.rect(0, 0, pageWidth, 78, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('COCOPULSE — Harvest & Payment Report', 40, 38);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`${broker?.business_name || 'COCOPULSE'} | Range: ${dateRangeLabel}`, 40, 58);

  autoTable(doc, {
    startY: 100,
    margin: { left: 40, right: 40 },
    head: [['Metric', 'Value']],
    body: [
      ['Completed Harvesting Sessions', formatNumber(report.totals.totalSessions)],
      ['Total Coconuts Collected', formatNumber(report.totals.totalCoconuts)],
      ['Total Collection Value', `Rs. ${report.totals.totalCollectionValue.toLocaleString('en-IN')}`],
      ['Total Amount Paid', `Rs. ${report.totals.totalReceived.toLocaleString('en-IN')}`],
      ['Total Outstanding Balance', `Rs. ${report.totals.totalOutstanding.toLocaleString('en-IN')}`],
    ],
    headStyles: { fillColor: [20, 61, 43] },
    styles: { fontSize: 10 },
  });

  const afterSummary = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 260;

  doc.setTextColor(15, 31, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Farmer-Wise Collection & Payment Ledger', 40, afterSummary + 28);

  autoTable(doc, {
    startY: afterSummary + 38,
    margin: { left: 40, right: 40 },
    head: [['Farmer ID', 'Farmer Name', 'Sessions', 'Coconuts', 'Total (INR)', 'Paid (INR)', 'Balance (INR)']],
    body: report.farmerReport.map((f) => [
      f.farmer_code,
      f.farmer_name,
      String(f.sessions),
      formatNumber(f.total_coconuts),
      Number(f.total_value).toLocaleString('en-IN'),
      Number(f.total_paid).toLocaleString('en-IN'),
      Number(f.outstanding_balance).toLocaleString('en-IN'),
    ]),
    headStyles: { fillColor: [46, 125, 50] },
    styles: { fontSize: 9 },
  });

  doc.save(`COCOPULSE_Report_${getTodayInputDate()}.pdf`);
}

export function exportReportsExcel(report: ReportData): void {
  const wb = XLSX.utils.book_new();

  const summarySheet = XLSX.utils.json_to_sheet([
    { Metric: 'Completed Sessions', Value: report.totals.totalSessions },
    { Metric: 'Total Coconuts Collected', Value: report.totals.totalCoconuts },
    { Metric: 'Total Collection Value (INR)', Value: report.totals.totalCollectionValue },
    { Metric: 'Total Amount Received (INR)', Value: report.totals.totalReceived },
    { Metric: 'Total Outstanding Balance (INR)', Value: report.totals.totalOutstanding },
  ]);
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');

  const farmerSheet = XLSX.utils.json_to_sheet(
    report.farmerReport.map((f) => ({
      'Farmer ID': f.farmer_code,
      'Farmer Name': f.farmer_name,
      Village: f.village,
      District: f.district,
      Sessions: f.sessions,
      'Total Coconuts': f.total_coconuts,
      'Total Value (INR)': f.total_value,
      'Total Paid (INR)': f.total_paid,
      'Outstanding Balance (INR)': f.outstanding_balance,
    })),
  );
  XLSX.utils.book_append_sheet(wb, farmerSheet, 'Farmer Report');

  const dailySheet = XLSX.utils.json_to_sheet(
    report.daily.map((d) => ({
      Date: d.period,
      Sessions: d.sessions,
      Coconuts: d.coconuts,
      'Value (INR)': d.value,
      'Paid (INR)': d.paid,
    })),
  );
  XLSX.utils.book_append_sheet(wb, dailySheet, 'Daily Collection');

  XLSX.writeFile(wb, `COCOPULSE_Report_${getTodayInputDate()}.xlsx`);
}

export function exportReportsCSV(report: ReportData): void {
  const headers = [
    'Farmer ID',
    'Farmer Name',
    'Mobile',
    'Village',
    'District',
    'Sessions',
    'Total Coconuts',
    'Total Value (INR)',
    'Total Paid (INR)',
    'Outstanding Balance (INR)',
  ];

  const escapeCsv = (val: unknown) => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.join(','),
    ...report.farmerReport.map((f) =>
      [
        f.farmer_code,
        f.farmer_name,
        f.mobile,
        f.village,
        f.district,
        f.sessions,
        f.total_coconuts,
        f.total_value,
        f.total_paid,
        f.outstanding_balance,
      ]
        .map(escapeCsv)
        .join(','),
    ),
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `COCOPULSE_Farmer_Report_${getTodayInputDate()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
