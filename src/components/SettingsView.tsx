import { useEffect, useState, useCallback, type FormEvent } from 'react';
import {
  Save,
  Download,
  KeyRound,
  Cpu,
  Copy,
  Send,
  Sun,
  Moon,
  Shield,
  CheckCircle2,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { getTodayInputDate } from '../lib/format.ts';
import type { DeviceEvent, User } from '../types/index.ts';

interface SettingsViewProps {
  user: User;
  onUserUpdated: (user: User) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function SettingsView({ user, onUserUpdated, onToast }: SettingsViewProps) {
  const [activeTab, setActiveTab] = useState<'general' | 'hardware' | 'security'>('general');

  // General profile form
  const [name, setName] = useState(user.name);
  const [businessName, setBusinessName] = useState(user.business_name);
  const [mobile, setMobile] = useState(user.mobile);
  const [defaultRate, setDefaultRate] = useState(String(user.default_rate));
  const [language, setLanguage] = useState<'en' | 'ta'>(user.language);
  const [theme, setTheme] = useState<'light' | 'dark'>(user.theme);
  const [savingProfile, setSavingProfile] = useState(false);

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // IoT Hardware Integration state
  const [generatedKey, setGeneratedKey] = useState<string | null>(null);
  const [generatingKey, setGeneratingKey] = useState(false);
  const [deviceEvents, setDeviceEvents] = useState<DeviceEvent[]>([]);
  const [simulatingEvent, setSimulatingEvent] = useState(false);
  const [simCount, setSimCount] = useState('5');
  const [simDeviceId, setSimDeviceId] = useState('RPI-BASKET-01');

  const loadDeviceEvents = useCallback(async () => {
    try {
      const res = await apiRequest<{ events: DeviceEvent[] }>('/api/iot/events');
      setDeviceEvents(res.events);
    } catch {
      // ignore if empty
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'hardware') {
      void loadDeviceEvents();
    }
  }, [activeTab, loadDeviceEvents]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await apiRequest<{ user: User }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name,
          business_name: businessName,
          mobile,
          currency: 'INR',
          default_rate: Number(defaultRate),
          language,
          theme,
        }),
      });
      onUserUpdated(res.user);
      onToast('success', 'Settings updated and saved.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpdatePassword = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/password', {
        method: 'PUT',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      onToast('success', res.message);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleExportAllData = async () => {
    try {
      const payload = await apiRequest<Record<string, unknown>>('/api/settings/export');
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `COCOPULSE_Backup_${getTodayInputDate()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onToast('success', 'Downloaded full broker database backup (JSON).');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Data export failed.');
    }
  };

  const handleGenerateDeviceKey = async () => {
    setGeneratingKey(true);
    try {
      const res = await apiRequest<{ apiKey: string; prefix: string; message: string }>(
        '/api/settings/device-key',
        { method: 'POST' },
      );
      setGeneratedKey(res.apiKey);
      onUserUpdated({ ...user, device_api_key_prefix: res.prefix });
      onToast('success', 'Generated new secure IoT Device API Key.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not generate device API key.');
    } finally {
      setGeneratingKey(false);
    }
  };

  const handleSendTestHardwareEvent = async () => {
    if (!generatedKey) {
      onToast('error', 'Generate a Device API Key first to test authenticated IoT ingestion.');
      return;
    }
    setSimulatingEvent(true);
    try {
      const eventId = `evt_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const json = await apiRequest<{
        ok?: boolean;
        duplicate?: boolean;
        appliedToSessionId?: number | null;
        updatedCount?: number | null;
      }>('/api/iot/count-event', {
        method: 'POST',
        headers: {
          'X-Device-API-Key': generatedKey,
        },
        body: JSON.stringify({
          device_id: simDeviceId,
          event_id: eventId,
          detected_count: Number(simCount) || 5,
          event_timestamp: new Date().toISOString(),
          device_status: 'online',
        }),
      });
      onToast(
        'success',
        json.appliedToSessionId
          ? `Test IoT event ${eventId} applied to active session (Updated count: ${json.updatedCount}).`
          : `Test IoT event ${eventId} authenticated & logged (no active harvesting session running).`,
      );
      await loadDeviceEvents();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Test hardware event failed.');
    } finally {
      setSimulatingEvent(false);
    }
  };

  const apiOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://your-cocopulse-url';

  const initials = (user.name || 'CP')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="max-w-4xl space-y-6">
      {/* Executive Broker Workspace Banner */}
      <section className="relative rounded-3xl coco-hero-stage text-white p-6 sm:p-7 border border-[#24533C] overflow-hidden">
        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#2E7D32] to-[#143D2B] border border-[#BEF264]/40 flex items-center justify-center font-display text-lg font-extrabold text-[#BEF264] shadow-lg shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#BEF264]">
                Broker Workspace · {user.language === 'ta' ? 'தமிழ்' : 'English'}
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white truncate">
                {user.name}
              </h2>
              <p className="text-xs sm:text-sm text-[#CBE2D5] truncate">
                {user.business_name} · {user.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-6 pt-3 sm:pt-0 border-t sm:border-t-0 border-white/10 shrink-0">
            <div>
              <div className="text-[11px] text-[#9DC1AD]">Default Rate</div>
              <div className="font-mono text-lg font-bold tabular-nums text-[#BEF264]">
                ₹{user.default_rate}
              </div>
            </div>
            <div className="h-8 w-px bg-white/15" aria-hidden="true" />
            <div>
              <div className="text-[11px] text-[#9DC1AD]">Appearance</div>
              <div className="text-sm font-semibold capitalize text-white">{user.theme} Mode</div>
            </div>
          </div>
        </div>
      </section>

      {/* Section Tabs */}
      <div className="inline-flex flex-wrap p-1 rounded-xl bg-white/90 dark:bg-[#13221B] border border-[#D4E3DA] dark:border-[#243B30] shadow-xs">
        {(
          [
            { id: 'general', label: 'Broker Profile & Preferences' },
            { id: 'hardware', label: 'IoT Smart Basket API' },
            { id: 'security', label: 'Account & Backup' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === tab.id
                ? 'bg-[#143D2B] dark:bg-[#84CC16] text-white dark:text-[#071A12] shadow-xs'
                : 'text-[#52695D] dark:text-[#9CB3A6] hover:text-[#0F1F17] dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* GENERAL SETTINGS */}
      {activeTab === 'general' && (
        <form
          onSubmit={handleSaveProfile}
          className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#101C16] border border-[#DDE8E1] dark:border-[#1E3328] space-y-6"
        >
          <div>
            <h2 className="font-display text-lg font-bold">Broker Profile &amp; Workspace Preferences</h2>
            <p className="text-xs text-[#5C7065] dark:text-[#8FA89A] mt-0.5">
              These details appear on printed Digital Harvest Receipts and default new farmer registrations.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Broker Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Business / Mandi Name</label>
              <input
                type="text"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Mobile Number</label>
              <input
                type="tel"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Default Coconut Rate (₹)</label>
              <input
                type="number"
                step="0.25"
                min="1"
                required
                value={defaultRate}
                onChange={(e) => setDefaultRate(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm font-mono font-semibold"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Currency</label>
              <input
                type="text"
                disabled
                value="Indian Rupee (INR — ₹)"
                className="w-full h-11 px-3.5 rounded-xl border border-[#E2EAE5] dark:border-[#1E3328] bg-[#F6F8F7] dark:bg-[#15241D] text-sm text-[#5C7065]"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Interface Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as 'en' | 'ta')}
                className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm"
              >
                <option value="en">English (Default)</option>
                <option value="ta">தமிழ் (Tamil — Localization Ready)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">Appearance Theme</label>
            <div className="inline-flex p-1 rounded-xl bg-[#EEF3F0] dark:bg-[#172820]">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                  theme === 'light'
                    ? 'bg-white text-[#143D2B] shadow-xs'
                    : 'text-[#5C7065] dark:text-[#9CB3A6]'
                }`}
              >
                <Sun className="w-4 h-4" />
                Light Mode
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                  theme === 'dark'
                    ? 'bg-[#20382D] text-white shadow-xs'
                    : 'text-[#5C7065] dark:text-[#9CB3A6]'
                }`}
              >
                <Moon className="w-4 h-4" />
                Dark Mode
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E2EAE5] dark:border-[#1E3328] flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="coco-btn-emerald inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-white text-sm font-semibold cursor-pointer"
            >
              <Save className="w-4 h-4 text-[#BEF264]" />
              {savingProfile ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>
        </form>
      )}

      {/* IOT SMART BASKET HARDWARE INTEGRATION */}
      {activeTab === 'hardware' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] space-y-5">
            <div className="flex items-start gap-3">
              <Cpu className="w-5 h-5 text-[#2E7D32] dark:text-[#84CC16] shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-lg font-bold">
                  Future Smart Counting Basket Hardware Architecture
                </h2>
                <p className="text-xs text-[#5C7065] dark:text-[#8FA89A] mt-1">
                  Prepare Raspberry Pi + Camera Module + IR Sensor edge devices to stream verified
                  coconut counts directly into an active farmer harvesting session. Physical hardware is
                  not connected until you deploy an edge device with your key below.
                </p>
              </div>
            </div>

            {/* Architecture Flow */}
            <div className="p-4 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D] text-xs font-mono text-[#143D2B] dark:text-[#BEF264] overflow-x-auto whitespace-nowrap">
              Camera / IR Sensor → Edge AI (YOLO) → Object Tracking (Unique ID) → POST /api/iot/count-event → Idempotent DB Store → Farmer Ledger
            </div>

            {/* Device API Key Generation */}
            <div className="space-y-3 pt-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold">Device Authentication Key</h3>
                  <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
                    {user.device_api_key_prefix
                      ? `Active key prefix: ${user.device_api_key_prefix}•••••••• (stored SHA-256 hashed)`
                      : 'No device key generated yet.'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={generatingKey}
                  onClick={handleGenerateDeviceKey}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#143D2B] hover:bg-[#1B4D3E] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#BEF264]" />
                  {user.device_api_key_prefix ? 'Rotate Device Key' : 'Generate Device API Key'}
                </button>
              </div>

              {generatedKey && (
                <div className="p-4 rounded-xl bg-[#ECF7EE] dark:bg-[#163122] border border-[#C5E3CB] dark:border-[#245339] space-y-2">
                  <div className="text-xs font-semibold text-[#143D2B] dark:text-[#BEF264]">
                    Copy your Device API Key now (shown only once):
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 text-xs font-mono bg-white dark:bg-[#0F1B15] px-3 py-2 rounded-lg border border-[#D4DFD8] dark:border-[#274034] truncate">
                      {generatedKey}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(generatedKey);
                        onToast('success', 'Device API key copied.');
                      }}
                      className="p-2 rounded-lg bg-[#143D2B] text-white cursor-pointer"
                      aria-label="Copy device key"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* API Specification Block */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#374E42] dark:text-[#B9CFC3]">
                Edge Device HTTP Contract (Idempotent by <code className="font-mono">event_id</code>)
              </div>
              <pre className="p-4 rounded-xl bg-[#0F1F17] text-[#DCFCE7] text-xs font-mono overflow-x-auto leading-relaxed">
{`POST ${apiOrigin}/api/iot/count-event
Headers:
  Content-Type: application/json
  X-Device-API-Key: <YOUR_DEVICE_KEY>

Body:
{
  "device_id": "RPI-BASKET-01",
  "event_id": "evt_unique_20261210_0001",
  "session_id": 12,
  "detected_count": 5,
  "event_timestamp": "2026-12-10T10:30:00Z",
  "device_status": "online"
}`}
              </pre>
            </div>

            {/* Test Harness */}
            <div className="p-4 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D] border border-[#DCE5DF] dark:border-[#243B30] space-y-3">
              <div className="text-xs font-bold">API Integration Test Harness (Simulated Device Event)</div>
              <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
                Generate a key above and send a test event to verify authentication, duplicate-event
                protection, and live session tally updates.
              </p>
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="block text-[11px] font-medium mb-1">Device ID</label>
                  <input
                    type="text"
                    value={simDeviceId}
                    onChange={(e) => setSimDeviceId(e.target.value)}
                    className="h-9 px-3 rounded-lg border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#101C16] font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1">Detected Count</label>
                  <input
                    type="number"
                    min="1"
                    value={simCount}
                    onChange={(e) => setSimCount(e.target.value)}
                    className="w-24 h-9 px-3 rounded-lg border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#101C16] font-mono text-xs"
                  />
                </div>
                <button
                  type="button"
                  disabled={simulatingEvent || !generatedKey}
                  onClick={() => void handleSendTestHardwareEvent()}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#2E7D32] hover:bg-[#24634D] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  {simulatingEvent ? 'Sending...' : 'Send Test Event'}
                </button>
              </div>
            </div>
          </div>

          {/* Recent IoT Events Table */}
          <div className="rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2EAE5] dark:border-[#1E3328]">
              <h3 className="font-display text-sm font-bold">Recent Hardware Count Events</h3>
            </div>
            {deviceEvents.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#5C7065] dark:text-[#8FA89A]">
                No hardware count events received yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E2EAE5] dark:border-[#1E3328] text-left text-[#5C7065] dark:text-[#8FA89A] bg-[#FAFBF9] dark:bg-[#13221B]">
                      <th className="py-2.5 px-4">Event ID</th>
                      <th className="py-2.5 px-4">Device</th>
                      <th className="py-2.5 px-4">Session</th>
                      <th className="py-2.5 px-4 text-right">Count</th>
                      <th className="py-2.5 px-4">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026]">
                    {deviceEvents.map((ev) => (
                      <tr key={ev.id}>
                        <td className="py-2.5 px-4 font-mono">{ev.event_id}</td>
                        <td className="py-2.5 px-4 font-mono">{ev.device_id}</td>
                        <td className="py-2.5 px-4 font-mono">{ev.session_code || 'Unassigned'}</td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold">
                          +{ev.detected_count}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[#5C7065] dark:text-[#8FA89A]">
                          {ev.event_timestamp}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECURITY & DATA BACKUP */}
      {activeTab === 'security' && (
        <div className="space-y-6">
          <form
            onSubmit={handleUpdatePassword}
            className="p-6 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] space-y-4"
          >
            <div className="flex items-center gap-2">
              <Shield className="w-5 h-5 text-[#2E7D32] dark:text-[#84CC16]" />
              <h2 className="font-display text-base font-bold">Change Account Password</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">Current Password</label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">New Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 8 chars, letters & numbers"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPassword}
                className="px-4 py-2.5 rounded-xl bg-[#143D2B] hover:bg-[#1B4D3E] text-white text-sm font-semibold cursor-pointer"
              >
                {savingPassword ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>

          <div className="p-6 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold">Full Account Data Export</h2>
              <p className="text-xs text-[#5C7065] dark:text-[#8FA89A] mt-0.5">
                Download a complete JSON snapshot of your registered farmers, harvesting sessions, and
                payment records.
              </p>
              <div className="mt-2 inline-flex items-center gap-1.5 text-xs text-[#2E7D32] dark:text-[#84CC16]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Broker Account: {user.email}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleExportAllData()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] hover:border-[#2E7D32] text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              Export JSON Backup
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
