import { useEffect, useState, useCallback, type ChangeEvent, type FormEvent } from 'react';
import {
  Search,
  UserPlus,
  Edit3,
  Trash2,
  Eye,
  X,
  ScanEye,
  Phone,
  MapPin,
  AlertTriangle,
  Plus,
  Camera,
  Sprout,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { formatDate, formatINR, formatNumber, getTodayInputDate } from '../lib/format.ts';
import type { Farm, Farmer, HarvestingSession, MediaFileRecord, PaymentRecord, User } from '../types/index.ts';

interface FarmersViewProps {
  user: User;
  openAddOnMount?: boolean;
  onConsumeOpenAdd?: () => void;
  onStartCountingForFarmer: (farmerId: string) => void;
  onOpenReceipt: (session: HarvestingSession) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

interface FarmerFormState {
  farmer_name: string;
  mobile: string;
  village: string;
  district: string;
  state: string;
  pin_code: string;
  address: string;
  farm_name: string;
  gps_latitude: string;
  gps_longitude: string;
  rate_per_coconut: string;
  registration_date: string;
  notes: string;
}

export function FarmersView({
  user,
  openAddOnMount = false,
  onConsumeOpenAdd,
  onStartCountingForFarmer,
  onOpenReceipt,
  onToast,
}: FarmersViewProps) {
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [districtFilter, setDistrictFilter] = useState('all');
  const [balanceFilter, setBalanceFilter] = useState<'all' | 'pending' | 'settled'>('all');

  // Add/Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingFarmer, setEditingFarmer] = useState<Farmer | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState<FarmerFormState>({
    farmer_name: '',
    mobile: '',
    village: '',
    district: '',
    state: 'Tamil Nadu',
    pin_code: '',
    address: '',
    farm_name: '',
    gps_latitude: '',
    gps_longitude: '',
    rate_per_coconut: String(user.default_rate || 15),
    registration_date: getTodayInputDate(),
    notes: '',
  });

  // Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<Farmer | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Farmer Details Drawer
  const [detailData, setDetailData] = useState<{
    farmer: Farmer;
    farms: Farm[];
    sessions: HarvestingSession[];
    payments: PaymentRecord[];
    mediaFiles?: MediaFileRecord[];
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [addingFarm, setAddingFarm] = useState(false);
  const [savingFarm, setSavingFarm] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [farmForm, setFarmForm] = useState({
    farm_name: '',
    gps_latitude: '',
    gps_longitude: '',
    address: '',
    village: '',
    district: '',
  });

  const loadFarmers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('q', search.trim());
      if (districtFilter !== 'all') params.set('district', districtFilter);
      if (balanceFilter !== 'all') params.set('balance', balanceFilter);
      const res = await apiRequest<{ farmers: Farmer[] }>(`/api/farmers?${params.toString()}`);
      setFarmers(res.farmers);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load farmers.');
    } finally {
      setLoading(false);
    }
  }, [search, districtFilter, balanceFilter, onToast]);

  useEffect(() => {
    void loadFarmers();
  }, [loadFarmers]);

  const openAddModal = useCallback(() => {
    setEditingFarmer(null);
    setFormError(null);
    setForm({
      farmer_name: '',
      mobile: '',
      village: '',
      district: '',
      state: 'Tamil Nadu',
      pin_code: '',
      address: '',
      farm_name: '',
      gps_latitude: '',
      gps_longitude: '',
      rate_per_coconut: String(user.default_rate || 15),
      registration_date: getTodayInputDate(),
      notes: '',
    });
    setFormOpen(true);
  }, [user.default_rate]);

  useEffect(() => {
    if (openAddOnMount) {
      openAddModal();
      onConsumeOpenAdd?.();
    }
  }, [openAddOnMount, openAddModal, onConsumeOpenAdd]);

  const openEditModal = (farmer: Farmer) => {
    setEditingFarmer(farmer);
    setFormError(null);
    setForm({
      farmer_name: farmer.farmer_name,
      mobile: farmer.mobile,
      village: farmer.village,
      district: farmer.district,
      state: farmer.state || '',
      pin_code: farmer.pin_code || '',
      address: farmer.address,
      farm_name: farmer.farm_name,
      gps_latitude: '',
      gps_longitude: '',
      rate_per_coconut: String(farmer.rate_per_coconut),
      registration_date: farmer.registration_date,
      notes: farmer.notes,
    });
    setFormOpen(true);
  };

  const handleSaveFarmer = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const rateNum = Number(form.rate_per_coconut);
    if (!Number.isFinite(rateNum) || rateNum <= 0) {
      setFormError('Agreed rate per coconut must be greater than ₹0.');
      return;
    }

    const latVal = form.gps_latitude.trim() ? Number(form.gps_latitude) : null;
    const lngVal = form.gps_longitude.trim() ? Number(form.gps_longitude) : null;
    const payload = {
      farmer_name: form.farmer_name,
      mobile: form.mobile,
      village: form.village,
      district: form.district,
      state: form.state || undefined,
      pin_code: form.pin_code || undefined,
      address: form.address || undefined,
      farm_name: form.farm_name || undefined,
      gps_latitude: latVal !== null && Number.isFinite(latVal) ? latVal : null,
      gps_longitude: lngVal !== null && Number.isFinite(lngVal) ? lngVal : null,
      rate_per_coconut: rateNum,
      notes: form.notes || undefined,
    };

    setSaving(true);
    try {
      if (editingFarmer) {
        await apiRequest(`/api/farmers/${editingFarmer.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onToast('success', `${form.farmer_name} updated. Historical session rates remain unchanged.`);
      } else {
        const res = await apiRequest<{ farmer: Farmer }>('/api/farmers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onToast('success', `Registered ${res.farmer.farmer_name} (${res.farmer.farmer_code}).`);
      }
      setFormOpen(false);
      await loadFarmers();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save farmer.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteFarmer = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/farmers/${deleteTarget.id}`, { method: 'DELETE' });
      onToast('info', `Archived/removed ${deleteTarget.farmer_name} (${deleteTarget.farmer_code}).`);
      setDeleteTarget(null);
      if (detailData?.farmer.id === deleteTarget.id) {
        setDetailData(null);
      }
      await loadFarmers();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to delete farmer.');
    } finally {
      setDeleting(false);
    }
  };

  const openFarmerDetails = async (farmerId: string) => {
    setDetailLoading(true);
    try {
      const res = await apiRequest<{
        farmer: Farmer;
        farms: Farm[];
        sessions: HarvestingSession[];
        payments: PaymentRecord[];
        mediaFiles?: MediaFileRecord[];
      }>(`/api/farmers/${farmerId}`);
      setDetailData(res);
      setAddingFarm(false);
      setFarmForm({
        farm_name: '',
        gps_latitude: '',
        gps_longitude: '',
        address: res.farmer.address || '',
        village: res.farmer.village || '',
        district: res.farmer.district || '',
      });
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load farmer details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleAddFarm = async (e: FormEvent) => {
    e.preventDefault();
    if (!detailData) return;
    setSavingFarm(true);
    try {
      const lat = farmForm.gps_latitude.trim() ? Number(farmForm.gps_latitude) : null;
      const lng = farmForm.gps_longitude.trim() ? Number(farmForm.gps_longitude) : null;
      await apiRequest('/api/farms', {
        method: 'POST',
        body: JSON.stringify({
          farmer_id: detailData.farmer.id,
          farm_name: farmForm.farm_name,
          gps_latitude: lat !== null && Number.isFinite(lat) ? lat : null,
          gps_longitude: lng !== null && Number.isFinite(lng) ? lng : null,
          address: farmForm.address || undefined,
          village: farmForm.village || detailData.farmer.village,
          district: farmForm.district || detailData.farmer.district,
        }),
      });
      onToast('success', `Farm "${farmForm.farm_name}" linked to ${detailData.farmer.farmer_name}.`);
      await openFarmerDetails(detailData.farmer.id);
      await loadFarmers();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to register farm.');
    } finally {
      setSavingFarm(false);
    }
  };

  const handleUploadEntityPhoto = (
    e: ChangeEvent<HTMLInputElement>,
    category: 'farmer_photo' | 'farm_photo',
    farmId?: string,
  ) => {
    const file = e.target.files?.[0];
    if (!file || !detailData) return;
    if (!file.type.startsWith('image/')) {
      onToast('error', 'Select a valid JPG, PNG, or WebP photo.');
      return;
    }
    setUploadingPhoto(true);
    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        await apiRequest('/api/media/upload', {
          method: 'POST',
          body: JSON.stringify({
            file_name: file.name,
            file_type: file.type,
            category,
            base64_data: String(reader.result || ''),
            farmer_id: detailData.farmer.id,
            farm_id: farmId || null,
          }),
        });
        onToast('success', `${category === 'farm_photo' ? 'Farm' : 'Farmer'} photo uploaded & synced.`);
        await openFarmerDetails(detailData.farmer.id);
      } catch (err) {
        onToast('error', err instanceof Error ? err.message : 'Photo upload failed.');
      } finally {
        setUploadingPhoto(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const districts = Array.from(new Set(farmers.map((f) => f.district).filter(Boolean))).sort();

  return (
    <div className="space-y-6">
      {/* Header & Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#6A7F73] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by farmer name, FARM-ID, mobile, or village..."
              className="w-full h-11 pl-10 pr-4 rounded-xl bg-white dark:bg-[#101C16] border border-[#D8E3DC] dark:border-[#243B30] text-sm focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
            />
          </div>

          <select
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            aria-label="Filter by district"
            className="h-11 px-3.5 rounded-xl bg-white dark:bg-[#101C16] border border-[#D8E3DC] dark:border-[#243B30] text-sm focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
          >
            <option value="all">All Districts</option>
            {districts.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <div className="inline-flex p-1 rounded-xl bg-[#EEF3F0] dark:bg-[#172820] self-start">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'pending', label: 'Balance Due' },
                { id: 'settled', label: 'Settled' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBalanceFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  balanceFilter === tab.id
                    ? 'bg-white dark:bg-[#20382D] text-[#143D2B] dark:text-white shadow-xs'
                    : 'text-[#5C7065] dark:text-[#9CB3A6]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#143D2B] hover:bg-[#1B4D3E] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          Add New Farmer
        </button>
      </div>

      {/* Farmers Registry Table */}
      <div className="rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-12 rounded-xl bg-[#F2F6F3] dark:bg-[#172820] animate-pulse" />
            ))}
          </div>
        ) : farmers.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <h3 className="font-display text-lg font-bold text-[#0F1F17] dark:text-white">
              No farmers found
            </h3>
            <p className="text-sm text-[#5C7065] dark:text-[#8FA89A] max-w-md mx-auto">
              Register your coconut farmers with their agreed per-coconut rate to start isolated
              harvest counting sessions and automated payment tracking.
            </p>
            <button
              type="button"
              onClick={openAddModal}
              className="mt-2 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#143D2B] text-white text-sm font-semibold cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Register First Farmer
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2EAE5] dark:border-[#1E3328] text-left text-xs font-semibold text-[#5C7065] dark:text-[#8FA89A] bg-[#FAFBF9] dark:bg-[#13221B]">
                  <th className="py-3.5 px-5">Farmer ID &amp; Name</th>
                  <th className="py-3.5 px-4">Location &amp; Mobile</th>
                  <th className="py-3.5 px-4 text-right">Agreed Rate</th>
                  <th className="py-3.5 px-4 text-right">Total Coconuts</th>
                  <th className="py-3.5 px-4 text-right">Total Value</th>
                  <th className="py-3.5 px-4 text-right">Outstanding</th>
                  <th className="py-3.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026]">
                {farmers.map((farmer) => (
                  <tr
                    key={farmer.id}
                    className="hover:bg-[#F7FAF8] dark:hover:bg-[#15241D] transition-colors"
                  >
                    <td className="py-3.5 px-5">
                      <div className="font-semibold text-[#0F1F17] dark:text-white">
                        {farmer.farmer_name}
                      </div>
                      <div className="text-xs font-mono text-[#5C7065] dark:text-[#8FA89A]">
                        {farmer.farmer_code}
                        {farmer.farm_name ? ` · ${farmer.farm_name}` : ''}
                        {farmer.is_demo === 1 ? ' · Sample Demo' : ''}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="text-[#2A3F34] dark:text-[#D1E0D8]">
                        {farmer.village}, {farmer.district}
                      </div>
                      <div className="text-xs font-mono text-[#6A7F73] dark:text-[#8FA89A]">
                        {farmer.mobile}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums text-[#143D2B] dark:text-[#BEF264]">
                      {formatINR(farmer.rate_per_coconut)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums">
                      {formatNumber(farmer.total_coconuts)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      {formatINR(farmer.total_amount)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums">
                      <span
                        className={
                          Number(farmer.outstanding_amount) > 0
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-[#2E7D32] dark:text-[#84CC16]'
                        }
                      >
                        {formatINR(farmer.outstanding_amount)}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onStartCountingForFarmer(farmer.id)}
                          title="Start coconut counting for this farmer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#EDF6EE] dark:bg-[#193325] text-[#143D2B] dark:text-[#BEF264] hover:bg-[#DFEFE2] text-xs font-semibold cursor-pointer"
                        >
                          <ScanEye className="w-3.5 h-3.5" />
                          Count
                        </button>
                        <button
                          type="button"
                          onClick={() => void openFarmerDetails(farmer.id)}
                          aria-label={`View ${farmer.farmer_name}`}
                          className="p-2 rounded-lg text-[#5C7065] hover:text-[#143D2B] dark:hover:text-white hover:bg-[#EEF3F0] dark:hover:bg-[#1C2F26] cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(farmer)}
                          aria-label={`Edit ${farmer.farmer_name}`}
                          className="p-2 rounded-lg text-[#5C7065] hover:text-[#143D2B] dark:hover:text-white hover:bg-[#EEF3F0] dark:hover:bg-[#1C2F26] cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(farmer)}
                          aria-label={`Delete ${farmer.farmer_name}`}
                          className="p-2 rounded-lg text-[#5C7065] hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Farmer Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#243B30] shadow-2xl">
            <div className="px-6 py-4 flex items-center justify-between border-b border-[#E2EAE5] dark:border-[#1E3328]">
              <div>
                <h2 className="font-display text-lg font-bold">
                  {editingFarmer ? `Edit Farmer (${editingFarmer.farmer_code})` : 'Register New Farmer'}
                </h2>
                <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
                  {editingFarmer
                    ? 'Updating the agreed rate applies only to future harvesting sessions.'
                    : 'A unique Farmer ID (e.g., FARM-0001) will be automatically assigned.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-2 text-[#5C7065] hover:text-[#0F1F17] dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveFarmer} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Farmer Name *</label>
                  <input
                    type="text"
                    required
                    value={form.farmer_name}
                    onChange={(e) => setForm({ ...form, farmer_name: e.target.value })}
                    placeholder="e.g., Mohan Kumar"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Mobile Number *</label>
                  <input
                    type="tel"
                    required
                    value={form.mobile}
                    onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                    placeholder="e.g., 9842212345"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Village *</label>
                  <input
                    type="text"
                    required
                    value={form.village}
                    onChange={(e) => setForm({ ...form, village: e.target.value })}
                    placeholder="e.g., Pollachi"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">District *</label>
                  <input
                    type="text"
                    required
                    value={form.district}
                    onChange={(e) => setForm({ ...form, district: e.target.value })}
                    placeholder="e.g., Coimbatore"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Farm / Grove Name (Optional)</label>
                  <input
                    type="text"
                    value={form.farm_name}
                    onChange={(e) => setForm({ ...form, farm_name: e.target.value })}
                    placeholder="e.g., Sri Lakshmi Coconut Farm"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Agreed Rate Per Coconut (₹) *</label>
                  <input
                    type="number"
                    required
                    step="0.25"
                    min="0.5"
                    value={form.rate_per_coconut}
                    onChange={(e) => setForm({ ...form, rate_per_coconut: e.target.value })}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">State</label>
                  <input
                    type="text"
                    value={form.state}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                    placeholder="e.g., Tamil Nadu"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">PIN Code</label>
                  <input
                    type="text"
                    value={form.pin_code}
                    onChange={(e) => setForm({ ...form, pin_code: e.target.value })}
                    placeholder="e.g., 642001"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium mb-1">Full Address</label>
                  <input
                    type="text"
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    placeholder="Door no, street, landmark, pin code"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  />
                </div>
                {!editingFarmer && (
                  <>
                    <div>
                      <label className="block text-sm font-medium mb-1">Primary Farm GPS Latitude (Optional)</label>
                      <input
                        type="number"
                        step="any"
                        value={form.gps_latitude}
                        onChange={(e) => setForm({ ...form, gps_latitude: e.target.value })}
                        placeholder="e.g., 10.6582"
                        className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1">Primary Farm GPS Longitude (Optional)</label>
                      <input
                        type="number"
                        step="any"
                        value={form.gps_longitude}
                        onChange={(e) => setForm({ ...form, gps_longitude: e.target.value })}
                        placeholder="e.g., 77.0085"
                        className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                      />
                    </div>
                  </>
                )}
                <div>
                  <label className="block text-sm font-medium mb-1">Registration Date</label>
                  <input
                    type="date"
                    value={form.registration_date}
                    onChange={(e) => setForm({ ...form, registration_date: e.target.value })}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Additional Notes</label>
                  <input
                    type="text"
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="Variety, harvest schedule, UPI details..."
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  />
                </div>
              </div>

              <div className="pt-4 flex items-center justify-end gap-3 border-t border-[#E2EAE5] dark:border-[#1E3328]">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-[#143D2B] hover:bg-[#1B4D3E] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                >
                  {saving ? 'Saving...' : editingFarmer ? 'Save Changes' : 'Register Farmer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#243B30] p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-base font-bold">Delete Farmer Record?</h3>
                <p className="text-sm text-[#5C7065] dark:text-[#9CB3A6] mt-1">
                  This permanently deletes{' '}
                  <strong className="text-[#0F1F17] dark:text-white">
                    {deleteTarget.farmer_name} ({deleteTarget.farmer_code})
                  </strong>{' '}
                  and all associated harvesting sessions and payment records. This action cannot be
                  undone.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#D4DFD8] dark:border-[#274034] text-sm font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteFarmer}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer"
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Farmer Profile & Individual History Slide-Over */}
      {(detailData || detailLoading) && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/45">
          <div className="w-full max-w-2xl bg-white dark:bg-[#101C16] h-full overflow-y-auto shadow-2xl border-l border-[#E2EAE5] dark:border-[#243B30]">
            {detailLoading && !detailData ? (
              <div className="p-8 text-sm text-[#5C7065]">Loading farmer profile...</div>
            ) : detailData ? (
              <div className="p-6 space-y-6">
                <div className="flex items-start justify-between gap-4 border-b border-[#E2EAE5] dark:border-[#1E3328] pb-4">
                  <div>
                    <div className="font-mono text-xs text-[#2E7D32] dark:text-[#84CC16] font-semibold">
                      {detailData.farmer.farmer_code}
                    </div>
                    <h2 className="font-display text-xl font-bold mt-0.5">
                      {detailData.farmer.farmer_name}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5C7065] dark:text-[#9CB3A6] mt-1.5">
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5" />
                        {detailData.farmer.mobile}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {detailData.farmer.village}, {detailData.farmer.district}
                      </span>
                      <span>Registered {formatDate(detailData.farmer.registration_date)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDetailData(null)}
                    className="p-2 text-[#5C7065] hover:text-[#0F1F17] dark:hover:text-white"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Farmer KPI Row */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                    <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Agreed Rate</div>
                    <div className="font-mono text-lg font-bold tabular-nums mt-1">
                      {formatINR(detailData.farmer.rate_per_coconut)}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                    <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Coconuts</div>
                    <div className="font-mono text-lg font-bold tabular-nums mt-1">
                      {formatNumber(detailData.farmer.total_coconuts)}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                    <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Total Value</div>
                    <div className="font-mono text-lg font-bold tabular-nums mt-1">
                      {formatINR(detailData.farmer.total_amount)}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                    <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Outstanding</div>
                    <div className="font-mono text-lg font-bold tabular-nums mt-1 text-amber-700 dark:text-amber-400">
                      {formatINR(detailData.farmer.outstanding_amount)}
                    </div>
                  </div>
                </div>

                {(detailData.farmer.address || detailData.farmer.notes) && (
                  <div className="text-xs text-[#44594E] dark:text-[#A9BEB2] space-y-1">
                    {detailData.farmer.address && <p>Address: {detailData.farmer.address}</p>}
                    {detailData.farmer.notes && <p>Notes: {detailData.farmer.notes}</p>}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const id = detailData.farmer.id;
                      setDetailData(null);
                      onStartCountingForFarmer(id);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#143D2B] text-white text-sm font-semibold cursor-pointer"
                  >
                    <ScanEye className="w-4 h-4 text-[#BEF264]" />
                    Start Coconut Counting
                  </button>
                  <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] hover:border-[#2E7D32] text-xs font-semibold cursor-pointer">
                    <Camera className="w-4 h-4 text-[#2E7D32] dark:text-[#84CC16]" />
                    {uploadingPhoto ? 'Uploading...' : 'Upload Farmer Photo'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={uploadingPhoto}
                      onChange={(e) => handleUploadEntityPhoto(e, 'farmer_photo')}
                      className="hidden"
                    />
                  </label>
                </div>

                {/* Registered Farms & Groves (Multiple Farms Per Farmer) */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold flex items-center gap-1.5">
                      <Sprout className="w-4 h-4 text-[#2E7D32] dark:text-[#84CC16]" />
                      Registered Farms ({detailData.farms?.length || 0})
                    </h3>
                    <button
                      type="button"
                      onClick={() => setAddingFarm((v) => !v)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#EDF6EE] dark:bg-[#193325] text-[#143D2B] dark:text-[#BEF264] text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Farm
                    </button>
                  </div>

                  {addingFarm && (
                    <form
                      onSubmit={handleAddFarm}
                      className="p-4 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D] border border-[#DCE5DF] dark:border-[#243B30] space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-medium mb-1">Farm / Grove Name *</label>
                          <input
                            type="text"
                            required
                            value={farmForm.farm_name}
                            onChange={(e) => setFarmForm({ ...farmForm, farm_name: e.target.value })}
                            placeholder="e.g., East Canal Coconut Plot"
                            className="w-full h-9 px-3 rounded-lg border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#101C16] text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium mb-1">GPS Latitude</label>
                          <input
                            type="number"
                            step="any"
                            value={farmForm.gps_latitude}
                            onChange={(e) => setFarmForm({ ...farmForm, gps_latitude: e.target.value })}
                            placeholder="10.6582"
                            className="w-full h-9 px-3 rounded-lg border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#101C16] text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium mb-1">GPS Longitude</label>
                          <input
                            type="number"
                            step="any"
                            value={farmForm.gps_longitude}
                            onChange={(e) => setFarmForm({ ...farmForm, gps_longitude: e.target.value })}
                            placeholder="77.0085"
                            className="w-full h-9 px-3 rounded-lg border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#101C16] text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium mb-1">Village</label>
                          <input
                            type="text"
                            value={farmForm.village}
                            onChange={(e) => setFarmForm({ ...farmForm, village: e.target.value })}
                            className="w-full h-9 px-3 rounded-lg border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#101C16] text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium mb-1">District</label>
                          <input
                            type="text"
                            value={farmForm.district}
                            onChange={(e) => setFarmForm({ ...farmForm, district: e.target.value })}
                            className="w-full h-9 px-3 rounded-lg border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#101C16] text-xs"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setAddingFarm(false)}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={savingFarm}
                          className="px-4 py-1.5 rounded-lg bg-[#143D2B] text-white text-xs font-semibold cursor-pointer"
                        >
                          {savingFarm ? 'Saving...' : 'Save Farm'}
                        </button>
                      </div>
                    </form>
                  )}

                  {!detailData.farms || detailData.farms.length === 0 ? (
                    <p className="text-xs text-[#6A7F73]">No separate farms registered yet. Add one above to track GPS coordinates and farm-wise harvests.</p>
                  ) : (
                    <div className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026] border border-[#E2EAE5] dark:border-[#1E3328] rounded-xl overflow-hidden">
                      {detailData.farms.map((farm) => (
                        <div key={farm.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                          <div>
                            <div className="font-semibold text-[#0F1F17] dark:text-white">
                              {farm.farm_name}{' '}
                              <span className="font-mono text-[11px] text-[#5C7065] dark:text-[#8FA89A]">
                                ({farm.farm_code})
                              </span>
                            </div>
                            <div className="text-[#5C7065] dark:text-[#8FA89A] mt-0.5">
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
                                    GPS {farm.gps_latitude.toFixed(4)}, {farm.gps_longitude.toFixed(4)}
                                  </a>
                                </>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="font-mono font-semibold tabular-nums">
                              {formatNumber(farm.total_coconuts || 0)} nuts
                            </span>
                            <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#D4DFD8] dark:border-[#274034] hover:border-[#2E7D32] text-[11px] font-semibold cursor-pointer">
                              <Camera className="w-3 h-3" />
                              Photo
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                disabled={uploadingPhoto}
                                onChange={(e) => handleUploadEntityPhoto(e, 'farm_photo', farm.id)}
                                className="hidden"
                              />
                            </label>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Individual Harvesting History */}
                <div>
                  <h3 className="font-display text-sm font-bold mb-3">
                    Harvesting History ({detailData.sessions.length})
                  </h3>
                  {detailData.sessions.length === 0 ? (
                    <p className="text-xs text-[#6A7F73]">No harvesting sessions for this farmer yet.</p>
                  ) : (
                    <div className="divide-y divide-[#EDF2EF] dark:divide-[#1D3026] border border-[#E2EAE5] dark:border-[#1E3328] rounded-xl overflow-hidden">
                      {detailData.sessions.map((s) => (
                        <div key={s.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                          <div>
                            <div className="font-mono font-semibold text-[#0F1F17] dark:text-white">
                              {s.session_code}
                            </div>
                            <div className="text-[#5C7065] dark:text-[#8FA89A] mt-0.5">
                              {formatDate(s.collection_date)} · {formatNumber(s.coconut_count)} coconuts ×{' '}
                              {formatINR(s.rate_per_coconut)}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-mono font-bold tabular-nums">{formatINR(s.total_amount)}</div>
                            <div className="mt-0.5 flex items-center justify-end gap-2">
                              <span
                                className={
                                  s.payment_status === 'Paid'
                                    ? 'text-[#2E7D32] dark:text-[#84CC16] font-semibold'
                                    : 'text-amber-700 dark:text-amber-400 font-semibold'
                                }
                              >
                                {s.session_status === 'Completed' ? s.payment_status : s.session_status}
                              </span>
                              {s.session_status === 'Completed' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenReceipt({
                                      ...s,
                                      farmer_name: detailData.farmer.farmer_name,
                                      farmer_code: detailData.farmer.farmer_code,
                                      mobile: detailData.farmer.mobile,
                                      village: detailData.farmer.village,
                                      district: detailData.farmer.district,
                                    })
                                  }
                                  className="text-[#143D2B] dark:text-[#BEF264] font-semibold hover:underline cursor-pointer"
                                >
                                  Receipt
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
