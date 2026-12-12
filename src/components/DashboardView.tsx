import { useEffect, useState, useCallback } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  UserPlus,
  ScanEye,
  History,
  BarChart3,
  ArrowUpRight,
  FlaskConical,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { formatDate, formatINR, formatNumber } from '../lib/format.ts';
import { t } from '../lib/i18n.ts';
import type { DashboardData, HarvestingSession, NavPage, User } from '../types/index.ts';

interface DashboardViewProps {
  user: User;
  onNavigate: (page: NavPage) => void;
  onOpenReceipt: (session: HarvestingSession) => void;
  onStartQuickFarmer: () => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
  onActiveSessionChange: (hasActive: boolean) => void;
}

export function DashboardView({
  user,
  onNavigate,
  onOpenReceipt,
  onStartQuickFarmer,
  onToast,
  onActiveSessionChange,
}: DashboardViewProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chartPeriod, setChartPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [includeDemo, setIncludeDemo] = useState(true);
  const [demoBusy, setDemoBusy] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<DashboardData>(`/api/dashboard?includeDemo=${includeDemo}`);
      setData(res);
      onActiveSessionChange(Boolean(res.activeSession));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard analytics.');
    } finally {
      setLoading(false);
    }
  }, [includeDemo, onActiveSessionChange]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleSeedDemo = async () => {
    setDemoBusy(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/demo/seed', { method: 'POST' });
      onToast('success', res.message);
      await loadDashboard();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not load demo data.');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleClearDemo = async () => {
    setDemoBusy(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/demo/clear', { method: 'DELETE' });
      onToast('info', res.message);
      await loadDashboard();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not remove demo data.');
    } finally {
      setDemoBusy(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-28 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] animate-pulse"
            />
          ))}
        </div>
        <div className="h-80 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 rounded-2xl bg-white dark:bg-[#101C16] border border-red-200 dark:border-red-900/50 text-center space-y-3">
        <p className="text-sm text-red-700 dark:text-red-400">{error || 'Dashboard data unavailable.'}</p>
        <button
          type="button"
          onClick={() => void loadDashboard()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#143D2B] text-white text-sm font-medium"
        >
          <RefreshCw className="w-4 h-4" />
          Retry
        </button>
      </div>
    );
  }

  const activeSeries = data.charts[chartPeriod];

  const kpis = [
    {
      label: t(user.language, 'totalFarmers'),
      value: formatNumber(data.summary.totalFarmers),
      sub: data.summary.demoFarmers > 0 ? `Includes ${data.summary.demoFarmers} sample demo` : 'Active farmer registry',
    },
    {
      label: t(user.language, 'coconutsToday'),
      value: formatNumber(data.summary.coconutsToday),
      sub: 'Confirmed harvest count today',
    },
    {
      label: t(user.language, 'coconutsMonth'),
      value: formatNumber(data.summary.coconutsThisMonth),
      sub: `${formatNumber(data.summary.totalCoconutsAllTime)} all-time collected`,
    },
    {
      label: t(user.language, 'totalPayment'),
      value: formatINR(data.summary.totalPaymentAmount),
      sub: `${formatINR(data.summary.totalPaidAmount)} paid to farmers`,
    },
    {
      label: t(user.language, 'pendingPayments'),
      value: formatINR(data.summary.pendingPayments),
      sub: data.summary.pendingPayments > 0 ? 'Outstanding balance payable' : 'All farmer dues settled',
      highlight: data.summary.pendingPayments > 0,
    },
    {
      label: t(user.language, 'completedSessions'),
      value: formatNumber(data.summary.completedSessions),
      sub: 'Permanently saved harvest sessions',
    },
  ];

  return (
    <div className="space-y-8">
      {/* Active Session Recovery Banner */}
      {data.activeSession && (
        <div className="p-4 sm:p-5 rounded-2xl bg-[#143D2B] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-medium text-[#BEF264]">Active Harvesting Session In Progress</div>
            <p className="font-display text-base sm:text-lg font-semibold">
              {data.activeSession.farmer_name}{' '}
              <span className="font-mono text-sm font-normal text-[#C6DFD1]">
                ({data.activeSession.farmer_code} · {data.activeSession.session_code})
              </span>
            </p>
            <p className="text-xs text-[#D5E7DD]">
              Current count:{' '}
              <span className="font-mono font-semibold tabular-nums text-white">
                {formatNumber(data.activeSession.coconut_count)} coconuts
              </span>{' '}
              · Rate: {formatINR(data.activeSession.rate_per_coconut)}/coconut
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('counter')}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#84CC16] hover:bg-[#65A30D] text-[#0B261B] font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Resume Counting
            <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Quick Actions & Demo Mode Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onStartQuickFarmer}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-[#101C16] border border-[#D8E3DC] dark:border-[#243B30] hover:border-[#2E7D32] text-sm font-semibold text-[#143D2B] dark:text-[#ECF2EE] transition-colors cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4 text-[#2E7D32] dark:text-[#84CC16]" />
            Add New Farmer
          </button>
          <button
            type="button"
            onClick={() => onNavigate('counter')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#143D2B] hover:bg-[#1B4D3E] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <ScanEye className="w-4 h-4 text-[#BEF264]" />
            Start Coconut Counting
          </button>
          <button
            type="button"
            onClick={() => onNavigate('sessions')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-[#101C16] border border-[#D8E3DC] dark:border-[#243B30] hover:border-[#2E7D32] text-sm font-semibold text-[#143D2B] dark:text-[#ECF2EE] transition-colors cursor-pointer whitespace-nowrap"
          >
            <History className="w-4 h-4 text-[#2E7D32] dark:text-[#84CC16]" />
            Harvesting Records
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-[#101C16] border border-[#D8E3DC] dark:border-[#243B30] hover:border-[#2E7D32] text-sm font-semibold text-[#143D2B] dark:text-[#ECF2EE] transition-colors cursor-pointer whitespace-nowrap"
          >
            <BarChart3 className="w-4 h-4 text-[#2E7D32] dark:text-[#84CC16]" />
            Generate Reports
          </button>
        </div>

        {/* Explicit Sample Demo Data Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {!data.hasDemoData ? (
            <button
              type="button"
              disabled={demoBusy}
              onClick={handleSeedDemo}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#EEF5EF] dark:bg-[#162920] border border-[#CDE0D2] dark:border-[#254435] hover:bg-[#E2EFE5] text-xs font-semibold text-[#143D2B] dark:text-[#BEF264] transition-colors cursor-pointer whitespace-nowrap"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              {demoBusy ? 'Loading Sample Data...' : 'Load Sample Demo Data (Farmers A, B, C)'}
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIncludeDemo((v) => !v)}
                className="px-3 py-2 rounded-xl bg-white dark:bg-[#101C16] border border-[#D8E3DC] dark:border-[#243B30] text-xs font-medium text-[#374E42] dark:text-[#B9CFC3] hover:border-[#2E7D32] cursor-pointer whitespace-nowrap"
              >
                {includeDemo ? 'Showing Real + Sample Demo' : 'Showing Real Records Only'}
              </button>
              <button
                type="button"
                disabled={demoBusy}
                onClick={handleClearDemo}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#101C16] border border-[#E5D5D5] dark:border-[#3D2525] text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear Sample Data
              </button>
            </div>
          )}
        </div>
      </div>

      {/* KPI Summary Grid */}
      <section aria-label="Harvest Business Summary" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {kpis.map((item) => (
          <div
            key={item.label}
            className="p-5 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328]"
          >
            <div className="text-xs font-medium text-[#5C7065] dark:text-[#8FA89A]">{item.label}</div>
            <div
              className={`mt-2 font-mono text-2xl sm:text-3xl font-bold tabular-nums tracking-tight ${
                item.highlight
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-[#0F1F17] dark:text-white'
              }`}
            >
              {item.value}
            </div>
            <div className="mt-1.5 text-xs text-[#6A7F73] dark:text-[#829C8E]">{item.sub}</div>
          </div>
        ))}
      </section>

      {/* Collection Chart + Top Farmer Performance */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-8 p-6 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F1F17] dark:text-white">
                Collection Overview
              </h2>
              <p className="text-xs text-[#5C7065] dark:text-[#8FA89A] mt-0.5">
                Confirmed coconut volume from completed harvesting sessions
              </p>
            </div>
            <div className="inline-flex p-1 rounded-xl bg-[#EEF3F0] dark:bg-[#172820] self-start">
              {(['daily', 'weekly', 'monthly'] as const).map((period) => (
                <button
                  key={period}
                  type="button"
                  onClick={() => setChartPeriod(period)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer whitespace-nowrap ${
                    chartPeriod === period
                      ? 'bg-white dark:bg-[#20382D] text-[#143D2B] dark:text-white shadow-xs'
                      : 'text-[#5C7065] dark:text-[#9CB3A6] hover:text-[#0F1F17]'
                  }`}
                >
                  {period}
                </button>
              ))}
            </div>
          </div>

          {activeSeries.length === 0 || activeSeries.every((p) => p.coconuts === 0) ? (
            <div className="h-64 flex flex-col items-center justify-center text-center px-4">
              <p className="text-sm font-medium text-[#374E42] dark:text-[#B9CFC3]">
                No completed harvest sessions in this period yet.
              </p>
              <p className="text-xs text-[#6A7F73] dark:text-[#829C8E] mt-1 max-w-sm">
                Start a farmer counting session or load Sample Demo Data above to visualize collection volume.
              </p>
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={activeSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="cocoGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2E7D32" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#2E7D32" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2EAE5" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#6A7F73' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#6A7F73' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#143D2B',
                      border: 'none',
                      borderRadius: '10px',
                      color: '#FFFFFF',
                      fontSize: '12px',
                    }}
                    formatter={(val: unknown, name: unknown) => [
                      name === 'coconuts' ? `${formatNumber(Number(val))} coconuts` : formatINR(Number(val)),
                      name === 'coconuts' ? 'Coconuts' : 'Value',
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="coconuts"
                    stroke="#143D2B"
                    strokeWidth={2.2}
                    fill="url(#cocoGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Top Farmer Performance */}
        <div className="xl:col-span-4 p-6 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F1F17] dark:text-white">
                Top Farmers
              </h2>
              <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">By total coconuts collected</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('farmers')}
              className="text-xs font-semibold text-[#2E7D32] dark:text-[#84CC16] hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>

          {data.topFarmers.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-10">
              <p className="text-sm text-[#5C7065] dark:text-[#8FA89A]">No farmers registered yet.</p>
              <button
                type="button"
                onClick={onStartQuickFarmer}
                className="mt-3 px-3.5 py-2 rounded-xl bg-[#143D2B] text-white text-xs font-semibold cursor-pointer"
              >
                Register First Farmer
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026]">
              {data.topFarmers.map((farmer, index) => (
                <div key={farmer.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-[#6A7F73] dark:text-[#829C8E] w-4">
                        {index + 1}.
                      </span>
                      <span className="text-sm font-semibold text-[#0F1F17] dark:text-white truncate">
                        {farmer.farmer_name}
                      </span>
                    </div>
                    <div className="pl-6 text-xs text-[#6A7F73] dark:text-[#829C8E] truncate">
                      {farmer.farmer_code} · {farmer.village}
                      {farmer.is_demo === 1 ? ' · Sample' : ''}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-sm font-bold tabular-nums text-[#143D2B] dark:text-[#BEF264]">
                      {formatNumber(farmer.total_coconuts)}
                    </div>
                    <div className="font-mono text-xs tabular-nums text-[#5C7065] dark:text-[#8FA89A]">
                      {formatINR(farmer.total_amount)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Harvesting Activity Table */}
      <section className="rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] overflow-hidden">
        <div className="px-6 py-4 flex items-center justify-between border-b border-[#E2EAE5] dark:border-[#1E3328]">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F1F17] dark:text-white">
              Recent Harvesting Activity
            </h2>
            <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
              Latest farmer-wise collection sessions stored in your database
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('sessions')}
            className="text-xs font-semibold text-[#2E7D32] dark:text-[#84CC16] hover:underline cursor-pointer whitespace-nowrap"
          >
            Full History
          </button>
        </div>

        {data.recentSessions.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-[#374E42] dark:text-[#B9CFC3]">
              No harvesting sessions recorded yet.
            </p>
            <p className="text-xs text-[#6A7F73] dark:text-[#829C8E]">
              Register a farmer and start your first AI or manual coconut count.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2EAE5] dark:border-[#1E3328] text-left text-xs font-semibold text-[#5C7065] dark:text-[#8FA89A] bg-[#FAFBF9] dark:bg-[#13221B]">
                  <th className="py-3 px-5">Farmer</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4 text-right">Coconuts</th>
                  <th className="py-3 px-4 text-right">Rate</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026]">
                {data.recentSessions.map((session) => (
                  <tr
                    key={session.id}
                    className="hover:bg-[#F7FAF8] dark:hover:bg-[#15241D] transition-colors"
                  >
                    <td className="py-3.5 px-5">
                      <div className="font-semibold text-[#0F1F17] dark:text-white">
                        {session.farmer_name}
                      </div>
                      <div className="text-xs text-[#6A7F73] dark:text-[#829C8E] font-mono">
                        {session.farmer_code} · {session.session_code}
                        {session.is_demo === 1 ? ' · Sample' : ''}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-[#44594E] dark:text-[#B5C9BE]">
                      {formatDate(session.collection_date)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums">
                      {formatNumber(session.coconut_count)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#5C7065] dark:text-[#9CB3A6]">
                      {formatINR(session.rate_per_coconut)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums">
                      {formatINR(session.total_amount)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          session.session_status !== 'Completed'
                            ? 'text-blue-700 dark:text-blue-400'
                            : session.payment_status === 'Paid'
                              ? 'text-[#2E7D32] dark:text-[#84CC16]'
                              : session.payment_status === 'Partially Paid'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {session.session_status === 'Completed'
                          ? session.payment_status
                          : session.session_status}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      {session.session_status === 'Completed' ? (
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(session)}
                          className="text-xs font-semibold text-[#143D2B] dark:text-[#84CC16] hover:underline cursor-pointer"
                        >
                          View Receipt
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onNavigate('counter')}
                          className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          Resume
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
