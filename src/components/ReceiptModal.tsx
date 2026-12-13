import { useState } from 'react';
import { Printer, Download, Share2, X } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import {
  downloadReceiptPDF,
  formatDate,
  formatINR,
  formatNumber,
  getReceiptPDFBase64,
} from '../lib/format.ts';
import type { HarvestingSession, User } from '../types/index.ts';
import { CocoCountLogo } from './Logo.tsx';

interface ReceiptModalProps {
  session: HarvestingSession;
  broker: User | null;
  onClose: () => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function ReceiptModal({ session, broker, onClose, onToast }: ReceiptModalProps) {
  const [syncedToStorage, setSyncedToStorage] = useState(false);

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    downloadReceiptPDF(session, broker);
    if (!syncedToStorage) {
      try {
        const pdfDataUrl = getReceiptPDFBase64(session, broker);
        await apiRequest('/api/media/upload', {
          method: 'POST',
          body: JSON.stringify({
            file_name: `${session.receipt_number || session.session_code}.pdf`,
            file_type: 'application/pdf',
            category: 'receipt',
            base64_data: pdfDataUrl,
            farmer_id: session.farmer_id,
            farm_id: session.farm_id || null,
            session_id: session.id,
          }),
        });
        setSyncedToStorage(true);
        onToast('success', `Downloaded & archived ${session.receipt_number || session.session_code}.pdf to Storage.`);
        return;
      } catch {
        // Download still succeeded locally
      }
    }
    onToast('success', `Downloaded ${session.receipt_number || session.session_code}.pdf`);
  };

  const handleShare = async () => {
    const summaryText = [
      `COCOPULSE — DIGITAL HARVEST RECEIPT`,
      `Receipt: ${session.receipt_number || 'Pending'}`,
      `Session: ${session.session_code}`,
      `Farmer: ${session.farmer_name} (${session.farmer_code})`,
      `Date: ${formatDate(session.collection_date)}`,
      `Quantity: ${formatNumber(session.coconut_count)} coconuts @ ${formatINR(session.rate_per_coconut)}/nut`,
      `Total Amount: ${formatINR(session.total_amount)}`,
      `Paid: ${formatINR(session.paid_amount)} | Balance: ${formatINR(session.outstanding_amount)}`,
      `Status: ${session.payment_status}`,
    ].join('\n');

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Harvest Receipt ${session.receipt_number || session.session_code}`,
          text: summaryText,
        });
        return;
      } catch {
        // Fall through to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(summaryText);
      onToast('success', 'Receipt summary copied to clipboard for WhatsApp or SMS sharing.');
    } catch {
      onToast('info', 'Use Print or Download PDF to share this receipt.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#243B30] shadow-2xl overflow-hidden my-auto print-only-receipt">
        {/* Action Toolbar (Hidden on Print) */}
        <div className="px-6 py-3.5 bg-[#F6F8F7] dark:bg-[#15241D] border-b border-[#E2EAE5] dark:border-[#1E3328] flex flex-wrap items-center justify-between gap-2 no-print">
          <span className="text-xs font-semibold text-[#374E42] dark:text-[#B9CFC3]">
            Digital Harvest Receipt
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#101C16] border border-[#D4DFD8] dark:border-[#274034] hover:border-[#2E7D32] text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#143D2B] hover:bg-[#1B4D3E] text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#BEF264]" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#101C16] border border-[#D4DFD8] dark:border-[#274034] hover:border-[#2E7D32] text-xs font-semibold cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="p-1.5 rounded-lg text-[#5C7065] hover:text-[#0F1F17] dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Receipt Body */}
        <div className="p-6 sm:p-8 space-y-6 bg-white text-[#0F1F17]">
          {/* Brand Header */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-[#E2EAE5]">
            <div>
              <CocoCountLogo />
              <p className="text-xs text-[#5C7065] mt-1.5">
                {broker?.business_name || 'COCOPULSE Trading Co.'}
                {broker?.mobile ? ` · ${broker.mobile}` : ''}
              </p>
            </div>
            <div className="sm:text-right">
              <div className="font-display text-sm font-extrabold tracking-wide text-[#143D2B]">
                DIGITAL HARVEST RECEIPT
              </div>
              <div className="font-mono text-xs text-[#44594E] mt-1">
                Receipt No: <strong>{session.receipt_number || 'PENDING'}</strong>
              </div>
              <div className="font-mono text-xs text-[#5C7065]">
                Session ID: {session.session_code}
              </div>
            </div>
          </div>

          {/* Farmer & Session Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-[#5C7065]">Farmer Information</div>
              <div className="font-bold text-base">{session.farmer_name}</div>
              <div className="font-mono text-xs text-[#44594E]">
                ID: {session.farmer_code} · Mobile: {session.mobile || '—'}
              </div>
              {(session.village || session.district) && (
                <div className="text-xs text-[#5C7065]">
                  {[session.village, session.district].filter(Boolean).join(', ')}
                </div>
              )}
            </div>
            <div className="sm:text-right space-y-1.5">
              <div className="text-xs font-semibold text-[#5C7065]">Collection Details</div>
              <div className="font-semibold">Date: {formatDate(session.collection_date)}</div>
              <div className="text-xs text-[#44594E]">
                Payment Status:{' '}
                <strong
                  className={
                    session.payment_status === 'Paid'
                      ? 'text-[#2E7D32]'
                      : session.payment_status === 'Partially Paid'
                        ? 'text-amber-700'
                        : 'text-red-700'
                  }
                >
                  {session.payment_status}
                </strong>
              </div>
              <div className="text-xs text-[#5C7065]">
                Verification: {session.manually_corrected ? 'Manually Verified / Adjusted' : 'Direct / AI Count'}
              </div>
            </div>
          </div>

          {/* Line Item Table */}
          <div className="border border-[#E2EAE5] rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#143D2B] text-white text-xs text-left">
                  <th className="py-2.5 px-4">Harvest Item</th>
                  <th className="py-2.5 px-4 text-right">Quantity</th>
                  <th className="py-2.5 px-4 text-right">Rate / Nut</th>
                  <th className="py-2.5 px-4 text-right">Total (INR)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="py-3.5 px-4 font-medium">
                    Confirmed Coconut Collection
                    {session.is_demo === 1 && (
                      <span className="ml-2 text-xs text-amber-700">(Sample Demo)</span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums">
                    {formatNumber(session.coconut_count)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                    {formatINR(session.rate_per_coconut)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono font-bold tabular-nums">
                    {formatINR(session.total_amount)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Payment Totals */}
          <div className="flex justify-end">
            <div className="w-full sm:w-72 space-y-2 text-sm">
              <div className="flex justify-between text-[#44594E]">
                <span>Total Harvest Value</span>
                <span className="font-mono font-semibold tabular-nums">{formatINR(session.total_amount)}</span>
              </div>
              <div className="flex justify-between text-[#2E7D32]">
                <span>Amount Paid</span>
                <span className="font-mono font-semibold tabular-nums">{formatINR(session.paid_amount)}</span>
              </div>
              <div className="pt-2 border-t border-[#E2EAE5] flex justify-between text-base font-bold">
                <span>Outstanding Balance</span>
                <span className="font-mono tabular-nums">{formatINR(session.outstanding_amount)}</span>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E2EAE5] text-[11px] text-[#6A7F73] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>COCOPULSE · Smart Counting. Transparent Harvesting.</span>
            <span>Rate locked at harvest date · Digitally verified ledger</span>
          </div>
        </div>
      </div>
    </div>
  );
}
