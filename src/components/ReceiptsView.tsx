import { useEffect, useState, useCallback } from 'react';
import { Search, FileText, Download } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { downloadReceiptPDF, formatDate, formatINR, formatNumber } from '../lib/format.ts';
import type { HarvestingSession, User } from '../types/index.ts';

interface ReceiptsViewProps {
  user: User;
  onOpenReceipt: (session: HarvestingSession) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function ReceiptsView({ user, onOpenReceipt, onToast }: ReceiptsViewProps) {
  const [sessions, setSessions] = useState<HarvestingSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const loadReceipts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ sessionStatus: 'Completed' });
      if (search.trim()) params.set('q', search.trim());
      const res = await apiRequest<{ sessions: HarvestingSession[] }>(`/api/sessions?${params.toString()}`);
      setSessions(res.sessions);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load digital receipts.');
    } finally {
      setLoading(false);
    }
  }, [search, onToast]);

  useEffect(() => {
    void loadReceipts();
  }, [loadReceipts]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold">Digital Harvest Receipts</h2>
          <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
            Auto-generated receipts for every completed harvesting session — print, PDF, or share.
          </p>
        </div>
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-[#6A7F73] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search receipt no, farmer, session..."
            className="w-full h-10 pl-9 pr-3.5 rounded-xl bg-white dark:bg-[#101C16] border border-[#D4DFD8] dark:border-[#274034] text-sm focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
          />
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-44 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] animate-pulse"
            />
          ))}
        </div>
      ) : sessions.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] text-center space-y-2">
          <p className="text-sm font-semibold">No digital receipts generated yet.</p>
          <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
            Complete a harvesting session in the AI Counter to automatically issue a receipt.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {sessions.map((s) => (
            <div
              key={s.id}
              className="p-5 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-xs font-bold text-[#143D2B] dark:text-[#BEF264]">
                      {s.receipt_number || s.session_code}
                    </div>
                    <h3 className="font-display text-base font-bold mt-0.5">{s.farmer_name}</h3>
                    <div className="text-xs font-mono text-[#5C7065] dark:text-[#8FA89A]">
                      {s.farmer_code} · {formatDate(s.collection_date)}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-semibold shrink-0 ${
                      s.payment_status === 'Paid'
                        ? 'text-[#2E7D32] dark:text-[#84CC16]'
                        : s.payment_status === 'Partially Paid'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {s.payment_status}
                  </span>
                </div>

                <div className="pt-3 border-t border-[#EDF2EF] dark:border-[#1D3026] grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <div className="text-[#5C7065] dark:text-[#8FA89A]">Coconuts</div>
                    <div className="font-mono font-bold tabular-nums mt-0.5">
                      {formatNumber(s.coconut_count)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#5C7065] dark:text-[#8FA89A]">Total</div>
                    <div className="font-mono font-bold tabular-nums mt-0.5">
                      {formatINR(s.total_amount)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#5C7065] dark:text-[#8FA89A]">Balance</div>
                    <div className="font-mono font-bold tabular-nums mt-0.5">
                      {formatINR(s.outstanding_amount)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenReceipt(s)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-[#143D2B] hover:bg-[#1B4D3E] text-white text-xs font-semibold cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-[#BEF264]" />
                  Open Receipt
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadReceiptPDF(s, user);
                    onToast('success', `Downloaded ${s.receipt_number || s.session_code}.pdf`);
                  }}
                  aria-label="Download PDF"
                  className="h-9 px-3 rounded-xl border border-[#D4DFD8] dark:border-[#274034] hover:border-[#2E7D32] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  PDF
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
