import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  HardDrive,
  Save,
  Search,
  Sparkles,
} from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import type { AlertRecord, AuditLogRecord, Capabilities } from '../../types/index.ts';

interface AdminOperationsViewProps {
  mode: 'alerts' | 'logs' | 'settings';
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function AdminOperationsView({ mode, onToast }: AdminOperationsViewProps) {
  const [loading, setLoading] = useState(true);

  // Alerts state
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [alertFilter, setAlertFilter] = useState('all');

  // Audit logs state
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [totalLogs, setTotalLogs] = useState(0);
  const [logSearch, setLogSearch] = useState('');
  const [logPage, setLogPage] = useState(1);

  // Platform Settings state
  const [projectName, setProjectName] = useState('COCOPULSE');
  const [defaultRate, setDefaultRate] = useState('15');
  const [currency, setCurrency] = useState('INR');
  const [alertsEnabled, setAlertsEnabled] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [supabaseHealth, setSupabaseHealth] = useState<{
    configured: boolean;
    reachable: boolean;
    schemaReady: boolean;
    storageReady: boolean;
    message: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (mode === 'alerts') {
        const params = new URLSearchParams();
        if (alertFilter !== 'all') params.set('status', alertFilter);
        const res = await apiRequest<{ alerts: AlertRecord[] }>(`/api/admin/alerts?${params.toString()}`);
        setAlerts(res.alerts);
      } else if (mode === 'logs') {
        const params = new URLSearchParams({ page: String(logPage), pageSize: '25' });
        if (logSearch.trim()) params.set('search', logSearch.trim());
        const res = await apiRequest<{ logs: AuditLogRecord[]; total: number }>(
          `/api/admin/audit-logs?${params.toString()}`,
        );
        setLogs(res.logs);
        setTotalLogs(res.total);
      } else {
        const res = await apiRequest<{
          settings: {
            project_name: string;
            default_coconut_rate: number;
            currency: string;
            alerts_enabled: boolean;
          };
          capabilities: Capabilities;
          supabaseHealth: {
            configured: boolean;
            reachable: boolean;
            schemaReady: boolean;
            storageReady: boolean;
            message: string;
          };
        }>('/api/admin/settings');
        setProjectName(res.settings.project_name);
        setDefaultRate(String(res.settings.default_coconut_rate));
        setCurrency(res.settings.currency);
        setAlertsEnabled(Boolean(res.settings.alerts_enabled));
        setCaps(res.capabilities);
        setSupabaseHealth(res.supabaseHealth);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : `Unable to load ${mode}.`);
    } finally {
      setLoading(false);
    }
  }, [mode, alertFilter, logPage, logSearch, onToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAlertAction = async (id: string, status: 'acknowledged' | 'resolved') => {
    try {
      await apiRequest(`/api/admin/alerts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      onToast('success', `Alert marked as ${status}.`);
      await loadData();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to update alert.');
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          project_name: projectName,
          default_coconut_rate: Number(defaultRate),
          currency,
          alerts_enabled: alertsEnabled,
        }),
      });
      onToast('success', 'Platform settings updated.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save platform settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  if (mode === 'alerts') {
    return (
      <div className="space-y-6">
        <div className="inline-flex p-1 rounded-xl bg-[#EEF3F0] dark:bg-[#172820]">
          {(['all', 'open', 'acknowledged', 'resolved'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setAlertFilter(status)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                alertFilter === status
                  ? 'bg-white dark:bg-[#20382D] text-[#143D2B] dark:text-white shadow-xs'
                  : 'text-[#5C7065] dark:text-[#9CB3A6]'
              }`}
            >
              {status}
            </button>
          ))}
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] overflow-hidden">
          {loading ? (
            <div className="p-8 text-sm text-[#5C7065]">Loading platform alerts...</div>
          ) : alerts.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <CheckCircle2 className="w-7 h-7 text-[#2E7D32] dark:text-[#84CC16] mx-auto" />
              <p className="text-sm font-semibold">No alerts in this queue.</p>
              <p className="text-xs text-[#5C7065]">
                Duplicate payment attempts, large count corrections, and AI processing issues automatically raise alerts here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026]">
              {alerts.map((alert) => (
                <div
                  key={alert.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs">
                      <AlertTriangle
                        className={`w-4 h-4 ${
                          alert.severity === 'critical' || alert.severity === 'high'
                            ? 'text-red-600'
                            : 'text-amber-600'
                        }`}
                      />
                      <span className="font-mono font-bold uppercase">{alert.severity}</span>
                      <span className="text-[#5C7065]">· {alert.alert_type.replace(/_/g, ' ')}</span>
                      <span className="text-[#5C7065]">· Status: {alert.status}</span>
                    </div>
                    <h4 className="font-display text-sm font-bold">{alert.title}</h4>
                    <p className="text-xs text-[#44594E] dark:text-[#A9BEB2]">{alert.description}</p>
                    <div className="text-[11px] font-mono text-[#6A7F73]">
                      {alert.broker_name ? `Broker: ${alert.broker_name} · ` : ''}
                      {new Date(alert.created_at).toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {alert.status === 'open' && (
                      <button
                        type="button"
                        onClick={() => void handleAlertAction(alert.id, 'acknowledged')}
                        className="px-3 py-1.5 rounded-lg border border-[#D4DFD8] dark:border-[#274034] text-xs font-semibold cursor-pointer"
                      >
                        Acknowledge
                      </button>
                    )}
                    {alert.status !== 'resolved' && (
                      <button
                        type="button"
                        onClick={() => void handleAlertAction(alert.id, 'resolved')}
                        className="px-3 py-1.5 rounded-lg bg-[#143D2B] text-white text-xs font-semibold cursor-pointer"
                      >
                        Resolve
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (mode === 'logs') {
    return (
      <div className="space-y-6">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-[#6A7F73] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={logSearch}
            onChange={(e) => {
              setLogSearch(e.target.value);
              setLogPage(1);
            }}
            placeholder="Search audit action, user, entity, or description..."
            className="w-full h-10 pl-9 pr-3.5 rounded-xl bg-white dark:bg-[#101C16] border border-[#D8E3DC] dark:border-[#243B30] text-sm"
          />
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] overflow-hidden">
          {loading ? (
            <div className="p-8 text-sm text-[#5C7065]">Loading immutable audit trail...</div>
          ) : logs.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#5C7065]">No audit log entries match.</div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E2EAE5] dark:border-[#1E3328] text-left text-[#5C7065] bg-[#FAFBF9] dark:bg-[#13221B]">
                      <th className="py-3 px-4">Timestamp</th>
                      <th className="py-3 px-4">Actor &amp; Role</th>
                      <th className="py-3 px-4">Action</th>
                      <th className="py-3 px-4">Entity</th>
                      <th className="py-3 px-4">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026]">
                    {logs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-3 px-4 font-mono whitespace-nowrap text-[#5C7065]">
                          {new Date(log.created_at).toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold">{log.user_name || log.user_email || 'System'}</div>
                          <div className="font-mono text-[11px] text-[#5C7065]">{log.user_role}</div>
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold text-[#143D2B] dark:text-[#BEF264]">
                          {log.action}
                        </td>
                        <td className="py-3 px-4 font-mono text-[#5C7065]">
                          {log.entity_type}
                        </td>
                        <td className="py-3 px-4 text-[#374E42] dark:text-[#B9CFC3]">{log.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-5 py-3 border-t border-[#E2EAE5] dark:border-[#1E3328] flex items-center justify-between text-xs text-[#5C7065]">
                <span>
                  Page {logPage} ({logs.length} of {totalLogs} immutable entries)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={logPage <= 1}
                    onClick={() => setLogPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded-lg border border-[#D4DFD8] dark:border-[#274034] disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={logPage * 25 >= totalLogs}
                    onClick={() => setLogPage((p) => p + 1)}
                    className="p-1.5 rounded-lg border border-[#D4DFD8] dark:border-[#274034] disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // Platform Settings & Live Connection Health
  return (
    <div className="max-w-4xl space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#5C7065]">
            <Database className="w-4 h-4 text-[#2E7D32] dark:text-[#84CC16]" />
            Supabase PostgreSQL
          </div>
          <div className="font-display text-base font-bold">
            {supabaseHealth?.configured && supabaseHealth?.schemaReady
              ? 'Connected (Live)'
              : supabaseHealth?.configured
                ? 'Configured (Run SQL Schema)'
                : 'Local Server Fallback'}
          </div>
          <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
            {supabaseHealth?.message || 'Checking database connectivity...'}
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#5C7065]">
            <HardDrive className="w-4 h-4 text-[#2E7D32] dark:text-[#84CC16]" />
            Private Media Storage
          </div>
          <div className="font-display text-base font-bold">
            {supabaseHealth?.storageReady ? 'Supabase Buckets Active' : 'Private Server Storage'}
          </div>
          <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
            7 isolated private buckets with authorized signed URLs
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#5C7065]">
            <Sparkles className="w-4 h-4 text-[#2E7D32] dark:text-[#84CC16]" />
            AI Vision Integration
          </div>
          <div className="font-display text-base font-bold">
            {caps?.geminiConfigured ? 'Gemini 2.5 Flash Ready' : 'Browser CV Fallback'}
          </div>
          <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
            Target Supabase URL: {caps?.supabaseUrl || 'Not configured'}
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSaveSettings}
        className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] space-y-5"
      >
        <div>
          <h3 className="font-display text-lg font-bold">Platform Configuration</h3>
          <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
            Global defaults for COCOPULSE Super Admin and newly registered broker accounts.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Project Name</label>
            <input
              type="text"
              required
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Default Coconut Rate (₹)</label>
            <input
              type="number"
              step="0.25"
              min="1"
              required
              value={defaultRate}
              onChange={(e) => setDefaultRate(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] font-mono text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Currency</label>
            <input
              type="text"
              required
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] font-mono text-sm"
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={alertsEnabled}
            onChange={(e) => setAlertsEnabled(e.target.checked)}
            className="rounded border-[#2E7D32]"
          />
          <span>Enable automatic platform alerts for duplicate payments, count anomalies, and AI errors</span>
        </label>

        <div className="pt-3 border-t border-[#E2EAE5] dark:border-[#1E3328] flex justify-end">
          <button
            type="submit"
            disabled={savingSettings}
            className="coco-btn-emerald inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-white text-sm font-semibold cursor-pointer"
          >
            <Save className="w-4 h-4 text-[#BEF264]" />
            {savingSettings ? 'Saving...' : 'Save Platform Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
