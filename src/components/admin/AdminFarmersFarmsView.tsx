import { useCallback, useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { Download, Eye, ExternalLink, FileSpreadsheet, MapPin, Phone, Search, X } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { formatDate, formatINR, formatNumber, getTodayInputDate } from '../../lib/format.ts';
import type {
  BrokerRecord,
  Farm,
  Farmer,
  HarvestingSession,
  MediaFileRecord,
  PaymentRecord,
} from '../../types/index.ts';

interface AdminFarmersFarmsViewProps {
  mode: 'farmers' | 'farms';
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function AdminFarmersFarmsView({ mode, onToast }: AdminFarmersFarmsViewProps) {
  const [brokers, setBrokers] = useState<BrokerRecord[]>([]);
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [farms, setFarms] = useState<Farm[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [brokerFilter, setBrokerFilter] = useState('all');
  const [villageFilter, setVillageFilter] = useState('all');

  // Detailed Farmer Profile Modal
  const [farmerDetail, setFarmerDetail] = useState<{
    farmer: Farmer;
    farms: Farm[];
    sessions: HarvestingSession[];
    payments: PaymentRecord[];
    mediaFiles?: MediaFileRecord[];
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (brokerFilter !== 'all') params.set('brokerId', brokerFilter);
      if (mode === 'farmers' && villageFilter !== 'all') params.set('village', villageFilter);

      const [brokersRes, primaryRes] = await Promise.all([
        apiRequest<{ brokers: BrokerRecord[] }>('/api/admin/brokers'),
        mode === 'farmers'
          ? apiRequest<{ farmers: Farmer[] }>(`/api/admin/farmers?${params.toString()}`)
          : apiRequest<{ farms: Farm[] }>(`/api/admin/farms?${params.toString()}`),
      ]);
      setBrokers(brokersRes.brokers);
      if (mode === 'farmers') {
        setFarmers((primaryRes as { farmers: Farmer[] }).farmers);
      } else {
        setFarms((primaryRes as { farms: Farm[] }).farms);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : `Unable to load ${mode}.`);
    } finally {
      setLoading(false);
    }
  }, [mode, search, brokerFilter, villageFilter, onToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openFarmerProfile = async (farmerId: string) => {
    setDetailLoading(true);
    try {
      const res = await apiRequest<{
        farmer: Farmer;
        farms: Farm[];
        sessions: HarvestingSession[];
        payments: PaymentRecord[];
        mediaFiles?: MediaFileRecord[];
      }>(`/api/farmers/${farmerId}`);
      setFarmerDetail(res);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load farmer profile.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleExportFarmersExcel = () => {
    const wb = XLSX.utils.book_new();
    const sheet = XLSX.utils.json_to_sheet(
      farmers.map((f) => ({
        'Farmer ID': f.farmer_code,
        Name: f.farmer_name,
        Phone: f.mobile,
        Village: f.village,
        District: f.district,
        Broker: f.broker_name || '',
        Farms: f.farm_count || 0,
        Sessions: f.session_count || 0,
        Coconuts: f.total_coconuts || 0,
        'Harvest Value (INR)': f.total_amount || 0,
        'Total Paid (INR)': f.total_paid || 0,
        'Outstanding (INR)': f.outstanding_amount || 0,
        'Registered Date': f.registration_date,
      })),
    );
    XLSX.utils.book_append_sheet(wb, sheet, 'All Farmers');
    XLSX.writeFile(wb, `COCOPULSE_All_Farmers_${getTodayInputDate()}.xlsx`);
    onToast('success', 'Exported All Farmers registry as Excel.');
  };

  const handleExportFarmersCSV = () => {
    const headers = [
      'Farmer ID',
      'Name',
      'Phone',
      'Village',
      'District',
      'Broker',
      'Farms',
      'Sessions',
      'Coconuts',
      'Harvest Value',
      'Total Paid',
      'Outstanding',
      'Registration Date',
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = farmers.map((f) =>
      [
        f.farmer_code,
        f.farmer_name,
        f.mobile,
        f.village,
        f.district,
        f.broker_name || '',
        f.farm_count || 0,
        f.session_count || 0,
        f.total_coconuts || 0,
        f.total_amount || 0,
        f.total_paid || 0,
        f.outstanding_amount || 0,
        f.registration_date,
      ]
        .map(esc)
        .join(','),
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `COCOPULSE_All_Farmers_${getTodayInputDate()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onToast('success', 'Exported All Farmers registry as CSV.');
  };

  const villages = Array.from(new Set(farmers.map((f) => f.village).filter(Boolean))).sort();

  return (
    <div className="space-y-6">
      {/* Filters & Export Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-[#6A7F73] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                mode === 'farmers'
                  ? 'Search farmer name, ID, phone, village, broker...'
                  : 'Search farm name, code, farmer, village, district...'
              }
              className="w-full h-10 pl-9 pr-3.5 rounded-xl bg-white dark:bg-[#101C16] border border-[#D8E3DC] dark:border-[#243B30] text-sm"
            />
          </div>

          <select
            value={brokerFilter}
            onChange={(e) => setBrokerFilter(e.target.value)}
            aria-label="Filter by broker"
            className="h-10 px-3 rounded-xl bg-white dark:bg-[#101C16] border border-[#D8E3DC] dark:border-[#243B30] text-xs"
          >
            <option value="all">All Brokers</option>
            {brokers.map((b) => (
              <option key={b.user_id} value={b.user_id}>
                {b.broker_name} ({b.broker_code})
              </option>
            ))}
          </select>

          {mode === 'farmers' && (
            <select
              value={villageFilter}
              onChange={(e) => setVillageFilter(e.target.value)}
              aria-label="Filter by village"
              className="h-10 px-3 rounded-xl bg-white dark:bg-[#101C16] border border-[#D8E3DC] dark:border-[#243B30] text-xs"
            >
              <option value="all">All Villages</option>
              {villages.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          )}
        </div>

        {mode === 'farmers' && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportFarmersExcel}
              disabled={farmers.length === 0}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-white dark:bg-[#101C16] border border-[#D4DFD8] dark:border-[#274034] hover:border-[#2E7D32] text-xs font-semibold cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#2E7D32] dark:text-[#84CC16]" />
              Export Excel
            </button>
            <button
              type="button"
              onClick={handleExportFarmersCSV}
              disabled={farmers.length === 0}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-[#143D2B] text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#BEF264]" />
              Export CSV
            </button>
          </div>
        )}
      </div>

      {/* Main Registry Table */}
      <div className="rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-[#5C7065]">Loading platform {mode}...</div>
        ) : mode === 'farmers' ? (
          farmers.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#5C7065]">No farmers found across brokers.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2EAE5] dark:border-[#1E3328] text-left text-xs font-semibold text-[#5C7065] dark:text-[#8FA89A] bg-[#FAFBF9] dark:bg-[#13221B]">
                    <th className="py-3.5 px-5">Farmer ID &amp; Name</th>
                    <th className="py-3.5 px-4">Location &amp; Phone</th>
                    <th className="py-3.5 px-4">Broker</th>
                    <th className="py-3.5 px-3 text-right">Farms / Sess.</th>
                    <th className="py-3.5 px-4 text-right">Coconuts</th>
                    <th className="py-3.5 px-4 text-right">Value / Paid</th>
                    <th className="py-3.5 px-4 text-right">Outstanding</th>
                    <th className="py-3.5 px-5 text-right">Profile</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026]">
                  {farmers.map((f) => (
                    <tr
                      key={f.id}
                      onClick={() => void openFarmerProfile(f.id)}
                      className="hover:bg-[#F7FAF8] dark:hover:bg-[#15241D] cursor-pointer"
                    >
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-[#0F1F17] dark:text-white">{f.farmer_name}</div>
                        <div className="text-xs font-mono text-[#5C7065] dark:text-[#8FA89A]">
                          {f.farmer_code} · Reg {formatDate(f.registration_date)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <div>
                          {f.village}, {f.district}
                        </div>
                        <div className="font-mono text-[#5C7065] dark:text-[#8FA89A]">{f.mobile}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium">{f.broker_name || '—'}</td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums">
                        {formatNumber(f.farm_count || 0)} / {formatNumber(f.session_count || 0)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold tabular-nums">
                        {formatNumber(f.total_coconuts || 0)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums">
                        <div className="font-semibold">{formatINR(f.total_amount || 0)}</div>
                        <div className="text-[#2E7D32] dark:text-[#84CC16]">{formatINR(f.total_paid || 0)}</div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold tabular-nums">
                        <span
                          className={
                            Number(f.outstanding_amount || 0) > 0
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-[#2E7D32] dark:text-[#84CC16]'
                          }
                        >
                          {formatINR(f.outstanding_amount || 0)}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void openFarmerProfile(f.id);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#EDF6EE] dark:bg-[#193325] text-[#143D2B] dark:text-[#BEF264] text-xs font-semibold cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : farms.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#5C7065]">No farms registered yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2EAE5] dark:border-[#1E3328] text-left text-xs font-semibold text-[#5C7065] dark:text-[#8FA89A] bg-[#FAFBF9] dark:bg-[#13221B]">
                  <th className="py-3.5 px-5">Farm ID &amp; Name</th>
                  <th className="py-3.5 px-4">Farmer &amp; Broker</th>
                  <th className="py-3.5 px-4">Location</th>
                  <th className="py-3.5 px-4">GPS Coordinates</th>
                  <th className="py-3.5 px-4 text-right">Total Coconuts</th>
                  <th className="py-3.5 px-5 text-right">Registered</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026]">
                {farms.map((farm) => (
                  <tr key={farm.id} className="hover:bg-[#F7FAF8] dark:hover:bg-[#15241D]">
                    <td className="py-3.5 px-5">
                      <div className="font-semibold text-[#0F1F17] dark:text-white">{farm.farm_name}</div>
                      <div className="text-xs font-mono text-[#5C7065] dark:text-[#8FA89A]">{farm.farm_code}</div>
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <button
                        type="button"
                        onClick={() => void openFarmerProfile(farm.farmer_id)}
                        className="font-semibold text-[#143D2B] dark:text-[#BEF264] hover:underline cursor-pointer"
                      >
                        {farm.farmer_name} ({farm.farmer_code})
                      </button>
                      <div className="text-[#5C7065] dark:text-[#8FA89A]">Broker: {farm.broker_name || '—'}</div>
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <div>
                        {farm.village}, {farm.district}
                      </div>
                      {farm.address && (
                        <div className="text-[#5C7065] dark:text-[#8FA89A] truncate max-w-[200px]">
                          {farm.address}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono">
                      {farm.gps_latitude !== null && farm.gps_longitude !== null ? (
                        <a
                          href={`https://maps.google.com/?q=${farm.gps_latitude},${farm.gps_longitude}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#2E7D32] dark:text-[#84CC16] hover:underline"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                          {farm.gps_latitude.toFixed(4)}, {farm.gps_longitude.toFixed(4)}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="text-[#6A7F73]">Not set</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-bold tabular-nums">
                      {formatNumber(farm.total_coconuts || 0)}
                    </td>
                    <td className="py-3.5 px-5 text-right text-xs text-[#5C7065] dark:text-[#8FA89A]">
                      {formatDate(farm.registration_date)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Farmer Complete Profile Slide-Over */}
      {(farmerDetail || detailLoading) && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50">
          <div className="w-full max-w-2xl h-full overflow-y-auto bg-white dark:bg-[#101C16] border-l border-[#E2EAE5] dark:border-[#243B30] p-6 space-y-6 shadow-2xl">
            {detailLoading && !farmerDetail ? (
              <div className="text-sm text-[#5C7065]">Loading complete farmer dossier...</div>
            ) : farmerDetail ? (
              <>
                <div className="flex items-start justify-between border-b border-[#E2EAE5] dark:border-[#1E3328] pb-4">
                  <div>
                    <div className="font-mono text-xs font-semibold text-[#2E7D32] dark:text-[#84CC16]">
                      {farmerDetail.farmer.farmer_code} · Broker: {farmerDetail.farmer.broker_name || '—'}
                    </div>
                    <h3 className="font-display text-xl font-bold mt-0.5">{farmerDetail.farmer.farmer_name}</h3>
                    <div className="flex flex-wrap gap-3 text-xs text-[#5C7065] dark:text-[#8FA89A] mt-1">
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5" />
                        {farmerDetail.farmer.mobile}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {farmerDetail.farmer.village}, {farmerDetail.farmer.district}
                      </span>
                    </div>
                  </div>
                  <button type="button" onClick={() => setFarmerDetail(null)} className="p-2 text-[#5C7065]">
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                    <div className="text-[#5C7065]">Coconuts</div>
                    <div className="font-mono text-lg font-bold mt-0.5">
                      {formatNumber(farmerDetail.farmer.total_coconuts || 0)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                    <div className="text-[#5C7065]">Total Value</div>
                    <div className="font-mono text-lg font-bold mt-0.5">
                      {formatINR(farmerDetail.farmer.total_amount || 0)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                    <div className="text-[#5C7065]">Total Paid</div>
                    <div className="font-mono text-lg font-bold text-[#2E7D32] dark:text-[#84CC16] mt-0.5">
                      {formatINR(farmerDetail.farmer.total_paid || 0)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                    <div className="text-[#5C7065]">Outstanding</div>
                    <div className="font-mono text-lg font-bold text-amber-700 dark:text-amber-400 mt-0.5">
                      {formatINR(farmerDetail.farmer.outstanding_amount || 0)}
                    </div>
                  </div>
                </div>

                {/* Associated Farms */}
                <div className="space-y-2 text-xs">
                  <h4 className="font-display text-sm font-bold">
                    Associated Farms ({farmerDetail.farms.length})
                  </h4>
                  {farmerDetail.farms.length === 0 ? (
                    <p className="text-[#5C7065]">No separate farm plots recorded.</p>
                  ) : (
                    <div className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026] border border-[#E2EAE5] dark:border-[#1E3328] rounded-xl">
                      {farmerDetail.farms.map((farm) => (
                        <div key={farm.id} className="p-3 flex items-center justify-between">
                          <div>
                            <div className="font-semibold">
                              {farm.farm_name} <span className="font-mono text-[#5C7065]">({farm.farm_code})</span>
                            </div>
                            <div className="text-[#5C7065]">
                              {farm.village}, {farm.district}
                              {farm.gps_latitude !== null && farm.gps_longitude !== null && (
                                <>
                                  {' · '}
                                  <a
                                    href={`https://maps.google.com/?q=${farm.gps_latitude},${farm.gps_longitude}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="font-mono text-[#2E7D32] dark:text-[#84CC16] hover:underline"
                                  >
                                    {farm.gps_latitude.toFixed(4)}, {farm.gps_longitude.toFixed(4)}
                                  </a>
                                </>
                              )}
                            </div>
                          </div>
                          <span className="font-mono font-bold">{formatNumber(farm.total_coconuts || 0)} nuts</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Harvest History */}
                <div className="space-y-2 text-xs">
                  <h4 className="font-display text-sm font-bold">
                    Harvest History ({farmerDetail.sessions.length})
                  </h4>
                  <div className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026] border border-[#E2EAE5] dark:border-[#1E3328] rounded-xl">
                    {farmerDetail.sessions.map((s) => (
                      <div key={s.id} className="p-3 flex items-center justify-between">
                        <div>
                          <div className="font-mono font-semibold">{s.session_code}</div>
                          <div className="text-[#5C7065]">
                            {formatDate(s.collection_date)} · {formatNumber(s.coconut_count)} ×{' '}
                            {formatINR(s.rate_per_coconut)}
                          </div>
                        </div>
                        <div className="text-right font-mono">
                          <div className="font-bold">{formatINR(s.total_amount)}</div>
                          <div className="text-[#5C7065]">{s.payment_status}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Payment History */}
                <div className="space-y-2 text-xs">
                  <h4 className="font-display text-sm font-bold">
                    Payment Transactions ({farmerDetail.payments.length})
                  </h4>
                  {farmerDetail.payments.length === 0 ? (
                    <p className="text-[#5C7065]">No payments recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026] border border-[#E2EAE5] dark:border-[#1E3328] rounded-xl">
                      {farmerDetail.payments.map((p) => (
                        <div key={p.id} className="p-3 flex items-center justify-between">
                          <div>
                            <div className="font-semibold">
                              {p.payment_method}
                              {p.reference_number ? ` · ${p.reference_number}` : ''}
                            </div>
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
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
