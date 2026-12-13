import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  Plus,
  Search,
  Shield,
  Slash,
  UserCheck,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { formatDate, formatINR, formatNumber } from '../../lib/format.ts';
import type { BrokerRecord, Farm, Farmer, HarvestingSession, PaymentRecord } from '../../types/index.ts';

interface AdminBrokersUsersViewProps {
  mode: 'brokers' | 'users';
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function AdminBrokersUsersView({ mode, onToast }: AdminBrokersUsersViewProps) {
  const [brokers, setBrokers] = useState<BrokerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Create Broker Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    password: '',
    business_name: '',
    mobile: '',
  });

  // Edit Broker Modal
  const [editTarget, setEditTarget] = useState<BrokerRecord | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    business_name: '',
    mobile: '',
    address: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  // Drill-down Broker Profile Modal
  const [drillBroker, setDrillBroker] = useState<BrokerRecord | null>(null);
  const [drillData, setDrillData] = useState<{
    farmers: Farmer[];
    farms: Farm[];
    sessions: HarvestingSession[];
    payments: PaymentRecord[];
  } | null>(null);
  const [drillLoading, setDrillLoading] = useState(false);

  const loadBrokers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ brokers: BrokerRecord[] }>('/api/admin/brokers');
      setBrokers(res.brokers);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load brokers.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadBrokers();
  }, [loadBrokers]);

  const handleCreateBroker = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await apiRequest('/api/admin/brokers', {
        method: 'POST',
        body: JSON.stringify(createForm),
      });
      onToast('success', `Broker account created for ${createForm.name}.`);
      setCreateOpen(false);
      setCreateForm({ name: '', email: '', password: '', business_name: '', mobile: '' });
      await loadBrokers();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to create broker.');
    } finally {
      setCreating(false);
    }
  };

  const openEdit = (b: BrokerRecord) => {
    setEditTarget(b);
    setEditForm({
      name: b.broker_name,
      business_name: b.business_name,
      mobile: b.phone || '',
      address: b.address || '',
    });
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setSavingEdit(true);
    try {
      await apiRequest(`/api/admin/users/${editTarget.user_id}`, {
        method: 'PATCH',
        body: JSON.stringify(editForm),
      });
      onToast('success', `Updated broker profile for ${editForm.name}.`);
      setEditTarget(null);
      await loadBrokers();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to update broker.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleStatus = async (b: BrokerRecord) => {
    const nextStatus = b.account_status === 'active' ? 'suspended' : 'active';
    try {
      await apiRequest(`/api/admin/users/${b.user_id}`, {
        method: 'PATCH',
        body: JSON.stringify({ account_status: nextStatus }),
      });
      onToast(
        'info',
        `${b.broker_name} is now ${nextStatus}. All historical farmers, sessions, and payments remain preserved.`,
      );
      await loadBrokers();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update account status.');
    }
  };

  const handleRoleToggle = async (b: BrokerRecord) => {
    const nextRole = b.role === 'super_admin' ? 'broker' : 'super_admin';
    try {
      await apiRequest(`/api/admin/users/${b.user_id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      onToast('success', `Updated role for ${b.broker_name} to ${nextRole}.`);
      await loadBrokers();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to update user role.');
    }
  };

  const openBrokerDrilldown = async (b: BrokerRecord) => {
    setDrillBroker(b);
    setDrillData(null);
    setDrillLoading(true);
    try {
      const [farmersRes, farmsRes, sessionsRes, payRes] = await Promise.all([
        apiRequest<{ farmers: Farmer[] }>(`/api/admin/farmers?brokerId=${encodeURIComponent(b.user_id)}`),
        apiRequest<{ farms: Farm[] }>(`/api/admin/farms?brokerId=${encodeURIComponent(b.user_id)}`),
        apiRequest<{ sessions: HarvestingSession[] }>(
          `/api/admin/sessions?brokerId=${encodeURIComponent(b.user_id)}`,
        ),
        apiRequest<{ payments: PaymentRecord[] }>(
          `/api/admin/payments?brokerId=${encodeURIComponent(b.user_id)}`,
        ),
      ]);
      setDrillData({
        farmers: farmersRes.farmers,
        farms: farmsRes.farms,
        sessions: sessionsRes.sessions,
        payments: payRes.payments,
      });
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load broker workspace records.');
    } finally {
      setDrillLoading(false);
    }
  };

  const filtered = brokers.filter((b) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      b.broker_name.toLowerCase().includes(q) ||
      b.email.toLowerCase().includes(q) ||
      b.broker_code.toLowerCase().includes(q) ||
      b.business_name.toLowerCase().includes(q) ||
      (b.phone || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#6A7F73] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              mode === 'users'
                ? 'Search users by name, email, role, or broker ID...'
                : 'Search brokers by name, mandi, email, or phone...'
            }
            className="w-full h-11 pl-10 pr-4 rounded-xl bg-white dark:bg-[#101C16] border border-[#D8E3DC] dark:border-[#243B30] text-sm focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
          />
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#143D2B] hover:bg-[#1B4D3E] text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4 text-[#BEF264]" />
          Create Broker Account
        </button>
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-[#5C7065]">Loading platform accounts...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#5C7065]">No accounts match your filter.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2EAE5] dark:border-[#1E3328] text-left text-xs font-semibold text-[#5C7065] dark:text-[#8FA89A] bg-[#FAFBF9] dark:bg-[#13221B]">
                  <th className="py-3.5 px-5">Broker ID &amp; Name</th>
                  <th className="py-3.5 px-4">Contact &amp; Registered</th>
                  {mode === 'users' && <th className="py-3.5 px-4">Role</th>}
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Farmers / Farms</th>
                  <th className="py-3.5 px-4 text-right">Sessions / Nuts</th>
                  <th className="py-3.5 px-4 text-right">Harvest Value</th>
                  <th className="py-3.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026]">
                {filtered.map((b) => (
                  <tr key={b.user_id} className="hover:bg-[#F7FAF8] dark:hover:bg-[#15241D]">
                    <td className="py-3.5 px-5">
                      <div className="font-semibold text-[#0F1F17] dark:text-white">{b.broker_name}</div>
                      <div className="text-xs font-mono text-[#5C7065] dark:text-[#8FA89A]">
                        {b.broker_code} · {b.business_name}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <div>{b.email}</div>
                      <div className="text-[#5C7065] dark:text-[#8FA89A] font-mono">
                        {b.phone || '—'} · {formatDate(b.registration_date)}
                      </div>
                    </td>
                    {mode === 'users' && (
                      <td className="py-3.5 px-4 text-xs font-mono font-semibold">
                        <span
                          className={
                            b.role === 'super_admin'
                              ? 'text-[#143D2B] dark:text-[#BEF264]'
                              : 'text-[#5C7065] dark:text-[#9CB3A6]'
                          }
                        >
                          {b.role || 'broker'}
                        </span>
                      </td>
                    )}
                    <td className="py-3.5 px-4 text-xs font-semibold capitalize">
                      <span
                        className={
                          b.account_status === 'active'
                            ? 'text-[#2E7D32] dark:text-[#84CC16]'
                            : 'text-red-700 dark:text-red-400'
                        }
                      >
                        {b.account_status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums">
                      {formatNumber(b.total_farmers)} / {formatNumber(b.total_farms)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums">
                      {formatNumber(b.total_sessions)} / <strong>{formatNumber(b.total_coconuts)}</strong>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums">
                      {formatINR(b.total_harvest_value)}
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void openBrokerDrilldown(b)}
                          title="Inspect broker farmers, farms, sessions & payments"
                          className="p-2 rounded-lg text-[#5C7065] hover:text-[#143D2B] dark:hover:text-white hover:bg-[#EEF3F0] dark:hover:bg-[#1C2F26] cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(b)}
                          title="Edit broker details"
                          className="p-2 rounded-lg text-[#5C7065] hover:text-[#143D2B] dark:hover:text-white hover:bg-[#EEF3F0] dark:hover:bg-[#1C2F26] cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleStatus(b)}
                          title={b.account_status === 'active' ? 'Suspend broker' : 'Activate broker'}
                          className={`p-2 rounded-lg cursor-pointer ${
                            b.account_status === 'active'
                              ? 'text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                              : 'text-[#2E7D32] hover:bg-[#EDF6EE] dark:hover:bg-[#193325]'
                          }`}
                        >
                          {b.account_status === 'active' ? (
                            <Slash className="w-4 h-4" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4" />
                          )}
                        </button>
                        {mode === 'users' && (
                          <button
                            type="button"
                            onClick={() => void handleRoleToggle(b)}
                            title="Switch role between broker and super_admin"
                            className="p-2 rounded-lg text-[#143D2B] dark:text-[#BEF264] hover:bg-[#EDF6EE] dark:hover:bg-[#193325] cursor-pointer"
                          >
                            {b.role === 'super_admin' ? (
                              <UserCheck className="w-4 h-4" />
                            ) : (
                              <Shield className="w-4 h-4" />
                            )}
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

      {/* Create Broker Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#243B30] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 flex items-center justify-between border-b border-[#E2EAE5] dark:border-[#1E3328]">
              <h3 className="font-display text-lg font-bold">Create Broker Account</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="p-1.5 text-[#5C7065]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateBroker} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Email *</label>
                  <input
                    type="email"
                    required
                    value={createForm.email}
                    onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Password *</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={createForm.password}
                    onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                    placeholder="Min 8 chars, letter + number"
                    className="w-full h-10 px-3 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Business / Mandi Name</label>
                  <input
                    type="text"
                    value={createForm.business_name}
                    onChange={(e) => setCreateForm({ ...createForm, business_name: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Mobile</label>
                  <input
                    type="tel"
                    value={createForm.mobile}
                    onChange={(e) => setCreateForm({ ...createForm, mobile: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#D4DFD8] dark:border-[#274034] text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2 rounded-xl bg-[#143D2B] text-white text-sm font-semibold cursor-pointer"
                >
                  {creating ? 'Creating...' : 'Create Broker'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Broker Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#243B30] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 flex items-center justify-between border-b border-[#E2EAE5] dark:border-[#1E3328]">
              <h3 className="font-display text-lg font-bold">Edit Broker ({editTarget.broker_code})</h3>
              <button type="button" onClick={() => setEditTarget(null)} className="p-1.5 text-[#5C7065]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Broker Name</label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Business / Mandi Name</label>
                <input
                  type="text"
                  value={editForm.business_name}
                  onChange={(e) => setEditForm({ ...editForm, business_name: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Mobile</label>
                  <input
                    type="tel"
                    value={editForm.mobile}
                    onChange={(e) => setEditForm({ ...editForm, mobile: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Address</label>
                  <input
                    type="text"
                    value={editForm.address}
                    onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="px-4 py-2 rounded-xl border border-[#D4DFD8] dark:border-[#274034] text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-5 py-2 rounded-xl bg-[#143D2B] text-white text-sm font-semibold cursor-pointer"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Broker Drilldown Slide-Over */}
      {drillBroker && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50">
          <div className="w-full max-w-2xl h-full overflow-y-auto bg-white dark:bg-[#101C16] border-l border-[#E2EAE5] dark:border-[#243B30] p-6 space-y-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-[#E2EAE5] dark:border-[#1E3328] pb-4">
              <div>
                <div className="font-mono text-xs text-[#2E7D32] dark:text-[#84CC16] font-semibold">
                  {drillBroker.broker_code} · {drillBroker.account_status}
                </div>
                <h3 className="font-display text-xl font-bold mt-0.5">{drillBroker.broker_name}</h3>
                <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
                  {drillBroker.business_name} · {drillBroker.email} · {drillBroker.phone || '—'}
                </p>
              </div>
              <button type="button" onClick={() => setDrillBroker(null)} className="p-2 text-[#5C7065]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {drillLoading || !drillData ? (
              <div className="text-sm text-[#5C7065]">Loading broker portfolio...</div>
            ) : (
              <div className="space-y-6 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                    <div className="text-[#5C7065]">Farmers</div>
                    <div className="font-mono text-lg font-bold mt-0.5">{drillData.farmers.length}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                    <div className="text-[#5C7065]">Farms</div>
                    <div className="font-mono text-lg font-bold mt-0.5">{drillData.farms.length}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                    <div className="text-[#5C7065]">Sessions</div>
                    <div className="font-mono text-lg font-bold mt-0.5">{drillData.sessions.length}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                    <div className="text-[#5C7065]">Payments</div>
                    <div className="font-mono text-lg font-bold mt-0.5">{drillData.payments.length}</div>
                  </div>
                </div>

                <div>
                  <h4 className="font-display text-sm font-bold mb-2">Broker Farmers ({drillData.farmers.length})</h4>
                  {drillData.farmers.length === 0 ? (
                    <p className="text-[#5C7065]">No farmers registered under this broker yet.</p>
                  ) : (
                    <div className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026] border border-[#E2EAE5] dark:border-[#1E3328] rounded-xl">
                      {drillData.farmers.map((f) => (
                        <div key={f.id} className="p-3 flex items-center justify-between">
                          <div>
                            <div className="font-semibold">{f.farmer_name}</div>
                            <div className="font-mono text-[#5C7065]">
                              {f.farmer_code} · {f.village}, {f.district}
                            </div>
                          </div>
                          <div className="text-right font-mono">
                            <div>{formatNumber(f.total_coconuts || 0)} nuts</div>
                            <div className="text-[#2E7D32] dark:text-[#84CC16]">{formatINR(f.total_amount || 0)}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="font-display text-sm font-bold mb-2">
                    Recent Harvest Sessions ({drillData.sessions.length})
                  </h4>
                  {drillData.sessions.length === 0 ? (
                    <p className="text-[#5C7065]">No sessions recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026] border border-[#E2EAE5] dark:border-[#1E3328] rounded-xl">
                      {drillData.sessions.slice(0, 12).map((s) => (
                        <div key={s.id} className="p-3 flex items-center justify-between">
                          <div>
                            <div className="font-mono font-semibold">{s.session_code}</div>
                            <div className="text-[#5C7065]">
                              {s.farmer_name} · {formatDate(s.collection_date)}
                            </div>
                          </div>
                          <div className="text-right font-mono">
                            <div className="font-bold">{formatINR(s.total_amount)}</div>
                            <div className="text-[#5C7065]">
                              {formatNumber(s.coconut_count)} nuts · {s.payment_status}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
