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
  Users,
  Sprout,
  CalendarDays,
  IndianRupee,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { formatDate, formatINR, formatNumber } from '../lib/format.ts';
import { t } from '../lib/i18n.ts';
import type { DashboardData, HarvestingSession, NavPage, User } from '../types/index.ts';
import { CocoPulse3DStage } from './CocoPulse3DStage.tsx';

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
        <div className="h-64 rounded-3xl coco-hero-stage animate-pulse" />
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
      icon: Users,
    },
    {
      label: t(user.language, 'coconutsToday'),
      value: formatNumber(data.summary.coconutsToday),
      sub: 'Confirmed harvest count today',
      icon: Sprout,
    },
    {
      label: t(user.language, 'coconutsMonth'),
      value: formatNumber(data.summary.coconutsThisMonth),
      sub: `${formatNumber(data.summary.totalCoconutsAllTime)} all-time collected`,
      icon: CalendarDays,
    },
    {
      label: t(user.language, 'totalPayment'),
      value: formatINR(data.summary.totalPaymentAmount),
      sub: `${formatINR(data.summary.totalPaidAmount)} paid to farmers`,
      icon: IndianRupee,
    },
    {
      label: t(user.language, 'pendingPayments'),
      value: formatINR(data.summary.pendingPayments),
      sub: data.summary.pendingPayments > 0 ? 'Outstanding balance payable' : 'All farmer dues settled',
      highlight: data.summary.pendingPayments > 0,
      icon: Clock,
    },
    {
      label: t(user.language, 'completedSessions'),
      value: formatNumber(data.summary.completedSessions),
      sub: 'Permanently saved harvest sessions',
      icon: CheckCircle2,
    },
  ];

  return (
    <div className="space-y-7">
      {/* Executive 3D Harvest Command Banner */}
      <section className="relative rounded-3xl coco-hero-stage text-white overflow-hidden border border-[#24533C]">
        {/* Crisp Architectural Topographic Overlay inside Hero */}
        <svg
          className="pointer-events-none absolute inset-0 w-full h-full opacity-25"
          xmlns="http://www.w3.org/2000/svg"
          preserveAspectRatio="xMidYMid slice"
          viewBox="0 0 1200 380"
          aria-hidden="true"
        >
          <g fill="none" stroke="#84CC16" strokeOpacity="0.32" strokeWidth="1">
            <path d="M-40 310 C 220 220, 480 350, 820 230 C 980 175, 1100 225, 1240 165" />
            <path d="M-40 355 C 260 265, 510 385, 860 270 C 1015 215, 1125 265, 1240 215" />
          </g>
        </svg>

        <div className="relative grid grid-cols-1 lg:grid-cols-12 items-stretch">
          {/* Left Executive Summary & Direct Actions */}
          <div className="lg:col-span-7 xl:col-span-8 p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#BEF264]">
                <span>{user.business_name}</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#C6DFD1]">Harvest Command Center</span>
              </div>

              <h2 className="font-display text-2xl sm:text-3xl xl:text-4xl font-extrabold tracking-tight text-white leading-[1.15] [text-wrap:balance] max-w-2xl">
                Smart coconut counting &amp; transparent farmer payouts.
              </h2>

              <p className="text-sm text-[#CBE2D5] max-w-xl leading-relaxed">
                Track farmer-wise harvest volume, verify piles with interactive vision counting, and settle locked INR receipts from one unified desk.
              </p>
            </div>

            {/* Primary & Secondary Action Bar */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('counter')}
                className="coco-btn-lime inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-[#071A12] text-sm font-bold cursor-pointer whitespace-nowrap"
              >
                <ScanEye className="w-4 h-4" />
                Start Coconut Counting
              </button>
              <button
                type="button"
                onClick={onStartQuickFarmer}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/16 border border-white/15 text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <UserPlus className="w-4 h-4 text-[#BEF264]" />
                Add New Farmer
              </button>
              <button
                type="button"
                onClick={() => onNavigate('sessions')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-sm font-semibold text-[#E5F2EA] transition-colors cursor-pointer whitespace-nowrap"
              >
                <History className="w-4 h-4 text-[#BEF264]" />
                Harvesting Records
              </button>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-sm font-semibold text-[#E5F2EA] transition-colors cursor-pointer whitespace-nowrap"
              >
                <BarChart3 className="w-4 h-4 text-[#BEF264]" />
                Generate Reports
              </button>
            </div>
          </div>

          {/* Right Interactive 3D Coconut & AI Optical Reticle Viewport */}
          <div className="lg:col-span-5 xl:col-span-4 relative min-h-[240px] sm:min-h-[270px] lg:min-h-[290px] flex flex-col">
            <div className="flex-1 w-full h-full">
              <CocoPulse3DStage variant="hero" className="w-full h-full min-h-[240px]" />
            </div>
            <div className="pointer-events-none absolute bottom-3 right-4 text-[11px] font-medium text-[#A9CBB8]/90">
              Drag to inspect 3D cluster
            </div>
          </div>
        </div>
      </section>

      {/* Active Session Recovery Banner */}
      {data.activeSession && (
        <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-[#113626] via-[#174632] to-[#113626] border border-[#84CC16]/35 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_14px_30px_-14px_rgba(14,47,33,0.45)]">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-[#BEF264]">Active Harvesting Session In Progress</div>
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
            className="coco-btn-lime inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-[#071A12] font-bold text-sm cursor-pointer whitespace-nowrap shrink-0"
          >
            Resume Counting
            <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Explicit Sample Demo Data Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-medium text-[#4A6155] dark:text-[#96B1A2]">
          Real-time figures calculated from your isolated broker ledger · Default rate{' '}
          <span className="font-mono font-semibold text-[#143D2B] dark:text-[#BEF264] tabular-nums">
            {formatINR(user.default_rate)}/coconut
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!data.hasDemoData ? (
            <button
              type="button"
              disabled={demoBusy}
              onClick={handleSeedDemo}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-[#101C16] border border-[#CDE0D2] dark:border-[#254435] hover:border-[#2E7D32] text-xs font-semibold text-[#143D2B] dark:text-[#BEF264] transition-colors cursor-pointer whitespace-nowrap shadow-xs"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              {demoBusy ? 'Loading Sample Data...' : 'Load Sample Demo Data (Farmers A, B, C)'}
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIncludeDemo((v) => !v)}
                className="px-3 py-2 rounded-xl bg-white dark:bg-[#101C16] border border-[#D8E3DC] dark:border-[#243B30] text-xs font-medium text-[#374E42] dark:text-[#B9CFC3] hover:border-[#2E7D32] cursor-pointer whitespace-nowrap shadow-xs"
              >
                {includeDemo ? 'Showing Real + Sample Demo' : 'Showing Real Records Only'}
              </button>
              <button
                type="button"
                disabled={demoBusy}
                onClick={handleClearDemo}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#101C16] border border-[#E5D5D5] dark:border-[#3D2525] text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer whitespace-nowrap shadow-xs"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear Sample Data
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Elevated KPI Summary Grid */}
      <section aria-label="Harvest Business Summary" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="coco-kpi-lift p-5 rounded-2xl bg-white dark:bg-[#101C16] border border-[#DDE8E1] dark:border-[#1E3328] flex items-start justify-between gap-4"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#52695D] dark:text-[#8FA89A]">{item.label}</div>
                <div
                  className={`mt-2 font-mono text-2xl sm:text-3xl font-bold tabular-nums tracking-tight ${
                    item.highlight
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-[#0F1F17] dark:text-white'
                  }`}
                >
                  {item.value}
                </div>
                <div className="mt-1.5 text-xs text-[#647B6E] dark:text-[#829C8E]">{item.sub}</div>
              </div>
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  item.highlight
                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200/70 dark:border-amber-800/40'
                    : 'bg-[#ECF6EE] dark:bg-[#162C21] text-[#1D5B3A] dark:text-[#84CC16] border border-[#D4E8D9] dark:border-[#244535]'
                }`}
              >
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </section>

      {/* Collection Chart + Top Farmer Performance */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-8 p-6 rounded-2xl bg-white dark:bg-[#101C16] border border-[#DDE8E1] dark:border-[#1E3328]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F1F17] dark:text-white">
                Collection Overview
              </h2>
              <p className="text-xs text-[#5C7065] dark:text-[#8FA89A] mt-0.5">
                Confirmed coconut volume from completed harvesting sessions
              </p>
            </div>
            <div className="inline-flex p-1 rounded-xl bg-[#EAF2EC] dark:bg-[#172820] self-start">
              {(['daily', 'weekly', 'monthly'] as const).map((period) => (
                <button
                  key={period}
                  type="button"
                  onClick={() => setChartPeriod(period)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer whitespace-nowrap ${
                    chartPeriod === period
                      ? 'bg-[#143D2B] dark:bg-[#84CC16] text-white dark:text-[#071A12] shadow-xs'
                      : 'text-[#52695D] dark:text-[#9CB3A6] hover:text-[#0F1F17] dark:hover:text-white'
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
                      <stop offset="5%" stopColor="#2E7D32" stopOpacity={0.34} />
                      <stop offset="55%" stopColor="#84CC16" stopOpacity={0.14} />
                      <stop offset="95%" stopColor="#84CC16" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#DCE7E0" strokeOpacity={0.6} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#647B6E' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#647B6E' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0A2218',
                      border: '1px solid rgba(132, 204, 22, 0.35)',
                      borderRadius: '12px',
                      color: '#FFFFFF',
                      fontSize: '12px',
                      boxShadow: '0 14px 28px -10px rgba(0, 0, 0, 0.45)',
                    }}
                    formatter={(val: unknown, name: unknown) => [
                      name === 'coconuts' ? `${formatNumber(Number(val))} coconuts` : formatINR(Number(val)),
                      name === 'coconuts' ? 'Coconuts' : 'Value',
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="coconuts"
                    stroke="#2E7D32"
                    strokeWidth={2.5}
                    fill="url(#cocoGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Top Farmer Performance */}
        <div className="xl:col-span-4 p-6 rounded-2xl bg-white dark:bg-[#101C16] border border-[#DDE8E1] dark:border-[#1E3328] flex flex-col">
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
                className="coco-btn-emerald mt-3 px-4 py-2 rounded-xl text-white text-xs font-semibold cursor-pointer"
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
                      <span className="font-mono text-xs font-bold text-[#2E7D32] dark:text-[#84CC16] w-5">
                        0{index + 1}
                      </span>
                      <span className="text-sm font-semibold text-[#0F1F17] dark:text-white truncate">
                        {farmer.farmer_name}
                      </span>
                    </div>
                    <div className="pl-7 text-xs text-[#6A7F73] dark:text-[#829C8E] truncate">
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
      <section className="rounded-2xl bg-white dark:bg-[#101C16] border border-[#DDE8E1] dark:border-[#1E3328] overflow-hidden">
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
                <tr className="border-b border-[#E2EAE5] dark:border-[#1E3328] text-left text-xs font-semibold text-[#52695D] dark:text-[#8FA89A] bg-[#F5F9F6] dark:bg-[#13221B]">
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
                    className="hover:bg-[#F3F8F5] dark:hover:bg-[#15241D] transition-colors"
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
