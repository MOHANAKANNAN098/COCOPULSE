import { useCallback, useEffect, useState } from 'react';
import { Download, Eye, FileImage, FileText, Search, Trash2, X } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import type { BrokerRecord, MediaFileRecord } from '../../types/index.ts';

interface AdminMediaLibraryViewProps {
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

const CATEGORIES = [
  { id: 'all', label: 'All Media & Documents' },
  { id: 'coconut_detection', label: 'Coconut Detection' },
  { id: 'harvest_verification', label: 'Harvest Verification' },
  { id: 'farmer_photo', label: 'Farmer Photos' },
  { id: 'farm_photo', label: 'Farm Photos' },
  { id: 'receipt', label: 'Receipts (PDF)' },
  { id: 'report', label: 'Reports' },
  { id: 'document', label: 'Documents' },
] as const;

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AdminMediaLibraryView({ onToast }: AdminMediaLibraryViewProps) {
  const [brokers, setBrokers] = useState<BrokerRecord[]>([]);
  const [files, setFiles] = useState<MediaFileRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('all');
  const [brokerFilter, setBrokerFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [previewFile, setPreviewFile] = useState<MediaFileRecord | null>(null);

  const loadMedia = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (category !== 'all') params.set('category', category);
      if (brokerFilter !== 'all') params.set('brokerId', brokerFilter);
      if (search.trim()) params.set('search', search.trim());
      const [brokersRes, mediaRes] = await Promise.all([
        apiRequest<{ brokers: BrokerRecord[] }>('/api/admin/brokers'),
        apiRequest<{ files: MediaFileRecord[] }>(`/api/admin/media?${params.toString()}`),
      ]);
      setBrokers(brokersRes.brokers);
      setFiles(mediaRes.files);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load centralized media library.');
    } finally {
      setLoading(false);
    }
  }, [category, brokerFilter, search, onToast]);

  useEffect(() => {
    void loadMedia();
  }, [loadMedia]);

  const handleDelete = async (file: MediaFileRecord) => {
    try {
      await apiRequest(`/api/media/${file.id}`, { method: 'DELETE' });
      onToast('info', `Deleted "${file.file_name}" from private storage and database.`);
      if (previewFile?.id === file.id) setPreviewFile(null);
      await loadMedia();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to delete file.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="p-4 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap ${
                category === c.id
                  ? 'bg-[#143D2B] dark:bg-[#84CC16] text-white dark:text-[#071A12]'
                  : 'bg-[#F2F6F3] dark:bg-[#172820] text-[#44594E] dark:text-[#A9BEB2]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-[#6A7F73] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by file name, farmer, farm, session, broker..."
              className="w-full h-10 pl-9 pr-3.5 rounded-xl bg-white dark:bg-[#13221B] border border-[#D4DFD8] dark:border-[#274034] text-sm"
            />
          </div>
          <select
            value={brokerFilter}
            onChange={(e) => setBrokerFilter(e.target.value)}
            className="h-10 px-3 rounded-xl bg-white dark:bg-[#13221B] border border-[#D4DFD8] dark:border-[#274034] text-xs"
          >
            <option value="all">All Brokers</option>
            {brokers.map((b) => (
              <option key={b.user_id} value={b.user_id}>
                {b.broker_name} ({b.broker_code})
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="p-8 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] text-sm text-[#5C7065]">
          Loading private storage assets &amp; signed URLs...
        </div>
      ) : files.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] text-center space-y-2">
          <FileImage className="w-7 h-7 text-[#5C7065] mx-auto" />
          <p className="text-sm font-semibold">No media files stored for this filter yet.</p>
          <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
            Coconut detection photos, farmer/farm photographs, and downloaded PDF receipts automatically
            appear here with authorized signed URLs.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {files.map((file) => {
            const isImg = file.file_type.startsWith('image/');
            const downloadHref = file.signed_url
              ? `${file.signed_url}${file.signed_url.includes('?') ? '&' : '?'}download=1`
              : '#';
            return (
              <div
                key={file.id}
                className="rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div
                    onClick={() => setPreviewFile(file)}
                    className="h-44 bg-[#0B1410] flex items-center justify-center overflow-hidden cursor-pointer relative"
                  >
                    {isImg && file.signed_url ? (
                      <img
                        src={file.signed_url}
                        alt={file.file_name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-[#BEF264]">
                        <FileText className="w-8 h-8" />
                        <span className="font-mono text-xs uppercase">{file.category.replace(/_/g, ' ')}</span>
                      </div>
                    )}
                    <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/70 text-[#BEF264] font-mono text-[10px]">
                      {file.storage_bucket}
                    </span>
                  </div>

                  <div className="p-4 space-y-1.5 text-xs">
                    <div className="font-semibold text-sm text-[#0F1F17] dark:text-white truncate">
                      {file.file_name}
                    </div>
                    <div className="text-[#5C7065] dark:text-[#8FA89A]">
                      Broker: <strong>{file.broker_name || '—'}</strong> · {formatBytes(file.file_size)}
                    </div>
                    <div className="text-[#5C7065] dark:text-[#8FA89A] font-mono text-[11px]">
                      {file.farmer_name ? `Farmer: ${file.farmer_name}` : 'Platform File'}
                      {file.farm_name ? ` · Farm: ${file.farm_name}` : ''}
                      {file.session_code ? ` · ${file.session_code}` : ''}
                    </div>
                    <div className="text-[11px] text-[#6A7F73]">
                      Uploaded by {file.uploaded_by_name || 'User'} ·{' '}
                      {new Date(file.created_at).toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>

                <div className="px-4 py-3 border-t border-[#EDF2EF] dark:border-[#1D3026] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewFile(file)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#143D2B] dark:text-[#BEF264] hover:underline cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Preview
                  </button>
                  <div className="flex items-center gap-2">
                    {file.signed_url && (
                      <a
                        href={downloadHref}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#EDF6EE] dark:bg-[#193325] text-[#143D2B] dark:text-[#BEF264] text-xs font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDelete(file)}
                      aria-label={`Delete ${file.file_name}`}
                      className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Preview Modal */}
      {previewFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70">
          <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#243B30] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 flex items-center justify-between border-b border-[#E2EAE5] dark:border-[#1E3328]">
              <div>
                <h3 className="font-display text-base font-bold">{previewFile.file_name}</h3>
                <p className="text-xs font-mono text-[#5C7065]">
                  Bucket: {previewFile.storage_bucket} · Path: {previewFile.storage_path}
                </p>
              </div>
              <button type="button" onClick={() => setPreviewFile(null)} className="p-1.5 text-[#5C7065]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 bg-[#0B1410] flex items-center justify-center min-h-[300px]">
              {previewFile.file_type.startsWith('image/') && previewFile.signed_url ? (
                <img
                  src={previewFile.signed_url}
                  alt={previewFile.file_name}
                  className="max-h-[65vh] w-auto object-contain rounded-lg"
                />
              ) : previewFile.signed_url ? (
                <iframe
                  src={previewFile.signed_url}
                  title={previewFile.file_name}
                  className="w-full h-[65vh] rounded-lg bg-white"
                />
              ) : (
                <p className="text-sm text-white">Signed preview URL unavailable.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
