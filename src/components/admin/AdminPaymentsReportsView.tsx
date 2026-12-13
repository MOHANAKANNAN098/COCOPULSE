import { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import {
  exportReportsCSV,
  exportReportsExcel,
  exportReportsPDF,
  formatDate,
  formatINR,
  formatNumber,
} from '../../lib/format.ts';
import type { BrokerRecord, PaymentRecord, ReportData, User } from '../../types/index.ts';

interface AdminPaymentsReportsViewProps {
  mode: 'payments' | 'reports';
  user: User;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function AdminPaymentsReportsView({ mode, user, onToast }: AdminPaymentsReportsViewProps) {
  const [brokers, setBrokers] = useState<BrokerRecord[]>([]);
  const [brokerFilter, setBrokerFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);

  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [paymentSummary, setPaymentSummary] = useState<{
    totalAmount: number;
    totalPaid: number;
    totalOutstanding: number;
  }>({ totalAmount: 0, totalPaid: 0, totalOutstanding: 0 });
  const [report, setReport] = useState<ReportData | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const brokersRes = await apiRequest<{ brokers: BrokerRecord[] }>('/api/admin/brokers');
      setBrokers(brokersRes.brokers);

      const params = new URLSearchParams();
      if (brokerFilter !== 'all') params.set('brokerId', brokerFilter);
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);

      if (mode === 'payments') {
        if (statusFilter !== 'all') params.set('status', statusFilter);
        const res = await apiRequest<{
          payments: PaymentRecord[];
          summary?: { totalAmount: number; totalPaid: number; totalOutstanding: number };
        }>(`/api/admin/payments?${params.toString()}`);
        setPayments(res.payments);
        const paidSum = res.payments.reduce((acc, p) => acc + Number(p.amount || 0), 0);
        setPaymentSummary(
          res.summary || {
            totalAmount: paidSum,
            totalPaid: paidSum,
            totalOutstanding: 0,
          },
        );
      } else {
        const res = await apiRequest<ReportData>(`/api/admin/reports?${params.toString()}`);
        setReport(res);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : `Unable to load ${mode}.`);
    } finally {
      setLoading(false);
    }
  }, [mode, brokerFilter, statusFilter, fromDate, toDate, onToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const dateLabel = fromDate || toDate ? `${fromDate || 'Start'} to ${toDate || 'Present'}` : 'All Time';

  return (
    <div className="space-y-6">
      {/* Filters & Export Bar */}
      <div className="p-4 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={brokerFilter}
            onChange={(e) => setBrokerFilter(e.target.value)}
            className="h-10 px-3 rounded-xl bg-white dark:bg-[#13221B] border border-[#D4DFD8] dark:border-[#274034] text-xs"
          >
            <option value="all">All Brokers</option>
            {brokers.map((b) => (
              <option key={b.user_id} value={b.user_id}>
                {b.broker_name} ({b.broker_code})
              </option>
            ))}
          </select>

          {mode === 'payments' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-10 px-3 rounded-xl bg-white dark:bg-[#13221B] border border-[#D4DFD8] dark:border-[#274034] text-xs"
            >
              <option value="all">All Payment Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Partially Paid">Partially Paid</option>
              <option value="Paid">Paid</option>
            </select>
          )}

          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label="From date"
            className="h-10 px-3 rounded-xl bg-white dark:bg-[#13221B] border border-[#D4DFD8] dark:border-[#274034] font-mono text-xs"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            aria-label="To date"
            className="h-10 px-3 rounded-xl bg-white dark:bg-[#13221B] border border-[#D4DFD8] dark:border-[#274034] font-mono text-xs"
          />
        </div>

        {mode === 'reports' && report && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                exportReportsPDF(report, user, dateLabel);
                onToast('success', 'Exported Admin Platform Report as PDF.');
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#143D2B] text-white text-xs font-semibold cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-[#BEF264]" />
              Export PDF
            </button>
            <button
              type="button"
              onClick={() => {
                exportReportsExcel(report);
                onToast('success', 'Exported Admin Platform Report as Excel.');
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] text-xs font-semibold cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#2E7D32] dark:text-[#84CC16]" />
              Export Excel
            </button>
            <button
              type="button"
              onClick={() => {
                exportReportsCSV(report);
                onToast('success', 'Exported Admin Platform Report as CSV.');
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="p-8 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] text-sm text-[#5C7065]">
          Loading platform {mode}...
        </div>
      ) : mode === 'payments' ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-5 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328]">
              <div className="text-xs text-[#5C7065]">Platform Payable Value</div>
              <div className="font-mono text-2xl font-bold mt-1">{formatINR(paymentSummary.totalAmount)}</div>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328]">
              <div className="text-xs text-[#5C7065]">Platform Paid Total</div>
              <div className="font-mono text-2xl font-bold text-[#2E7D32] dark:text-[#84CC16] mt-1">
                {formatINR(paymentSummary.totalPaid)}
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328]">
              <div className="text-xs text-[#5C7065]">Platform Outstanding</div>
              <div className="font-mono text-2xl font-bold text-amber-700 dark:text-amber-400 mt-1">
                {formatINR(paymentSummary.totalOutstanding)}
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] overflow-hidden">
            {payments.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#5C7065]">No payment transactions found.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E2EAE5] dark:border-[#1E3328] text-left text-xs font-semibold text-[#5C7065] dark:text-[#8FA89A] bg-[#FAFBF9] dark:bg-[#13221B]">
                      <th className="py-3.5 px-5">Date &amp; Ref</th>
                      <th className="py-3.5 px-4">Broker</th>
                      <th className="py-3.5 px-4">Farmer &amp; Session</th>
                      <th className="py-3.5 px-4">Method</th>
                      <th className="py-3.5 px-4 text-right">Amount Paid</th>
                      <th className="py-3.5 px-4 text-right">Outstanding After</th>
                      <th className="py-3.5 px-5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026]">
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3.5 px-5 text-xs">
                          <div className="font-semibold">{formatDate(p.payment_date)}</div>
                          <div className="font-mono text-[#5C7065]">{p.reference_number || p.id.slice(0, 8)}</div>
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium">{p.broker_name || '—'}</td>
                        <td className="py-3.5 px-4 text-xs">
                          <div className="font-semibold">{p.farmer_name}</div>
                          <div className="font-mono text-[#5C7065]">
                            {p.farmer_code} · {p.session_code}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs font-semibold">{p.payment_method}</td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-[#2E7D32] dark:text-[#84CC16] tabular-nums">
                          {formatINR(p.amount)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          {formatINR(p.outstanding_after ?? 0)}
                        </td>
                        <td className="py-3.5 px-5 text-xs font-semibold">
                          <span
                            className={
                              p.payment_status === 'Paid'
                                ? 'text-[#2E7D32] dark:text-[#84CC16]'
                                : 'text-amber-700 dark:text-amber-400'
                            }
                          >
                            {p.payment_status || 'Recorded'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : report ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328]">
              <div className="text-xs text-[#5C7065]">Sessions</div>
              <div className="font-mono text-2xl font-bold mt-1">{formatNumber(report.totals.totalSessions)}</div>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328]">
              <div className="text-xs text-[#5C7065]">Coconuts</div>
              <div className="font-mono text-2xl font-bold mt-1">{formatNumber(report.totals.totalCoconuts)}</div>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328]">
              <div className="text-xs text-[#5C7065]">Total Value</div>
              <div className="font-mono text-2xl font-bold mt-1">{formatINR(report.totals.totalCollectionValue)}</div>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328]">
              <div className="text-xs text-[#5C7065]">Paid</div>
              <div className="font-mono text-2xl font-bold text-[#2E7D32] dark:text-[#84CC16] mt-1">
                {formatINR(report.totals.totalReceived)}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328]">
              <div className="text-xs text-[#5C7065]">Outstanding</div>
              <div className="font-mono text-2xl font-bold text-amber-700 dark:text-amber-400 mt-1">
                {formatINR(report.totals.totalOutstanding)}
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2EAE5] dark:border-[#1E3328]">
              <h3 className="font-display text-base font-bold">Cross-Broker Farmer Collection &amp; Payout Ledger</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2EAE5] dark:border-[#1E3328] text-left text-xs font-semibold text-[#5C7065] bg-[#FAFBF9] dark:bg-[#13221B]">
                    <th className="py-3 px-5">Farmer</th>
                    <th className="py-3 px-4">Broker</th>
                    <th className="py-3 px-4 text-right">Sessions</th>
                    <th className="py-3 px-4 text-right">Coconuts</th>
                    <th className="py-3 px-4 text-right">Value</th>
                    <th className="py-3 px-4 text-right">Paid</th>
                    <th className="py-3 px-5 text-right">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026]">
                  {report.farmerReport.map((row) => (
                    <tr key={row.id}>
                      <td className="py-3 px-5">
                        <div className="font-semibold">{row.farmer_name}</div>
                        <div className="font-mono text-xs text-[#5C7065]">{row.farmer_code}</div>
                      </td>
                      <td className="py-3 px-4 text-xs">{row.broker_name || '—'}</td>
                      <td className="py-3 px-4 text-right font-mono">{row.sessions}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold">{formatNumber(row.total_coconuts)}</td>
                      <td className="py-3 px-4 text-right font-mono">{formatINR(row.total_value)}</td>
                      <td className="py-3 px-4 text-right font-mono text-[#2E7D32] dark:text-[#84CC16]">
                        {formatINR(row.total_paid)}
                      </td>
                      <td className="py-3 px-5 text-right font-mono font-bold text-amber-700 dark:text-amber-400">
                        {formatINR(row.outstanding_balance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
