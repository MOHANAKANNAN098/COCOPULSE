import { useEffect, useState, useCallback } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import {
  exportReportsCSV,
  exportReportsExcel,
  exportReportsPDF,
  formatINR,
  formatNumber,
} from '../lib/format.ts';
import type { ReportData, User } from '../types/index.ts';

interface ReportsViewProps {
  user: User;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function ReportsView({ user, onToast }: ReportsViewProps) {
  const [report, setReport] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [includeDemo, setIncludeDemo] = useState(true);
  const [chartTab, setChartTab] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('includeDemo', String(includeDemo));
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);
      const res = await apiRequest<ReportData>(`/api/reports?${params.toString()}`);
      setReport(res);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load reports.');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, includeDemo, onToast]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const dateRangeLabel =
    fromDate || toDate ? `${fromDate || 'Start'} to ${toDate || 'Present'}` : 'All Time';

  const handleExportPdf = () => {
    if (!report) return;
    exportReportsPDF(report, user, dateRangeLabel);
    onToast('success', 'Exported harvest & payment report as PDF.');
  };

  const handleExportExcel = () => {
    if (!report) return;
    exportReportsExcel(report);
    onToast('success', 'Exported report workbook as Excel (.xlsx).');
  };

  const handleExportCsv = () => {
    if (!report) return;
    exportReportsCSV(report);
    onToast('success', 'Exported farmer collection & payment ledger as CSV.');
  };

  const chartSeries = report ? report[chartTab] : [];

  return (
    <div className="space-y-6">
      {/* Report Filters & Export Controls */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs">
            <label className="text-[#5C7065] dark:text-[#8FA89A] font-medium">From</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="h-9 px-2.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] font-mono text-xs"
            />
          </div>
          <div className="flex items-center gap-2 text-xs">
            <label className="text-[#5C7065] dark:text-[#8FA89A] font-medium">To</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="h-9 px-2.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] font-mono text-xs"
            />
          </div>
          {(fromDate || toDate) && (
            <button
              type="button"
              onClick={() => {
                setFromDate('');
                setToDate('');
              }}
              className="text-xs font-semibold text-[#2E7D32] dark:text-[#84CC16] hover:underline cursor-pointer"
            >
              Reset Dates
            </button>
          )}
          <label className="inline-flex items-center gap-2 text-xs text-[#44594E] dark:text-[#A9BEB2] cursor-pointer ml-1">
            <input
              type="checkbox"
              checked={includeDemo}
              onChange={(e) => setIncludeDemo(e.target.checked)}
            />
            <span>Include Sample Demo</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!report}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#143D2B] hover:bg-[#1B4D3E] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5 text-[#BEF264]" />
            Export PDF
          </button>
          <button
            type="button"
            disabled={!report}
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-white dark:bg-[#15241D] border border-[#D4DFD8] dark:border-[#274034] hover:border-[#2E7D32] disabled:opacity-50 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#2E7D32] dark:text-[#84CC16]" />
            Export Excel
          </button>
          <button
            type="button"
            disabled={!report}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-white dark:bg-[#15241D] border border-[#D4DFD8] dark:border-[#274034] hover:border-[#2E7D32] disabled:opacity-50 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {loading || !report ? (
        <div className="p-10 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] text-center text-sm text-[#5C7065]">
          Calculating analytics from database...
        </div>
      ) : (
        <>
          {/* Summary Totals */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328]">
              <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Total Coconuts</div>
              <div className="font-mono text-2xl font-bold tabular-nums mt-1">
                {formatNumber(report.totals.totalCoconuts)}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328]">
              <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Collection Value</div>
              <div className="font-mono text-2xl font-bold tabular-nums mt-1">
                {formatINR(report.totals.totalCollectionValue)}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328]">
              <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Amount Paid</div>
              <div className="font-mono text-2xl font-bold tabular-nums text-[#2E7D32] dark:text-[#84CC16] mt-1">
                {formatINR(report.totals.totalReceived)}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328]">
              <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Outstanding</div>
              <div className="font-mono text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-400 mt-1">
                {formatINR(report.totals.totalOutstanding)}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] col-span-2 lg:col-span-1">
              <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Completed Sessions</div>
              <div className="font-mono text-2xl font-bold tabular-nums mt-1">
                {formatNumber(report.totals.totalSessions)}
              </div>
            </div>
          </div>

          {/* Daily / Weekly / Monthly Bar Chart */}
          <div className="p-6 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <div>
                <h2 className="font-display text-base font-bold">Collection Trend ({chartTab})</h2>
                <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
                  Aggregated coconut quantities from completed sessions
                </p>
              </div>
              <div className="inline-flex p-1 rounded-xl bg-[#EEF3F0] dark:bg-[#172820] self-start">
                {(['daily', 'weekly', 'monthly'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setChartTab(tab)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer whitespace-nowrap ${
                      chartTab === tab
                        ? 'bg-white dark:bg-[#20382D] text-[#143D2B] dark:text-white shadow-xs'
                        : 'text-[#5C7065] dark:text-[#9CB3A6]'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            {chartSeries.length === 0 ? (
              <div className="h-60 flex items-center justify-center text-xs text-[#5C7065] dark:text-[#8FA89A]">
                No completed harvesting sessions available for this date filter.
              </div>
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartSeries} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2EAE5" vertical={false} />
                    <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#6A7F73' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#6A7F73' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#143D2B',
                        border: 'none',
                        borderRadius: '10px',
                        color: '#FFFFFF',
                        fontSize: '12px',
                      }}
                      formatter={(val: unknown) => [`${formatNumber(Number(val))} coconuts`, 'Collected']}
                    />
                    <Bar dataKey="coconuts" fill="#2E7D32" radius={[6, 6, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Farmer-Wise Collection & Payment Report Table */}
          <div className="rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2EAE5] dark:border-[#1E3328]">
              <h2 className="font-display text-base font-bold">
                Farmer-Wise Collection &amp; Payment Report
              </h2>
              <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
                Complete per-farmer separation of volume, payout value, amount received, and pending balance
              </p>
            </div>

            {report.farmerReport.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#5C7065] dark:text-[#8FA89A]">
                No farmer harvest records found in this range.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E2EAE5] dark:border-[#1E3328] text-left text-xs font-semibold text-[#5C7065] dark:text-[#8FA89A] bg-[#FAFBF9] dark:bg-[#13221B]">
                      <th className="py-3 px-5">Farmer</th>
                      <th className="py-3 px-4">Location</th>
                      <th className="py-3 px-4 text-right">Sessions</th>
                      <th className="py-3 px-4 text-right">Total Coconuts</th>
                      <th className="py-3 px-4 text-right">Total Value</th>
                      <th className="py-3 px-4 text-right">Paid Amount</th>
                      <th className="py-3 px-5 text-right">Outstanding</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026]">
                    {report.farmerReport.map((row) => (
                      <tr key={row.id} className="hover:bg-[#F7FAF8] dark:hover:bg-[#15241D]">
                        <td className="py-3.5 px-5">
                          <div className="font-semibold">{row.farmer_name}</div>
                          <div className="text-xs font-mono text-[#5C7065] dark:text-[#8FA89A]">
                            {row.farmer_code}
                            {row.is_demo === 1 ? ' · Sample' : ''}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#44594E] dark:text-[#B5C9BE]">
                          {row.village}, {row.district}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">{row.sessions}</td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold tabular-nums">
                          {formatNumber(row.total_coconuts)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums">
                          {formatINR(row.total_value)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#2E7D32] dark:text-[#84CC16]">
                          {formatINR(row.total_paid)}
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono font-bold tabular-nums">
                          <span
                            className={
                              Number(row.outstanding_balance) > 0
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-[#2E7D32] dark:text-[#84CC16]'
                            }
                          >
                            {formatINR(row.outstanding_balance)}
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
      )}
    </div>
  );
}
