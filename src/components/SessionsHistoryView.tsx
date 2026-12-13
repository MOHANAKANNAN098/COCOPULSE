import { useEffect, useState, useCallback, type FormEvent } from 'react';
import { Search, Eye, FileText, X, Edit3, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { formatDate, formatINR, formatNumber } from '../lib/format.ts';
import type { CountLog, Farmer, HarvestingSession, MediaFileRecord, PaymentRecord } from '../types/index.ts';

interface SessionsHistoryViewProps {
  onOpenReceipt: (session: HarvestingSession) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function SessionsHistoryView({ onOpenReceipt, onToast }: SessionsHistoryViewProps) {
  const [sessions, setSessions] = useState<HarvestingSession[]>([]);
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [range, setRange] = useState<'all' | 'today' | 'yesterday' | 'week' | 'month' | 'custom'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [farmerId, setFarmerId] = useState('all');
  const [paymentStatus, setPaymentStatus] = useState('all');
  const [search, setSearch] = useState('');

  // Session Details Modal
  const [detail, setDetail] = useState<{
    session: HarvestingSession;
    countLogs: CountLog[];
    payments: PaymentRecord[];
    mediaFiles?: MediaFileRecord[];
  } | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const [correctionCount, setCorrectionCount] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [savingCorrection, setSavingCorrection] = useState(false);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('range', range);
      if (range === 'custom') {
        if (fromDate) params.set('from', fromDate);
        if (toDate) params.set('to', toDate);
      }
      if (farmerId !== 'all') params.set('farmerId', farmerId);
      if (paymentStatus !== 'all') params.set('paymentStatus', paymentStatus);
      if (search.trim()) params.set('q', search.trim());

      const res = await apiRequest<{ sessions: HarvestingSession[] }>(`/api/sessions?${params.toString()}`);
      setSessions(res.sessions);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load harvesting history.');
    } finally {
      setLoading(false);
    }
  }, [range, fromDate, toDate, farmerId, paymentStatus, search, onToast]);

  useEffect(() => {
    apiRequest<{ farmers: Farmer[] }>('/api/farmers')
      .then((res) => setFarmers(res.farmers))
      .catch(() => {});
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const openDetail = async (sessionId: string) => {
    try {
      const res = await apiRequest<{
        session: HarvestingSession;
        countLogs: CountLog[];
        payments: PaymentRecord[];
        mediaFiles?: MediaFileRecord[];
      }>(`/api/sessions/${sessionId}`);
      setDetail(res);
      setCorrecting(false);
      setCorrectionCount(String(res.session.coconut_count));
      setCorrectionReason('');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not load session details.');
    }
  };

  const handleAuthorizedCorrection = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSavingCorrection(true);
    try {
      await apiRequest(`/api/sessions/${detail.session.id}/correct`, {
        method: 'POST',
        body: JSON.stringify({
          new_count: Number(correctionCount),
          reason: correctionReason,
        }),
      });
      onToast('success', 'Authorized count correction saved with audit log entry.');
      await openDetail(detail.session.id);
      await loadSessions();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to apply correction.');
    } finally {
      setSavingCorrection(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Filter Controls */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: 'All Dates' },
              { id: 'today', label: 'Today' },
              { id: 'yesterday', label: 'Yesterday' },
              { id: 'week', label: 'This Week' },
              { id: 'month', label: 'This Month' },
              { id: 'custom', label: 'Custom Range' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setRange(item.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                range === item.id
                  ? 'bg-[#143D2B] text-white'
                  : 'bg-[#F2F6F3] dark:bg-[#172820] text-[#44594E] dark:text-[#A9BEB2] hover:text-[#0F1F17]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#6A7F73] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search session, receipt, farmer..."
              className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-xs focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
            />
          </div>

          <select
            value={farmerId}
            onChange={(e) => setFarmerId(e.target.value)}
            aria-label="Filter by farmer"
            className="h-10 px-3 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-xs focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
          >
            <option value="all">All Farmers</option>
            {farmers.map((f) => (
              <option key={f.id} value={f.id}>
                {f.farmer_code} — {f.farmer_name}
              </option>
            ))}
          </select>

          <select
            value={paymentStatus}
            onChange={(e) => setPaymentStatus(e.target.value)}
            aria-label="Filter by payment status"
            className="h-10 px-3 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-xs focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
          >
            <option value="all">All Payment Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Partially Paid">Partially Paid</option>
            <option value="Paid">Paid</option>
          </select>

          {range === 'custom' && (
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                aria-label="From date"
                className="h-10 px-2.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-xs font-mono"
              />
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                aria-label="To date"
                className="h-10 px-2.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-xs font-mono"
              />
            </div>
          )}
        </div>
      </div>

      {/* Sessions Table */}
      <div className="rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-12 rounded-xl bg-[#F2F6F3] dark:bg-[#172820] animate-pulse" />
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-semibold">No harvesting sessions match your filters.</p>
            <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
              Adjust your date range or start a new coconut counting session.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2EAE5] dark:border-[#1E3328] text-left text-xs font-semibold text-[#5C7065] dark:text-[#8FA89A] bg-[#FAFBF9] dark:bg-[#13221B]">
                  <th className="py-3.5 px-5">Session ID</th>
                  <th className="py-3.5 px-4">Farmer</th>
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4 text-right">Qty</th>
                  <th className="py-3.5 px-4 text-right">Rate</th>
                  <th className="py-3.5 px-4 text-right">Total</th>
                  <th className="py-3.5 px-4 text-right">Paid</th>
                  <th className="py-3.5 px-4 text-right">Balance</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026]">
                {sessions.map((s) => (
                  <tr
                    key={s.id}
                    className="hover:bg-[#F7FAF8] dark:hover:bg-[#15241D] transition-colors"
                  >
                    <td className="py-3.5 px-5 font-mono text-xs font-semibold whitespace-nowrap">
                      <div>{s.session_code}</div>
                      {s.is_demo === 1 && (
                        <span className="text-[11px] font-sans text-amber-700 dark:text-amber-400">
                          Sample Demo
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold">{s.farmer_name}</div>
                      <div className="text-xs font-mono text-[#5C7065] dark:text-[#8FA89A]">
                        {s.farmer_code}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-xs text-[#44594E] dark:text-[#B5C9BE]">
                      {formatDate(s.collection_date)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums">
                      {formatNumber(s.coconut_count)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#5C7065] dark:text-[#8FA89A]">
                      {formatINR(s.rate_per_coconut)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums">
                      {formatINR(s.total_amount)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#2E7D32] dark:text-[#84CC16]">
                      {formatINR(s.paid_amount)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums">
                      {formatINR(s.outstanding_amount)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-xs font-semibold">
                      <span
                        className={
                          s.session_status !== 'Completed'
                            ? 'text-blue-700 dark:text-blue-400'
                            : s.payment_status === 'Paid'
                              ? 'text-[#2E7D32] dark:text-[#84CC16]'
                              : s.payment_status === 'Partially Paid'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-red-700 dark:text-red-400'
                        }
                      >
                        {s.session_status === 'Completed' ? s.payment_status : s.session_status}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void openDetail(s.id)}
                          aria-label="Inspect session"
                          className="p-2 rounded-lg text-[#5C7065] hover:text-[#143D2B] dark:hover:text-white hover:bg-[#EEF3F0] dark:hover:bg-[#1C2F26] cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {s.session_status === 'Completed' && (
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(s)}
                            aria-label="Open receipt"
                            className="p-2 rounded-lg text-[#2E7D32] dark:text-[#84CC16] hover:bg-[#EDF6EE] dark:hover:bg-[#193325] cursor-pointer"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Session Detail & Audit Trail Modal */}
      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#243B30] shadow-2xl">
            <div className="px-6 py-4 flex items-center justify-between border-b border-[#E2EAE5] dark:border-[#1E3328]">
              <div>
                <div className="font-mono text-xs font-semibold text-[#2E7D32] dark:text-[#84CC16]">
                  {detail.session.session_code}
                  {detail.session.receipt_number ? ` · ${detail.session.receipt_number}` : ''}
                </div>
                <h3 className="font-display text-lg font-bold">
                  {detail.session.farmer_name} ({detail.session.farmer_code})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="p-2 text-[#5C7065] hover:text-[#0F1F17] dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                  <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Coconuts</div>
                  <div className="font-mono text-lg font-bold tabular-nums mt-0.5">
                    {formatNumber(detail.session.coconut_count)}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                  <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Session Rate</div>
                  <div className="font-mono text-lg font-bold tabular-nums mt-0.5">
                    {formatINR(detail.session.rate_per_coconut)}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                  <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Total Value</div>
                  <div className="font-mono text-lg font-bold tabular-nums mt-0.5">
                    {formatINR(detail.session.total_amount)}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                  <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Balance</div>
                  <div className="font-mono text-lg font-bold tabular-nums mt-0.5 text-amber-700 dark:text-amber-400">
                    {formatINR(detail.session.outstanding_amount)}
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-3">
                {detail.session.session_status === 'Completed' && (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpenReceipt(detail.session)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#143D2B] text-white text-xs font-semibold cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#BEF264]" />
                      Open Digital Receipt
                    </button>
                    <button
                      type="button"
                      onClick={() => setCorrecting((v) => !v)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#D4DFD8] dark:border-[#274034] text-xs font-semibold cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Authorized Count Correction
                    </button>
                  </>
                )}
              </div>

              {correcting && (
                <form
                  onSubmit={handleAuthorizedCorrection}
                  className="p-4 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D] border border-[#DCE5DF] dark:border-[#243B30] space-y-3"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#143D2B] dark:text-[#BEF264]">
                    <ShieldCheck className="w-4 h-4" />
                    Authorized Post-Completion Correction (Audit Logged)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium mb-1">Corrected Quantity</label>
                      <input
                        type="number"
                        required
                        min="1"
                        value={correctionCount}
                        onChange={(e) => setCorrectionCount(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#101C16] font-mono text-sm font-bold"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium mb-1">Audit Reason *</label>
                      <input
                        type="text"
                        required
                        minLength={5}
                        value={correctionReason}
                        onChange={(e) => setCorrectionReason(e.target.value)}
                        placeholder="e.g., Recounted damaged nuts rejected during loading"
                        className="w-full h-10 px-3 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#101C16] text-xs"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setCorrecting(false)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingCorrection}
                      className="px-4 py-1.5 rounded-lg bg-[#143D2B] text-white text-xs font-semibold cursor-pointer"
                    >
                      {savingCorrection ? 'Saving...' : 'Save Audit Correction'}
                    </button>
                  </div>
                </form>
              )}

              {/* Count Audit Logs */}
              <div>
                <h4 className="font-display text-sm font-bold mb-2.5">
                  Count Verification &amp; Audit Trail ({detail.countLogs.length})
                </h4>
                <div className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026] border border-[#E2EAE5] dark:border-[#1E3328] rounded-xl text-xs">
                  {detail.countLogs.map((log) => (
                    <div key={log.id} className="p-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="font-semibold capitalize">
                          {log.detection_source.replace(/_/g, ' ')}
                        </div>
                        {log.correction_reason && (
                          <div className="text-[#5C7065] dark:text-[#8FA89A] mt-0.5">
                            {log.correction_reason}
                          </div>
                        )}
                      </div>
                      <div className="text-right font-mono shrink-0">
                        <div>
                          Detected: {log.detected_count} → Confirmed: <strong>{log.confirmed_count}</strong>
                        </div>
                        <div className="text-[11px] text-[#6A7F73]">{log.created_at}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Linked Payments */}
              <div>
                <h4 className="font-display text-sm font-bold mb-2.5">
                  Linked Payments ({detail.payments.length})
                </h4>
                {detail.payments.length === 0 ? (
                  <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
                    No payments recorded for this session yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026] border border-[#E2EAE5] dark:border-[#1E3328] rounded-xl text-xs">
                    {detail.payments.map((p) => (
                      <div key={p.id} className="p-3 flex items-center justify-between gap-3">
                        <div>
                          <div className="font-semibold">
                            {p.payment_method}
                            {p.reference_number ? ` · Ref: ${p.reference_number}` : ''}
                          </div>
                          <div className="text-[#5C7065] dark:text-[#8FA89A]">
                            {formatDate(p.payment_date)}
                            {p.notes ? ` · ${p.notes}` : ''}
                          </div>
                        </div>
                        <div className="font-mono font-bold text-[#2E7D32] dark:text-[#84CC16]">
                          {formatINR(p.amount)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Linked Session Media Files */}
              {detail.mediaFiles && detail.mediaFiles.length > 0 && (
                <div>
                  <h4 className="font-display text-sm font-bold mb-2.5">
                    Uploaded Media &amp; Receipts ({detail.mediaFiles.length})
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {detail.mediaFiles.map((file) => (
                      <a
                        key={file.id}
                        href={file.signed_url || '#'}
                        target="_blank"
                        rel="noreferrer"
                        className="p-2 rounded-xl border border-[#E2EAE5] dark:border-[#1E3328] hover:border-[#2E7D32] transition-colors text-xs space-y-1.5"
                      >
                        {file.file_type.startsWith('image/') && file.signed_url ? (
                          <img
                            src={file.signed_url}
                            alt={file.file_name}
                            className="w-full h-24 object-cover rounded-lg"
                          />
                        ) : (
                          <div className="w-full h-24 rounded-lg bg-[#F2F6F3] dark:bg-[#172820] flex items-center justify-center font-mono text-[11px] uppercase">
                            {file.category.replace(/_/g, ' ')}
                          </div>
                        )}
                        <div className="truncate font-medium">{file.file_name}</div>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
