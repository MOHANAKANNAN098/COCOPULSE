import { useEffect, useState, useCallback, type FormEvent } from 'react';
import { IndianRupee, FileText, X, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { formatDate, formatINR, formatNumber, getTodayInputDate } from '../lib/format.ts';
import type { HarvestingSession, PaymentRecord } from '../types/index.ts';

interface PaymentsViewProps {
  onOpenReceipt: (session: HarvestingSession) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function PaymentsView({ onOpenReceipt, onToast }: PaymentsViewProps) {
  const [sessions, setSessions] = useState<HarvestingSession[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterTab, setFilterTab] = useState<'pending' | 'all'>('pending');

  // Record Payment Modal
  const [payTarget, setPayTarget] = useState<HarvestingSession | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'Cash' | 'UPI' | 'Bank Transfer' | 'Other'>('UPI');
  const [paymentDate, setPaymentDate] = useState(getTodayInputDate());
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [isAdjustment, setIsAdjustment] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [sessRes, payRes] = await Promise.all([
        apiRequest<{ sessions: HarvestingSession[] }>('/api/sessions?sessionStatus=Completed'),
        apiRequest<{ payments: PaymentRecord[] }>('/api/payments'),
      ]);
      setSessions(sessRes.sessions);
      setPayments(payRes.payments);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load payment records.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openPaymentModal = (session: HarvestingSession) => {
    setPayTarget(session);
    setAmount(String(session.outstanding_amount));
    setMethod('UPI');
    setPaymentDate(getTodayInputDate());
    setReferenceNumber('');
    setNotes('');
    setIsAdjustment(false);
    setIdempotencyKey(`pay_${session.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
    setPayError(null);
  };

  const handleRecordPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setPayError(null);

    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setPayError('Enter a valid payment amount greater than ₹0.');
      return;
    }

    if (amt > payTarget.outstanding_amount + 0.001 && !isAdjustment) {
      setPayError(
        `Payment exceeds outstanding balance (${formatINR(payTarget.outstanding_amount)}). Check "Authorized Adjustment" with a note to proceed.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          session_id: payTarget.id,
          amount: amt,
          payment_method: method,
          payment_date: paymentDate,
          reference_number: referenceNumber,
          notes,
          allow_adjustment: isAdjustment,
          idempotency_key: idempotencyKey || undefined,
        }),
      });
      onToast('success', `Recorded ${formatINR(amt)} (${method}) for ${payTarget.farmer_name}.`);
      setPayTarget(null);
      await loadData();
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Failed to record payment.');
    } finally {
      setSubmitting(false);
    }
  };

  const totalValue = sessions.reduce((acc, s) => acc + Number(s.total_amount), 0);
  const totalPaid = sessions.reduce((acc, s) => acc + Number(s.paid_amount), 0);
  const totalOutstanding = sessions.reduce((acc, s) => acc + Number(s.outstanding_amount), 0);

  const visibleSessions =
    filterTab === 'pending'
      ? sessions.filter((s) => s.payment_status !== 'Paid' && Number(s.outstanding_amount) > 0)
      : sessions;

  return (
    <div className="space-y-8">
      {/* Financial Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328]">
          <div className="text-xs font-medium text-[#5C7065] dark:text-[#8FA89A]">Total Payable Value</div>
          <div className="font-mono text-2xl font-bold tabular-nums mt-1.5">{formatINR(totalValue)}</div>
        </div>
        <div className="p-5 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328]">
          <div className="text-xs font-medium text-[#5C7065] dark:text-[#8FA89A]">Total Amount Paid</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-[#2E7D32] dark:text-[#84CC16] mt-1.5">
            {formatINR(totalPaid)}
          </div>
        </div>
        <div className="p-5 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328]">
          <div className="text-xs font-medium text-[#5C7065] dark:text-[#8FA89A]">Outstanding Balance</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-400 mt-1.5">
            {formatINR(totalOutstanding)}
          </div>
        </div>
      </div>

      {/* Harvest Session Payouts */}
      <section className="rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] overflow-hidden">
        <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2EAE5] dark:border-[#1E3328]">
          <div>
            <h2 className="font-display text-base font-bold">Farmer Payout Ledger</h2>
            <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
              Record full or partial payouts linked directly to each harvesting session
            </p>
          </div>
          <div className="inline-flex p-1 rounded-xl bg-[#EEF3F0] dark:bg-[#172820] self-start">
            <button
              type="button"
              onClick={() => setFilterTab('pending')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                filterTab === 'pending'
                  ? 'bg-white dark:bg-[#20382D] text-[#143D2B] dark:text-white shadow-xs'
                  : 'text-[#5C7065] dark:text-[#9CB3A6]'
              }`}
            >
              Pending &amp; Partial
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                filterTab === 'all'
                  ? 'bg-white dark:bg-[#20382D] text-[#143D2B] dark:text-white shadow-xs'
                  : 'text-[#5C7065] dark:text-[#9CB3A6]'
              }`}
            >
              All Completed Sessions
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-sm text-[#5C7065]">Loading payment ledger...</div>
        ) : visibleSessions.length === 0 ? (
          <div className="p-10 text-center space-y-1.5">
            <CheckCircle2 className="w-6 h-6 text-[#2E7D32] dark:text-[#84CC16] mx-auto" />
            <p className="text-sm font-semibold">
              {filterTab === 'pending'
                ? 'All completed harvesting sessions are fully paid.'
                : 'No completed sessions found yet.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2EAE5] dark:border-[#1E3328] text-left text-xs font-semibold text-[#5C7065] dark:text-[#8FA89A] bg-[#FAFBF9] dark:bg-[#13221B]">
                  <th className="py-3 px-5">Farmer &amp; Session</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4 text-right">Coconuts</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Paid</th>
                  <th className="py-3 px-4 text-right">Balance</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026]">
                {visibleSessions.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F7FAF8] dark:hover:bg-[#15241D]">
                    <td className="py-3.5 px-5">
                      <div className="font-semibold">{s.farmer_name}</div>
                      <div className="text-xs font-mono text-[#5C7065] dark:text-[#8FA89A]">
                        {s.farmer_code} · {s.session_code}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs whitespace-nowrap">{formatDate(s.collection_date)}</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      {formatNumber(s.coconut_count)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums">
                      {formatINR(s.total_amount)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#2E7D32] dark:text-[#84CC16]">
                      {formatINR(s.paid_amount)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-bold tabular-nums">
                      {formatINR(s.outstanding_amount)}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-semibold whitespace-nowrap">
                      <span
                        className={
                          s.payment_status === 'Paid'
                            ? 'text-[#2E7D32] dark:text-[#84CC16]'
                            : s.payment_status === 'Partially Paid'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-red-700 dark:text-red-400'
                        }
                      >
                        {s.payment_status}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {Number(s.outstanding_amount) > 0 && (
                          <button
                            type="button"
                            onClick={() => openPaymentModal(s)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#143D2B] hover:bg-[#1B4D3E] text-white text-xs font-semibold cursor-pointer"
                          >
                            <IndianRupee className="w-3.5 h-3.5 text-[#BEF264]" />
                            Pay
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(s)}
                          aria-label="Open receipt"
                          className="p-1.5 rounded-lg text-[#5C7065] hover:text-[#143D2B] dark:hover:text-white cursor-pointer"
                        >
                          <FileText className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Payment Transaction History */}
      <section className="rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2EAE5] dark:border-[#1E3328]">
          <h2 className="font-display text-base font-bold">Payment Transaction History</h2>
          <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
            Chronological log of all Cash, UPI, and Bank Transfer payouts
          </p>
        </div>

        {payments.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#5C7065] dark:text-[#8FA89A]">
            No payment transactions recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2EAE5] dark:border-[#1E3328] text-left text-xs font-semibold text-[#5C7065] dark:text-[#8FA89A] bg-[#FAFBF9] dark:bg-[#13221B]">
                  <th className="py-3 px-5">Date</th>
                  <th className="py-3 px-4">Farmer</th>
                  <th className="py-3 px-4">Session</th>
                  <th className="py-3 px-4">Method &amp; Ref</th>
                  <th className="py-3 px-4">Notes</th>
                  <th className="py-3 px-5 text-right">Amount Paid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026]">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-5 text-xs whitespace-nowrap">{formatDate(p.payment_date)}</td>
                    <td className="py-3 px-4">
                      <span className="font-semibold">{p.farmer_name}</span>{' '}
                      <span className="font-mono text-xs text-[#5C7065] dark:text-[#8FA89A]">
                        ({p.farmer_code})
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs">{p.session_code}</td>
                    <td className="py-3 px-4 text-xs">
                      <span className="font-semibold">{p.payment_method}</span>
                      {p.reference_number && (
                        <span className="font-mono text-[#5C7065] dark:text-[#8FA89A]">
                          {' '}
                          · {p.reference_number}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#5C7065] dark:text-[#8FA89A]">
                      {p.notes || '—'}
                    </td>
                    <td className="py-3 px-5 text-right font-mono font-bold tabular-nums text-[#2E7D32] dark:text-[#84CC16]">
                      {formatINR(p.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Record Payment Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#243B30] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 flex items-center justify-between border-b border-[#E2EAE5] dark:border-[#1E3328]">
              <div>
                <h3 className="font-display text-lg font-bold">Record Farmer Payment</h3>
                <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
                  {payTarget.farmer_name} ({payTarget.farmer_code}) · {payTarget.session_code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="p-2 text-[#5C7065] hover:text-[#0F1F17] dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRecordPayment} className="p-6 space-y-4">
              <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D] text-xs">
                <div>
                  <div className="text-[#5C7065] dark:text-[#8FA89A]">Total Bill</div>
                  <div className="font-mono font-bold text-sm mt-0.5">{formatINR(payTarget.total_amount)}</div>
                </div>
                <div>
                  <div className="text-[#5C7065] dark:text-[#8FA89A]">Already Paid</div>
                  <div className="font-mono font-bold text-sm text-[#2E7D32] dark:text-[#84CC16] mt-0.5">
                    {formatINR(payTarget.paid_amount)}
                  </div>
                </div>
                <div>
                  <div className="text-[#5C7065] dark:text-[#8FA89A]">Outstanding</div>
                  <div className="font-mono font-bold text-sm text-amber-700 dark:text-amber-400 mt-0.5">
                    {formatINR(payTarget.outstanding_amount)}
                  </div>
                </div>
              </div>

              {payError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
                  {payError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-sm font-semibold">Amount (₹) *</label>
                    <button
                      type="button"
                      onClick={() => setAmount(String(payTarget.outstanding_amount))}
                      className="text-xs font-semibold text-[#2E7D32] dark:text-[#84CC16] hover:underline cursor-pointer"
                    >
                      Full Balance
                    </button>
                  </div>
                  <input
                    type="number"
                    required
                    step="0.01"
                    min="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] font-mono text-base font-bold focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1">Payment Date *</label>
                  <input
                    type="date"
                    required
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1">Payment Method *</label>
                  <select
                    value={method}
                    onChange={(e) =>
                      setMethod(e.target.value as 'Cash' | 'UPI' | 'Bank Transfer' | 'Other')
                    }
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  >
                    <option value="UPI">UPI</option>
                    <option value="Cash">Cash</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1">UTR / Reference No.</label>
                  <input
                    type="text"
                    value={referenceNumber}
                    onChange={(e) => setReferenceNumber(e.target.value)}
                    placeholder="Optional UPI / Bank Ref"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional payment remarks"
                  className="w-full h-10 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-[#44594E] dark:text-[#A9BEB2] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAdjustment}
                  onChange={(e) => setIsAdjustment(e.target.checked)}
                  className="rounded border-[#C8D6CE]"
                />
                <span>Authorized adjustment (allow payment exceeding current balance with note)</span>
              </label>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-[#E2EAE5] dark:border-[#1E3328]">
                <button
                  type="button"
                  onClick={() => setPayTarget(null)}
                  className="px-4 py-2.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-[#143D2B] hover:bg-[#1B4D3E] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                >
                  {submitting ? 'Recording...' : 'Confirm Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
