import { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  FileImage,
  FileText,
  History,
  IndianRupee,
  RefreshCw,
  Shield,
  Sprout,
  Users,
} from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { formatDate, formatINR, formatNumber } from '../../lib/format.ts';
import type { AdminDashboardData, NavPage } from '../../types/index.ts';

interface AdminDashboardViewProps {
  onNavigate: (page: NavPage) => void;
}

const DATE_RANGES = [
  { id: 'all', label: 'All Time' },
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: '7d', label: 'Last 7 Days' },
  { id: '30d', label: 'Last 30 Days' },
  { id: 'month', label: 'This Month' },
  { id: 'year', label: 'This Year' },
  { id: 'custom', label: 'Custom Range' },
] as const;

export function AdminDashboardView({ onNavigate }: AdminDashboardViewProps) {
  const [range, setRange] = useState<string>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chartTab, setChartTab] = useState<'daily' | 'monthly' | 'byBroker' | 'byFarmer' | 'byFarm'>('daily');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ range });
      if (range === 'custom') {
        if (fromDate) params.set('from', fromDate);
        if (toDate) params.set('to', toDate);
      }
      const res = await apiRequest<AdminDashboardData>(`/api/admin/dashboard?${params.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Super Admin analytics.');
    } finally {
      setLoading(false);
    }
  }, [range, fromDate, toDate]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-36 rounded-3xl coco-hero-stage animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-28 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-8 rounded-2xl bg-white dark:bg-[#101C16] border border-red-200 dark:border-red-900/50 text-center space-y-3">
        <p className="text-sm text-red-700 dark:text-red-400">{error || 'Unable to load platform dashboard.'}</p>
        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#143D2B] text-white text-sm font-semibold cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          Retry
        </button>
      </div>
    );
  }

  const s = data.stats;
  const kpiCards = [
    {
      label: 'Total Brokers',
      value: formatNumber(s.totalBrokers),
      sub: `${formatNumber(s.activeBrokers)} active accounts`,
      icon: Building2,
      page: 'admin_brokers' as NavPage,
    },
    {
      label: 'Total Farmers',
      value: formatNumber(s.totalFarmers),
      sub: `${formatNumber(s.totalFarms)} registered farms`,
      icon: Users,
      page: 'admin_farmers' as NavPage,
    },
    {
      label: 'Harvest Sessions',
      value: formatNumber(s.totalSessions),
      sub: `${formatNumber(s.totalCoconuts)} coconuts collected`,
      icon: Sprout,
      page: 'admin_sessions' as NavPage,
    },
    {
      label: 'Total Harvest Value',
      value: formatINR(s.totalHarvestValue),
      sub: `${formatNumber(s.totalPaymentsCount)} payment transactions`,
      icon: IndianRupee,
      page: 'admin_payments' as NavPage,
    },
    {
      label: 'Total Amount Paid',
      value: formatINR(s.totalAmountPaid),
      sub: 'Verified farmer payouts',
      icon: CheckCircle2,
      page: 'admin_payments' as NavPage,
    },
    {
      label: 'Pending Payments',
      value: formatINR(s.pendingPayments),
      sub: s.pendingPayments > 0 ? 'Outstanding platform dues' : 'All accounts settled',
      highlight: s.pendingPayments > 0,
      icon: History,
      page: 'admin_payments' as NavPage,
    },
    {
      label: 'Uploaded Media & Receipts',
      value: formatNumber(s.totalUploadedMedia),
      sub: `${formatNumber(s.totalReceipts)} receipts · ${formatNumber(s.totalReportsExported)} reports`,
      icon: FileImage,
      page: 'admin_media' as NavPage,
    },
    {
      label: 'Active Alerts',
      value: formatNumber(s.activeAlerts),
      sub: s.activeAlerts > 0 ? 'Requires admin review' : 'No open anomalies',
      highlight: s.activeAlerts > 0,
      icon: AlertTriangle,
      page: 'admin_alerts' as NavPage,
    },
  ];

  const activeSeries =
    chartTab === 'daily'
      ? data.charts.daily
      : chartTab === 'monthly'
        ? data.charts.monthly
        : chartTab === 'byBroker'
          ? data.charts.byBroker.map((b) => ({ label: b.name, coconuts: b.coconuts, value: b.value }))
          : chartTab === 'byFarmer'
            ? data.charts.byFarmer.map((f) => ({ label: f.name, coconuts: f.coconuts, value: f.value }))
            : data.charts.byFarm.map((fm) => ({ label: fm.name, coconuts: fm.coconuts, value: fm.value }));

  const paymentSplitTotal = data.charts.paymentSplit.reduce((acc, item) => acc + item.value, 0);

  return (
    <div className="space-y-7">
      {/* Executive Super Admin Banner */}
      <section className="relative rounded-3xl coco-hero-stage text-white p-6 sm:p-8 border border-[#24533C] overflow-hidden">
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#BEF264]">
              <Shield className="w-4 h-4" />
              <span>Centralized Super Admin Command Center</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
              Platform-Wide Coconut Harvest &amp; Payout Intelligence
            </h2>
            <p className="text-xs sm:text-sm text-[#CBE2D5] max-w-2xl">
              Live database-driven overview across all brokers, farmers, GPS-linked farms, counting sessions,
              private media storage, and financial settlements.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/16 border border-white/15 text-xs sm:text-sm font-semibold text-white cursor-pointer self-start lg:self-center shrink-0"
          >
            <RefreshCw className={`w-4 h-4 text-[#BEF264] ${loading ? 'animate-spin' : ''}`} />
            Refresh Live Data
          </button>
        </div>
      </section>

      {/* Date Range Filters */}
      <div className="p-4 rounded-2xl bg-white dark:bg-[#101C16] border border-[#DDE8E1] dark:border-[#1E3328] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {DATE_RANGES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setRange(item.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                range === item.id
                  ? 'bg-[#143D2B] dark:bg-[#84CC16] text-white dark:text-[#071A12]'
                  : 'bg-[#F2F6F3] dark:bg-[#172820] text-[#44594E] dark:text-[#A9BEB2] hover:text-[#0F1F17] dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {range === 'custom' && (
          <div className="flex items-center gap-2 text-xs">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              aria-label="From date"
              className="h-9 px-2.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] font-mono text-xs"
            />
            <span className="text-[#5C7065]">to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label="To date"
              className="h-9 px-2.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] font-mono text-xs"
            />
          </div>
        )}
      </div>

      {/* 8 Database-Driven KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigate(card.page)}
              className="coco-kpi-lift text-left p-5 rounded-2xl bg-white dark:bg-[#101C16] border border-[#DDE8E1] dark:border-[#1E3328] flex items-start justify-between gap-3 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#52695D] dark:text-[#8FA89A]">{card.label}</div>
                <div
                  className={`mt-2 font-mono text-2xl font-bold tabular-nums tracking-tight ${
                    card.highlight ? 'text-amber-700 dark:text-amber-400' : 'text-[#0F1F17] dark:text-white'
                  }`}
                >
                  {card.value}
                </div>
                <div className="mt-1 text-xs text-[#647B6E] dark:text-[#829C8E] truncate">{card.sub}</div>
              </div>
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  card.highlight
                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200/70'
                    : 'bg-[#ECF6EE] dark:bg-[#162C21] text-[#1D5B3A] dark:text-[#84CC16] border border-[#D4E8D9] dark:border-[#244535]'
                }`}
              >
                <Icon className="w-5 h-5" />
              </div>
            </button>
          );
        })}
      </section>

      {/* Main Analytics Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-8 p-6 rounded-2xl bg-white dark:bg-[#101C16] border border-[#DDE8E1] dark:border-[#1E3328]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h3 className="font-display text-base font-bold">Platform Collection Breakdown</h3>
              <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
                Verified coconuts across daily, monthly, broker, farmer, and farm dimensions
              </p>
            </div>
            <div className="inline-flex flex-wrap p-1 rounded-xl bg-[#EAF2EC] dark:bg-[#172820]">
              {(
                [
                  { id: 'daily', label: 'Daily' },
                  { id: 'monthly', label: 'Monthly' },
                  { id: 'byBroker', label: 'Brokers' },
                  { id: 'byFarmer', label: 'Farmers' },
                  { id: 'byFarm', label: 'Farms' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setChartTab(tab.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                    chartTab === tab.id
                      ? 'bg-[#143D2B] dark:bg-[#84CC16] text-white dark:text-[#071A12]'
                      : 'text-[#52695D] dark:text-[#9CB3A6]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {activeSeries.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-[#5C7065] dark:text-[#8FA89A]">
              No completed harvest sessions recorded for this dimension yet.
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {chartTab === 'daily' ? (
                  <AreaChart data={activeSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="adminCocoGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2E7D32" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#84CC16" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#DCE7E0" strokeOpacity={0.6} vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#647B6E' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#647B6E' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0A2218',
                        border: '1px solid rgba(132, 204, 22, 0.35)',
                        borderRadius: '12px',
                        color: '#FFFFFF',
                        fontSize: '12px',
                      }}
                      formatter={(val: unknown) => [`${formatNumber(Number(val))} coconuts`, 'Collected']}
                    />
                    <Area type="monotone" dataKey="coconuts" stroke="#2E7D32" strokeWidth={2.5} fill="url(#adminCocoGrad)" />
                  </AreaChart>
                ) : (
                  <BarChart data={activeSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#DCE7E0" strokeOpacity={0.6} vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#647B6E' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#647B6E' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0A2218',
                        border: '1px solid rgba(132, 204, 22, 0.35)',
                        borderRadius: '12px',
                        color: '#FFFFFF',
                        fontSize: '12px',
                      }}
                      formatter={(val: unknown) => [`${formatNumber(Number(val))} coconuts`, 'Collected']}
                    />
                    <Bar dataKey="coconuts" fill="#2E7D32" radius={[6, 6, 0, 0]} maxBarSize={44} />
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Paid vs Pending Pie Split */}
        <div className="xl:col-span-4 p-6 rounded-2xl bg-white dark:bg-[#101C16] border border-[#DDE8E1] dark:border-[#1E3328] flex flex-col justify-between">
          <div>
            <h3 className="font-display text-base font-bold">Paid vs Pending Settlements</h3>
            <p className="text-xs text-[#5C7065] dark:text-[#8FA89A] mt-0.5">
              Real-time financial settlement ratio across all brokers
            </p>
          </div>

          {paymentSplitTotal === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-[#5C7065] dark:text-[#8FA89A]">
              No completed harvest value recorded yet.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.charts.paymentSplit}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={84}
                    paddingAngle={4}
                  >
                    <Cell fill="#2E7D32" />
                    <Cell fill="#D97706" />
                  </Pie>
                  <Tooltip
                    formatter={(val: unknown) => formatINR(Number(val))}
                    contentStyle={{
                      backgroundColor: '#0A2218',
                      border: 'none',
                      borderRadius: '10px',
                      color: '#FFFFFF',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#EDF2EF] dark:border-[#1D3026] text-xs">
            <div>
              <div className="text-[#5C7065] dark:text-[#8FA89A]">Paid</div>
              <div className="font-mono font-bold text-[#2E7D32] dark:text-[#84CC16] mt-0.5">
                {formatINR(s.totalAmountPaid)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[#5C7065] dark:text-[#8FA89A]">Pending</div>
              <div className="font-mono font-bold text-amber-700 dark:text-amber-400 mt-0.5">
                {formatINR(s.pendingPayments)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Sessions & Recent Audit Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 rounded-2xl bg-white dark:bg-[#101C16] border border-[#DDE8E1] dark:border-[#1E3328] overflow-hidden">
          <div className="px-6 py-4 flex items-center justify-between border-b border-[#E2EAE5] dark:border-[#1E3328]">
            <div>
              <h3 className="font-display text-base font-bold">Latest Platform Harvest Sessions</h3>
              <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Live cross-broker harvest feed</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('admin_sessions')}
              className="text-xs font-semibold text-[#2E7D32] dark:text-[#84CC16] hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>
          {data.recentSessions.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#5C7065]">No harvest sessions recorded yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E2EAE5] dark:border-[#1E3328] text-left text-[#5C7065] dark:text-[#8FA89A] bg-[#FAFBF9] dark:bg-[#13221B]">
                    <th className="py-3 px-4">Session &amp; Broker</th>
                    <th className="py-3 px-3">Farmer</th>
                    <th className="py-3 px-3 text-right">Qty</th>
                    <th className="py-3 px-3 text-right">Value</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026]">
                  {data.recentSessions.slice(0, 8).map((sess) => (
                    <tr key={sess.id}>
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold">{sess.session_code}</div>
                        <div className="text-[11px] text-[#5C7065] dark:text-[#8FA89A]">{sess.broker_name}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold">{sess.farmer_name}</div>
                        <div className="text-[11px] text-[#5C7065] dark:text-[#8FA89A]">
                          {formatDate(sess.collection_date)}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold tabular-nums">
                        {formatNumber(sess.coconut_count)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums">
                        {formatINR(sess.total_amount)}
                      </td>
                      <td className="py-3 px-4 font-semibold">
                        <span
                          className={
                            sess.payment_status === 'Paid'
                              ? 'text-[#2E7D32] dark:text-[#84CC16]'
                              : 'text-amber-700 dark:text-amber-400'
                          }
                        >
                          {sess.session_status === 'Completed' ? sess.payment_status : sess.session_status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="xl:col-span-5 rounded-2xl bg-white dark:bg-[#101C16] border border-[#DDE8E1] dark:border-[#1E3328] overflow-hidden">
          <div className="px-6 py-4 flex items-center justify-between border-b border-[#E2EAE5] dark:border-[#1E3328]">
            <div>
              <h3 className="font-display text-base font-bold">Recent Audit Activity</h3>
              <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Immutable system &amp; broker log</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('admin_logs')}
              className="text-xs font-semibold text-[#2E7D32] dark:text-[#84CC16] hover:underline cursor-pointer"
            >
              All Logs
            </button>
          </div>
          {data.recentActivity.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#5C7065]">No audit events logged yet.</div>
          ) : (
            <div className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026] max-h-[380px] overflow-y-auto">
              {data.recentActivity.slice(0, 10).map((log) => (
                <div key={log.id} className="p-3.5 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#143D2B] dark:text-[#BEF264]">
                      {log.action}
                    </span>
                    <span className="text-[11px] font-mono text-[#6A7F73]">
                      {new Date(log.created_at).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="text-[#374E42] dark:text-[#B9CFC3]">{log.description}</p>
                  <div className="text-[11px] text-[#6A7F73]">
                    {log.user_name || log.user_email || 'System'} ({log.user_role})
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
