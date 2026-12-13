import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, FileText, Search, X } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { formatDate, formatINR, formatNumber } from '../../lib/format.ts';
import type {
  BrokerRecord,
  CountLog,
  HarvestRecordItem,
  HarvestingSession,
  MediaFileRecord,
  PaymentRecord,
} from '../../types/index.ts';

interface AdminSessionsRecordsViewProps {
  mode: 'sessions' | 'records';
  onOpenReceipt: (session: HarvestingSession) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function AdminSessionsRecordsView({
  mode,
  onOpenReceipt,
  onToast,
}: AdminSessionsRecordsViewProps) {
  const [brokers, setBrokers] = useState<BrokerRecord[]>([]);
  const [sessions, setSessions] = useState<HarvestingSession[]>([]);
  const [records, setRecords] = useState<HarvestRecordItem[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [brokerFilter, setBrokerFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState('all');
  const [search, setSearch] = useState('');

  // Complete Session Detail Modal
  const [detail, setDetail] = useState<{
    session: HarvestingSession;
    countLogs: CountLog[];
    payments: PaymentRecord[];
    mediaFiles?: MediaFileRecord[];
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const brokersRes = await apiRequest<{ brokers: BrokerRecord[] }>('/api/admin/brokers');
      setBrokers(brokersRes.brokers);

      if (mode === 'sessions') {
        const params = new URLSearchParams();
        if (brokerFilter !== 'all') params.set('brokerId', brokerFilter);
        if (statusFilter !== 'all') params.set('status', statusFilter);
        const res = await apiRequest<{ sessions: HarvestingSession[] }>(
          `/api/admin/sessions?${params.toString()}`,
        );
        const q = search.trim().toLowerCase();
        setSessions(
          q
            ? res.sessions.filter(
                (s) =>
                  s.session_code.toLowerCase().includes(q) ||
                  (s.farmer_name || '').toLowerCase().includes(q) ||
                  (s.broker_name || '').toLowerCase().includes(q) ||
                  (s.farm_name || '').toLowerCase().includes(q),
              )
            : res.sessions,
        );
      } else {
        const params = new URLSearchParams({ page: String(page), pageSize: '20' });
        if (brokerFilter !== 'all') params.set('brokerId', brokerFilter);
        if (methodFilter !== 'all') params.set('method', methodFilter);
        if (search.trim()) params.set('search', search.trim());
        const res = await apiRequest<{ records: HarvestRecordItem[]; total: number }>(
          `/api/admin/harvest-records?${params.toString()}`,
        );
        setRecords(res.records);
        setTotalRecords(res.total);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load harvest records.');
    } finally {
      setLoading(false);
    }
  }, [mode, brokerFilter, statusFilter, methodFilter, search, page, onToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openSessionDetail = async (sessionId: string) => {
    try {
      const res = await apiRequest<{
        session: HarvestingSession;
        countLogs: CountLog[];
        payments: PaymentRecord[];
        mediaFiles?: MediaFileRecord[];
      }>(`/api/sessions/${sessionId}`);
      setDetail(res);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load session details.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-[#6A7F73] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={
              mode === 'sessions'
                ? 'Search session code, farmer, farm, broker...'
                : 'Search harvest record, session, farmer, method...'
            }
            className="w-full h-10 pl-9 pr-3.5 rounded-xl bg-white dark:bg-[#101C16] border border-[#D8E3DC] dark:border-[#243B30] text-sm"
          />
        </div>

        <select
          value={brokerFilter}
          onChange={(e) => {
            setBrokerFilter(e.target.value);
            setPage(1);
          }}
          className="h-10 px-3 rounded-xl bg-white dark:bg-[#101C16] border border-[#D8E3DC] dark:border-[#243B30] text-xs"
        >
          <option value="all">All Brokers</option>
          {brokers.map((b) => (
            <option key={b.user_id} value={b.user_id}>
              {b.broker_name} ({b.broker_code})
            </option>
          ))}
        </select>

        {mode === 'sessions' ? (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 px-3 rounded-xl bg-white dark:bg-[#101C16] border border-[#D8E3DC] dark:border-[#243B30] text-xs"
          >
            <option value="all">All Session Statuses</option>
            <option value="Completed">Completed</option>
            <option value="In Progress">In Progress</option>
            <option value="Cancelled">Cancelled</option>
          </select>
        ) : (
          <select
            value={methodFilter}
            onChange={(e) => {
              setMethodFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 px-3 rounded-xl bg-white dark:bg-[#101C16] border border-[#D8E3DC] dark:border-[#243B30] text-xs"
          >
            <option value="all">All Counting Methods</option>
            <option value="gemini_vision">Gemini Vision</option>
            <option value="browser_vision">Browser Vision</option>
            <option value="camera_capture">Camera Capture</option>
            <option value="manual">Manual</option>
            <option value="iot_device">IoT Device</option>
          </select>
        )}
      </div>

      {/* Data Table */}
      <div className="rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-[#5C7065]">Loading {mode}...</div>
        ) : mode === 'sessions' ? (
          sessions.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#5C7065]">No harvest sessions found.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2EAE5] dark:border-[#1E3328] text-left text-xs font-semibold text-[#5C7065] dark:text-[#8FA89A] bg-[#FAFBF9] dark:bg-[#13221B]">
                    <th className="py-3.5 px-5">Session &amp; Date</th>
                    <th className="py-3.5 px-4">Broker</th>
                    <th className="py-3.5 px-4">Farmer &amp; Farm</th>
                    <th className="py-3.5 px-3 text-right">AI / Confirmed</th>
                    <th className="py-3.5 px-3 text-right">Rate</th>
                    <th className="py-3.5 px-4 text-right">Total</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026]">
                  {sessions.map((s) => (
                    <tr key={s.id} className="hover:bg-[#F7FAF8] dark:hover:bg-[#15241D]">
                      <td className="py-3.5 px-5">
                        <div className="font-mono text-xs font-semibold">{s.session_code}</div>
                        <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
                          {formatDate(s.collection_date)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium">{s.broker_name || '—'}</td>
                      <td className="py-3.5 px-4 text-xs">
                        <div className="font-semibold">{s.farmer_name}</div>
                        <div className="text-[#5C7065] dark:text-[#8FA89A]">
                          {s.farmer_code}
                          {s.farm_name ? ` · ${s.farm_name}` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums">
                        {formatNumber(s.ai_estimated_count)} / <strong>{formatNumber(s.coconut_count)}</strong>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums">
                        {formatINR(s.rate_per_coconut)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold tabular-nums">
                        {formatINR(s.total_amount)}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-semibold">
                        <span
                          className={
                            s.session_status !== 'Completed'
                              ? 'text-blue-700 dark:text-blue-400'
                              : s.payment_status === 'Paid'
                                ? 'text-[#2E7D32] dark:text-[#84CC16]'
                                : 'text-amber-700 dark:text-amber-400'
                          }
                        >
                          {s.session_status === 'Completed' ? s.payment_status : s.session_status}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void openSessionDetail(s.id)}
                            className="p-2 rounded-lg text-[#5C7065] hover:text-[#143D2B] dark:hover:text-white cursor-pointer"
                            title="Inspect full session dossier"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {s.session_status === 'Completed' && (
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(s)}
                              className="p-2 rounded-lg text-[#2E7D32] dark:text-[#84CC16] cursor-pointer"
                              title="Open receipt"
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
          )
        ) : records.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#5C7065]">No harvest records found.</div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2EAE5] dark:border-[#1E3328] text-left text-xs font-semibold text-[#5C7065] dark:text-[#8FA89A] bg-[#FAFBF9] dark:bg-[#13221B]">
                    <th className="py-3.5 px-5">Session</th>
                    <th className="py-3.5 px-4">Broker</th>
                    <th className="py-3.5 px-4">Farmer &amp; Farm</th>
                    <th className="py-3.5 px-4 text-right">Quantity</th>
                    <th className="py-3.5 px-4">Counting Method</th>
                    <th className="py-3.5 px-4">Verification</th>
                    <th className="py-3.5 px-5 text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026]">
                  {records.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F7FAF8] dark:hover:bg-[#15241D]">
                      <td className="py-3 px-5 font-mono text-xs font-semibold">{r.session_code || r.session_id.slice(0, 8)}</td>
                      <td className="py-3 px-4 text-xs">{r.broker_name || '—'}</td>
                      <td className="py-3 px-4 text-xs">
                        <div className="font-semibold">{r.farmer_name || '—'}</div>
                        <div className="text-[#5C7065]">{r.farm_name || 'General'}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums">
                        {formatNumber(r.coconut_count)}
                      </td>
                      <td className="py-3 px-4 text-xs capitalize">{r.counting_method.replace(/_/g, ' ')}</td>
                      <td className="py-3 px-4 text-xs font-semibold capitalize">
                        <span
                          className={
                            r.verification_status === 'verified'
                              ? 'text-[#2E7D32] dark:text-[#84CC16]'
                              : 'text-amber-700 dark:text-amber-400'
                          }
                        >
                          {r.verification_status}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right font-mono text-xs text-[#5C7065]">
                        {new Date(r.recorded_at).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-3 border-t border-[#E2EAE5] dark:border-[#1E3328] flex items-center justify-between text-xs text-[#5C7065]">
              <span>
                Showing page {page} ({records.length} of {totalRecords} records)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-lg border border-[#D4DFD8] dark:border-[#274034] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={page * 20 >= totalRecords}
                  onClick={() => setPage((p) => p + 1)}
                  className="p-1.5 rounded-lg border border-[#D4DFD8] dark:border-[#274034] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Full Session Detail Modal */}
      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#243B30] shadow-2xl">
            <div className="px-6 py-4 flex items-center justify-between border-b border-[#E2EAE5] dark:border-[#1E3328]">
              <div>
                <div className="font-mono text-xs font-semibold text-[#2E7D32] dark:text-[#84CC16]">
                  {detail.session.session_code} · Broker: {detail.session.broker_name}
                </div>
                <h3 className="font-display text-lg font-bold">
                  {detail.session.farmer_name} ({detail.session.farmer_code})
                  {detail.session.farm_name ? ` — ${detail.session.farm_name}` : ''}
                </h3>
              </div>
              <button type="button" onClick={() => setDetail(null)} className="p-2 text-[#5C7065]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-5 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                  <div className="text-[#5C7065]">Confirmed Qty</div>
                  <div className="font-mono text-lg font-bold mt-0.5">
                    {formatNumber(detail.session.coconut_count)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                  <div className="text-[#5C7065]">Rate</div>
                  <div className="font-mono text-lg font-bold mt-0.5">
                    {formatINR(detail.session.rate_per_coconut)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                  <div className="text-[#5C7065]">Total</div>
                  <div className="font-mono text-lg font-bold mt-0.5">
                    {formatINR(detail.session.total_amount)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                  <div className="text-[#5C7065]">Outstanding</div>
                  <div className="font-mono text-lg font-bold text-amber-700 dark:text-amber-400 mt-0.5">
                    {formatINR(detail.session.outstanding_amount)}
                  </div>
                </div>
              </div>

              <div>
                <h4 className="font-display text-sm font-bold mb-2">
                  Count History &amp; Corrections ({detail.countLogs.length})
                </h4>
                <div className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026] border border-[#E2EAE5] dark:border-[#1E3328] rounded-xl">
                  {detail.countLogs.map((log) => (
                    <div key={log.id} className="p-3 flex items-center justify-between">
                      <div>
                        <div className="font-semibold capitalize">{log.detection_source.replace(/_/g, ' ')}</div>
                        <div className="text-[#5C7065]">{log.correction_reason || 'Direct record'}</div>
                      </div>
                      <div className="font-mono text-right">
                        {log.detected_count} → <strong>{log.confirmed_count}</strong>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="font-display text-sm font-bold mb-2">Payments ({detail.payments.length})</h4>
                {detail.payments.length === 0 ? (
                  <p className="text-[#5C7065]">No payments recorded yet.</p>
                ) : (
                  <div className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026] border border-[#E2EAE5] dark:border-[#1E3328] rounded-xl">
                    {detail.payments.map((p) => (
                      <div key={p.id} className="p-3 flex items-center justify-between">
                        <div>
                          <div className="font-semibold">{p.payment_method}</div>
                          <div className="text-[#5C7065]">{formatDate(p.payment_date)}</div>
                        </div>
                        <span className="font-mono font-bold text-[#2E7D32] dark:text-[#84CC16]">
                          {formatINR(p.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {detail.mediaFiles && detail.mediaFiles.length > 0 && (
                <div>
                  <h4 className="font-display text-sm font-bold mb-2">
                    Uploaded Media &amp; Receipts ({detail.mediaFiles.length})
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {detail.mediaFiles.map((file) => (
                      <a
                        key={file.id}
                        href={file.signed_url || '#'}
                        target="_blank"
                        rel="noreferrer"
                        className="p-2 rounded-xl border border-[#E2EAE5] dark:border-[#1E3328] hover:border-[#2E7D32] space-y-1.5"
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
