import { useState, useEffect, useRef, useCallback, type ChangeEvent } from 'react';
import {
  Camera,
  CameraOff,
  Upload,
  ScanEye,
  CheckCircle2,
  XCircle,
  Plus,
  Minus,
  AlertTriangle,
  FileText,
  IndianRupee,
  FlaskConical,
  Film,
  Eye,
  EyeOff,
  Loader2,
  Cpu,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { formatDate, formatINR, formatNumber, getTodayInputDate } from '../lib/format.ts';
import { analyzeCoconutImageClientSide } from '../lib/visionCounter.ts';
import type {
  Capabilities,
  CoconutAnalysisResult,
  Farm,
  Farmer,
  HarvestingSession,
} from '../types/index.ts';

interface CounterViewProps {
  preselectedFarmerId: string | null;
  onClearPreselectedFarmer: () => void;
  capabilities: Capabilities;
  onOpenReceipt: (session: HarvestingSession) => void;
  onGoToPayments: () => void;
  onGoToAddFarmer: () => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
  onActiveSessionChange: (hasActive: boolean) => void;
}

const SAMPLE_IMAGES = [
  {
    id: 'sample-a',
    label: 'Sample Lot A — Mixed Green & Brown (Jute Mat)',
    url: '/src/assets/images/sample_harvest_pile_a_1796966213546.jpg',
  },
  {
    id: 'sample-b',
    label: 'Sample Lot B — Mature Husked Coconuts (Courtyard)',
    url: '/src/assets/images/sample_harvest_pile_b_1796966211564.jpg',
  },
];

async function imageUrlToBase64(url: string): Promise<{ base64: string; mimeType: string }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Could not load sample image.');
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      resolve({ base64: result, mimeType: blob.type || 'image/jpeg' });
    };
    reader.onerror = () => reject(new Error('Failed to encode sample image.'));
    reader.readAsDataURL(blob);
  });
}

export function CounterView({
  preselectedFarmerId,
  onClearPreselectedFarmer,
  capabilities,
  onOpenReceipt,
  onGoToPayments,
  onGoToAddFarmer,
  onToast,
  onActiveSessionChange,
}: CounterViewProps) {
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [farmerFarms, setFarmerFarms] = useState<Farm[]>([]);
  const [selectedFarmerId, setSelectedFarmerId] = useState<string>('');
  const [selectedFarmId, setSelectedFarmId] = useState<string>('');
  const [collectionDate, setCollectionDate] = useState(getTodayInputDate());
  const [activeSession, setActiveSession] = useState<HarvestingSession | null>(null);
  const [completedSummary, setCompletedSummary] = useState<HarvestingSession | null>(null);
  const [loadingInit, setLoadingInit] = useState(true);
  const [startingSession, setStartingSession] = useState(false);

  // Counting Modes: Mode B (Image) or Mode A (Live Camera / Architecture)
  const [activeMode, setActiveMode] = useState<'image' | 'camera'>('image');
  const [cameraEngine, setCameraEngine] = useState<'gemini_snapshot' | 'custom_yolo' | 'demo_mode'>(
    'gemini_snapshot',
  );

  // Local interactive count state synced with activeSession
  const [currentCount, setCurrentCount] = useState(0);
  const [aiTotalEstimated, setAiTotalEstimated] = useState(0);
  const [manuallyCorrected, setManuallyCorrected] = useState(false);
  const [lastSource, setLastSource] = useState<
    'gemini_vision' | 'camera_capture' | 'manual' | 'demo_counter' | 'iot_device' | 'custom_yolo'
  >('manual');

  // Image / Snapshot AI Analysis State
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState<string>('image/jpeg');
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<CoconutAnalysisResult | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [verifiedBatchCount, setVerifiedBatchCount] = useState<string>('');
  const [batchCorrectionNote, setBatchCorrectionNote] = useState('');
  const [showBoxes, setShowBoxes] = useState(true);

  // Camera / Video State
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const uploadedVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraRunning, setCameraRunning] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string | null>(null);

  // Confirmation & Cancel Modals
  const [completeModalOpen, setCompleteModalOpen] = useState(false);
  const [finalCountInput, setFinalCountInput] = useState('');
  const [finalCorrectionReason, setFinalCorrectionReason] = useState('');
  const [completing, setCompleting] = useState(false);

  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraRunning(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      if (uploadedVideoUrl) URL.revokeObjectURL(uploadedVideoUrl);
    };
  }, [stopCamera, uploadedVideoUrl]);

  const loadInitialData = useCallback(async () => {
    setLoadingInit(true);
    try {
      const [farmersRes, activeRes] = await Promise.all([
        apiRequest<{ farmers: Farmer[] }>('/api/farmers'),
        apiRequest<{ sessions: HarvestingSession[] }>('/api/sessions?sessionStatus=In%20Progress'),
      ]);
      setFarmers(farmersRes.farmers);

      if (activeRes.sessions.length > 0) {
        const ongoing = activeRes.sessions[0];
        setActiveSession(ongoing);
        setCurrentCount(ongoing.coconut_count);
        setAiTotalEstimated(ongoing.ai_estimated_count);
        setManuallyCorrected(ongoing.manually_corrected === 1);
        onActiveSessionChange(true);
      } else {
        setActiveSession(null);
        onActiveSessionChange(false);
        if (preselectedFarmerId) {
          setSelectedFarmerId(preselectedFarmerId);
          onClearPreselectedFarmer();
        } else if (farmersRes.farmers.length > 0 && selectedFarmerId === '') {
          setSelectedFarmerId(farmersRes.farmers[0].id);
        }
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load counter workspace.');
    } finally {
      setLoadingInit(false);
    }
  }, [preselectedFarmerId, onClearPreselectedFarmer, onActiveSessionChange, onToast, selectedFarmerId]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    if (!selectedFarmerId) {
      setFarmerFarms([]);
      setSelectedFarmId('');
      return;
    }
    apiRequest<{ farms: Farm[] }>(`/api/farms?farmerId=${encodeURIComponent(selectedFarmerId)}`)
      .then((res) => {
        setFarmerFarms(res.farms);
        setSelectedFarmId(res.farms[0]?.id || '');
      })
      .catch(() => {
        setFarmerFarms([]);
        setSelectedFarmId('');
      });
  }, [selectedFarmerId]);

  const selectedFarmer = farmers.find((f) => f.id === selectedFarmerId) || null;

  const handleStartCollection = async () => {
    if (!selectedFarmer) {
      onToast('error', 'Please select a farmer before starting collection.');
      return;
    }
    setStartingSession(true);
    setCompletedSummary(null);
    try {
      const res = await apiRequest<{ session: HarvestingSession }>('/api/sessions', {
        method: 'POST',
        body: JSON.stringify({
          farmer_id: selectedFarmer.id,
          farm_id: selectedFarmId || null,
          collection_date: collectionDate,
        }),
      });
      setActiveSession(res.session);
      setCurrentCount(0);
      setAiTotalEstimated(0);
      setManuallyCorrected(false);
      setAnalysisResult(null);
      setPreviewUrl(null);
      onActiveSessionChange(true);
      onToast('success', `Started session ${res.session.session_code} for ${selectedFarmer.farmer_name}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to start harvesting session.');
    } finally {
      setStartingSession(false);
    }
  };

  const persistSessionCount = async (
    nextCount: number,
    source: 'gemini_vision' | 'camera_capture' | 'manual' | 'demo_counter' | 'custom_yolo',
    aiEst?: number,
    corrected?: boolean,
    reason?: string,
    confidence?: string,
  ) => {
    if (!activeSession) return;
    const safeCount = Math.max(0, Math.round(nextCount));
    setCurrentCount(safeCount);
    setLastSource(source);
    if (aiEst !== undefined) setAiTotalEstimated(aiEst);
    if (corrected !== undefined) setManuallyCorrected(corrected);

    try {
      const res = await apiRequest<{ session: HarvestingSession }>(`/api/sessions/${activeSession.id}/count`, {
        method: 'PATCH',
        body: JSON.stringify({
          coconut_count: safeCount,
          ai_estimated_count: aiEst ?? aiTotalEstimated,
          manually_corrected: corrected ?? manuallyCorrected,
          detection_source: source,
          confidence: confidence ?? '',
          correction_reason: reason ?? '',
        }),
      });
      setActiveSession(res.session);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to sync count to database.');
    }
  };

  const handleManualDelta = (delta: number, isDemo = false) => {
    const next = Math.max(0, currentCount + delta);
    const source = isDemo ? 'demo_counter' : 'manual';
    const isManualEdit = !isDemo && aiTotalEstimated > 0 && next !== aiTotalEstimated;
    void persistSessionCount(
      next,
      source,
      aiTotalEstimated,
      manuallyCorrected || isManualEdit,
      isDemo ? `Demo counter step (${delta > 0 ? '+' : ''}${delta})` : `Manual adjustment (${delta > 0 ? '+' : ''}${delta})`,
    );
  };

  // Start Live Camera via Browser MediaDevices API
  const handleStartCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Browser camera access is not available in this context. Upload an image or video instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraRunning(true);
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? `Camera permission denied or unavailable (${err.message}). Use Image Upload or Sample Photos below.`
          : 'Unable to access camera.',
      );
    }
  };

  const syncHarvestImageToStorage = async (
    base64DataUrl: string,
    mimeType: string,
    fileName: string,
    category: 'coconut_detection' | 'harvest_verification',
  ) => {
    if (!activeSession) return;
    try {
      await apiRequest('/api/media/upload', {
        method: 'POST',
        body: JSON.stringify({
          file_name: fileName,
          file_type: mimeType || 'image/jpeg',
          category,
          base64_data: base64DataUrl,
          farmer_id: activeSession.farmer_id,
          farm_id: activeSession.farm_id || null,
          session_id: activeSession.id,
        }),
      });
    } catch {
      // Do not interrupt broker counting if background storage upload fails
    }
  };

  const runAiImageAnalysis = async (
    base64DataUrl: string,
    mimeType: string,
    sourceMode: 'gemini_vision' | 'camera_capture',
    fileName?: string,
  ) => {
    setAnalyzing(true);
    setAnalysisError(null);
    setAnalysisResult(null);

    // Synchronize the submitted harvest image to private Storage + PostgreSQL media metadata
    void syncHarvestImageToStorage(
      base64DataUrl,
      mimeType,
      fileName || `${activeSession?.session_code || 'harvest'}_${Date.now()}.jpg`,
      sourceMode === 'camera_capture' ? 'harvest_verification' : 'coconut_detection',
    );

    try {
      let result: CoconutAnalysisResult;
      try {
        const res = await apiRequest<{ analysis: CoconutAnalysisResult }>('/api/ai/count-coconuts', {
          method: 'POST',
          body: JSON.stringify({
            imageBase64: base64DataUrl,
            mimeType,
            sessionId: activeSession?.id || null,
          }),
        });
        result = res.analysis;
      } catch {
        // Fallback to local on-device browser computer vision if server Gemini call is unavailable
        result = await analyzeCoconutImageClientSide(base64DataUrl);
      }

      setAnalysisResult(result);
      setVerifiedBatchCount(String(result.estimatedCount));
      setBatchCorrectionNote('');
      setLastSource(sourceMode);
      onToast(
        'info',
        `AI estimated ${result.estimatedCount} coconut(s) (${result.confidence} confidence). Image archived & ready for verification.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI image analysis failed.';
      setAnalysisError(msg);
      onToast('error', msg);
    } finally {
      setAnalyzing(false);
    }
  };

  const captureFromVideoElement = async (el: HTMLVideoElement | null) => {
    if (!el || el.videoWidth === 0 || el.videoHeight === 0) {
      onToast('error', 'Video frame is not ready yet.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = el.videoWidth;
    canvas.height = el.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    setPreviewUrl(dataUrl);
    setPreviewMime('image/jpeg');
    await runAiImageAnalysis(dataUrl, 'image/jpeg', 'camera_capture', `camera_frame_${Date.now()}.jpg`);
  };

  const handleImageFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast('error', 'Please select a valid JPG, PNG, or WebP image file.');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = String(reader.result || '');
      setPreviewUrl(dataUrl);
      setPreviewMime(file.type || 'image/jpeg');
      setAnalysisResult(null);
      setAnalysisError(null);
      void syncHarvestImageToStorage(dataUrl, file.type || 'image/jpeg', file.name, 'coconut_detection');
    };
    reader.readAsDataURL(file);
  };

  const handleVideoFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      onToast('error', 'Please select a valid video file (MP4/WebM).');
      return;
    }
    if (uploadedVideoUrl) URL.revokeObjectURL(uploadedVideoUrl);
    const url = URL.createObjectURL(file);
    setUploadedVideoUrl(url);
    onToast('info', 'Video loaded. Pause on any clear frame and click "Capture & Analyze Frame".');
  };

  const handleLoadSampleImage = async (sampleUrl: string) => {
    setAnalysisError(null);
    setAnalysisResult(null);
    try {
      const { base64, mimeType } = await imageUrlToBase64(sampleUrl);
      setPreviewUrl(base64);
      setPreviewMime(mimeType);
      await runAiImageAnalysis(base64, mimeType, 'gemini_vision');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load sample harvest photo.');
    }
  };

  const handleApplyVerifiedBatch = async (mode: 'add' | 'replace') => {
    if (!activeSession || !analysisResult) return;
    const confirmedBatch = Number.parseInt(verifiedBatchCount, 10);
    if (!Number.isInteger(confirmedBatch) || confirmedBatch < 0) {
      onToast('error', 'Enter a valid non-negative coconut count.');
      return;
    }

    const wasAdjusted = confirmedBatch !== analysisResult.estimatedCount;
    const nextCount = mode === 'add' ? currentCount + confirmedBatch : confirmedBatch;
    const nextAiEstimate =
      mode === 'add' ? aiTotalEstimated + analysisResult.estimatedCount : analysisResult.estimatedCount;

    await persistSessionCount(
      nextCount,
      activeMode === 'camera' ? 'camera_capture' : 'gemini_vision',
      nextAiEstimate,
      manuallyCorrected || wasAdjusted,
      wasAdjusted
        ? batchCorrectionNote || `Adjusted AI estimate (${analysisResult.estimatedCount} -> ${confirmedBatch})`
        : `Confirmed AI count (${confirmedBatch})`,
      `${analysisResult.confidence} (${analysisResult.confidenceScore}%)`,
    );

    onToast(
      'success',
      mode === 'add'
        ? `Added ${confirmedBatch} coconuts to ${activeSession.farmer_name}'s session (Total: ${nextCount}).`
        : `Session count set to ${nextCount} coconuts.`,
    );
  };

  const openCompleteConfirmation = () => {
    setFinalCountInput(String(currentCount));
    setFinalCorrectionReason('');
    setCompleteModalOpen(true);
  };

  const handleConfirmComplete = async () => {
    if (!activeSession) return;
    const confirmed = Number.parseInt(finalCountInput, 10);
    if (!Number.isInteger(confirmed) || confirmed <= 0) {
      onToast('error', 'Confirmed coconut count must be at least 1 to complete the session.');
      return;
    }

    setCompleting(true);
    try {
      const wasAdjusted = confirmed !== currentCount || (aiTotalEstimated > 0 && confirmed !== aiTotalEstimated);
      const res = await apiRequest<{ session: HarvestingSession }>(
        `/api/sessions/${activeSession.id}/complete`,
        {
          method: 'POST',
          body: JSON.stringify({
            confirmed_count: confirmed,
            ai_estimated_count: aiTotalEstimated,
            manually_corrected: manuallyCorrected || wasAdjusted,
            detection_source: lastSource,
            correction_reason:
              finalCorrectionReason.trim() ||
              (wasAdjusted ? `Final count verified as ${confirmed}` : 'Confirmed at session completion'),
          }),
        },
      );

      stopCamera();
      setCompleteModalOpen(false);
      setCompletedSummary(res.session);
      // Reset count ONLY after confirmed saved in database!
      setActiveSession(null);
      setCurrentCount(0);
      setAiTotalEstimated(0);
      setManuallyCorrected(false);
      setPreviewUrl(null);
      setAnalysisResult(null);
      onActiveSessionChange(false);
      onToast(
        'success',
        `Session ${res.session.session_code} saved! Total payment: ${formatINR(res.session.total_amount)}.`,
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to complete harvesting session.');
    } finally {
      setCompleting(false);
    }
  };

  const handleCancelSession = async () => {
    if (!activeSession) return;
    setCancelling(true);
    try {
      await apiRequest(`/api/sessions/${activeSession.id}/cancel`, { method: 'POST' });
      stopCamera();
      setCancelModalOpen(false);
      setActiveSession(null);
      setCurrentCount(0);
      setAiTotalEstimated(0);
      setPreviewUrl(null);
      setAnalysisResult(null);
      onActiveSessionChange(false);
      onToast('info', 'Unfinished harvesting session cancelled.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to cancel session.');
    } finally {
      setCancelling(false);
    }
  };

  if (loadingInit) {
    return (
      <div className="p-10 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] text-center text-sm text-[#5C7065]">
        Loading harvesting counter...
      </div>
    );
  }

  // =========================================================================
  // COMPLETED SESSION SUMMARY SCREEN
  // =========================================================================
  if (completedSummary && !activeSession) {
    return (
      <div className="max-w-2xl mx-auto p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] space-y-6">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-7 h-7 text-[#2E7D32] dark:text-[#84CC16] shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-semibold text-[#2E7D32] dark:text-[#84CC16]">
              Harvest Session Permanently Saved
            </p>
            <h2 className="font-display text-2xl font-bold mt-0.5">
              Collection Completed for {completedSummary.farmer_name}
            </h2>
            <p className="text-xs font-mono text-[#5C7065] dark:text-[#8FA89A] mt-1">
              Session {completedSummary.session_code} · Receipt {completedSummary.receipt_number}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 p-5 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
          <div>
            <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Confirmed Quantity</div>
            <div className="font-mono text-2xl font-bold tabular-nums mt-1">
              {formatNumber(completedSummary.coconut_count)}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Session Rate</div>
            <div className="font-mono text-2xl font-bold tabular-nums mt-1">
              {formatINR(completedSummary.rate_per_coconut)}
            </div>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Total Payment</div>
            <div className="font-mono text-2xl font-bold tabular-nums text-[#143D2B] dark:text-[#BEF264] mt-1">
              {formatINR(completedSummary.total_amount)}
            </div>
          </div>
        </div>

        <div className="text-xs text-[#5C7065] dark:text-[#8FA89A] flex flex-wrap gap-x-4 gap-y-1">
          <span>Farmer ID: {completedSummary.farmer_code}</span>
          <span>·</span>
          <span>Date: {formatDate(completedSummary.collection_date)}</span>
          <span>·</span>
          <span>Payment Status: {completedSummary.payment_status}</span>
          <span>·</span>
          <span>
            Count Source: {completedSummary.manually_corrected ? 'Manually Verified/Corrected' : 'Direct/AI'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => onOpenReceipt(completedSummary)}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#143D2B] hover:bg-[#1B4D3E] text-white text-sm font-semibold cursor-pointer"
          >
            <FileText className="w-4 h-4 text-[#BEF264]" />
            View &amp; Download Receipt
          </button>
          <button
            type="button"
            onClick={onGoToPayments}
            className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-white dark:bg-[#15241D] border border-[#D4DFD8] dark:border-[#274034] hover:border-[#2E7D32] text-sm font-semibold cursor-pointer"
          >
            <IndianRupee className="w-4 h-4 text-[#2E7D32] dark:text-[#84CC16]" />
            Record Payment
          </button>
          <button
            type="button"
            onClick={() => setCompletedSummary(null)}
            className="ml-auto px-4 py-3 rounded-xl text-sm font-semibold text-[#143D2B] dark:text-[#BEF264] hover:underline cursor-pointer"
          >
            Start Next Farmer Session
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STEP 1 & 2: SELECT FARMER & START COLLECTION
  // =========================================================================
  if (!activeSession) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Clean Step Indicator */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-[#5C7065] dark:text-[#8FA89A]">
          <span className="font-semibold text-[#143D2B] dark:text-[#BEF264]">1. Select Farmer</span>
          <span>→</span>
          <span>2. Start Collection (Count = 0)</span>
          <span>→</span>
          <span>3. AI / Camera / Manual Count</span>
          <span>→</span>
          <span>4. Complete &amp; Save Receipt</span>
        </div>

        <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] space-y-6">
          <div>
            <h2 className="font-display text-xl font-bold">Start a Farmer-Wise Harvesting Session</h2>
            <p className="text-sm text-[#5C7065] dark:text-[#8FA89A] mt-1">
              Every session belongs to exactly one farmer. Counts never mix across farmers, and the
              agreed rate is locked to this session upon start.
            </p>
          </div>

          {farmers.length === 0 ? (
            <div className="p-8 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D] text-center space-y-3">
              <p className="text-sm font-semibold">No farmers registered yet</p>
              <p className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
                Register your first farmer to begin counting coconuts and calculating payments.
              </p>
              <button
                type="button"
                onClick={onGoToAddFarmer}
                className="px-4 py-2.5 rounded-xl bg-[#143D2B] text-white text-sm font-semibold cursor-pointer"
              >
                Register Farmer Now
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium mb-1.5">Select Farmer *</label>
                  <select
                    value={selectedFarmerId}
                    onChange={(e) => setSelectedFarmerId(e.target.value)}
                    className="w-full h-12 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  >
                    {farmers.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.farmer_code} — {f.farmer_name} ({f.village}) · {formatINR(f.rate_per_coconut)}/nut
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5">Collection Date</label>
                  <input
                    type="date"
                    value={collectionDate}
                    onChange={(e) => setCollectionDate(e.target.value)}
                    className="w-full h-12 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                  />
                </div>
                {farmerFarms.length > 0 && (
                  <div className="sm:col-span-3">
                    <label className="block text-sm font-medium mb-1.5">Select Farm / Grove (Optional)</label>
                    <select
                      value={selectedFarmId}
                      onChange={(e) => setSelectedFarmId(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                    >
                      <option value="">General Farmer Harvest (No specific farm)</option>
                      {farmerFarms.map((farm) => (
                        <option key={farm.id} value={farm.id}>
                          {farm.farm_code} — {farm.farm_name} ({farm.village})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {selectedFarmer && (
                <div className="p-5 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D] grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div>
                    <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Farmer ID</div>
                    <div className="font-mono text-sm font-bold mt-1">{selectedFarmer.farmer_code}</div>
                  </div>
                  <div>
                    <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Farmer Name</div>
                    <div className="text-sm font-bold mt-1 truncate">{selectedFarmer.farmer_name}</div>
                  </div>
                  <div>
                    <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Mobile</div>
                    <div className="font-mono text-sm font-semibold mt-1">{selectedFarmer.mobile}</div>
                  </div>
                  <div>
                    <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Agreed Rate</div>
                    <div className="font-mono text-base font-bold text-[#143D2B] dark:text-[#BEF264] mt-1">
                      {formatINR(selectedFarmer.rate_per_coconut)} / nut
                    </div>
                  </div>
                </div>
              )}

              <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
                  Counter starts strictly at <strong className="font-mono">0</strong> for the selected farmer.
                </span>
                <button
                  type="button"
                  disabled={startingSession || !selectedFarmer}
                  onClick={handleStartCollection}
                  className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-xl bg-[#143D2B] hover:bg-[#1B4D3E] disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ScanEye className="w-4 h-4 text-[#BEF264]" />
                  {startingSession ? 'Starting Session...' : 'START COLLECTION'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // STEP 3: ACTIVE COUNTING WORKSPACE (MODE A & MODE B + MANUAL CONTROLS)
  // =========================================================================
  const liveTotalInr = currentCount * activeSession.rate_per_coconut;

  return (
    <div className="space-y-6">
      {/* Locked Farmer & Live Tally Banner */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[#143D2B] text-white grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-5 space-y-1">
          <div className="text-xs font-mono text-[#BEF264]">
            {activeSession.session_code} · Locked to {activeSession.farmer_code}
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold truncate">
            {activeSession.farmer_name}
          </h2>
          <p className="text-xs text-[#CDE0D5]">
            {activeSession.mobile} · Rate locked at{' '}
            <span className="font-mono font-semibold text-white">
              {formatINR(activeSession.rate_per_coconut)}
            </span>
            /coconut · {formatDate(activeSession.collection_date)}
          </p>
        </div>

        <div className="lg:col-span-4 grid grid-cols-2 gap-4">
          <div className="p-3.5 rounded-xl bg-white/10">
            <div className="text-xs text-[#CDE0D5]">Confirmed Count</div>
            <div className="font-mono text-3xl font-extrabold tabular-nums text-[#BEF264] mt-0.5">
              {formatNumber(currentCount)}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-white/10">
            <div className="text-xs text-[#CDE0D5]">Auto Payment</div>
            <div className="font-mono text-2xl font-bold tabular-nums text-white mt-1.5">
              {formatINR(liveTotalInr)}
            </div>
          </div>
        </div>

        <div className="lg:col-span-3 flex flex-col sm:flex-row lg:flex-col gap-2.5">
          <button
            type="button"
            onClick={openCompleteConfirmation}
            className="w-full h-11 px-4 rounded-xl bg-[#84CC16] hover:bg-[#65A30D] text-[#0B261B] font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <CheckCircle2 className="w-4 h-4" />
            COMPLETE COLLECTION
          </button>
          <button
            type="button"
            onClick={() => setCancelModalOpen(true)}
            className="w-full h-9 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-[#E2EFE7] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <XCircle className="w-3.5 h-3.5" />
            Cancel Session
          </button>
        </div>
      </div>

      {/* Main Split Workspace: AI Vision Modes (Left 8 cols) + Manual/Audit Panel (Right 4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* AI Counting Workspace */}
        <div className="xl:col-span-8 p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] space-y-5">
          {/* Mode Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E2EAE5] dark:border-[#1E3328]">
            <div className="inline-flex p-1 rounded-xl bg-[#EEF3F0] dark:bg-[#172820]">
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  setActiveMode('image');
                }}
                className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activeMode === 'image'
                    ? 'bg-white dark:bg-[#20382D] text-[#143D2B] dark:text-white shadow-xs'
                    : 'text-[#5C7065] dark:text-[#9CB3A6]'
                }`}
              >
                Mode B: Image AI Counter
              </button>
              <button
                type="button"
                onClick={() => setActiveMode('camera')}
                className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activeMode === 'camera'
                    ? 'bg-white dark:bg-[#20382D] text-[#143D2B] dark:text-white shadow-xs'
                    : 'text-[#5C7065] dark:text-[#9CB3A6]'
                }`}
              >
                Mode A: Live Camera &amp; Edge CV
              </button>
            </div>

            <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
              {capabilities.geminiConfigured
                ? 'Gemini AI Vision + Browser CV Fallback Ready'
                : 'On-Device Browser Vision Ready'}
            </div>
          </div>

          {/* MODE B: IMAGE-BASED COCONUT COUNTING */}
          {activeMode === 'image' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <label className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-[#143D2B] hover:bg-[#1B4D3E] text-white text-sm font-semibold cursor-pointer whitespace-nowrap">
                  <Upload className="w-4 h-4 text-[#BEF264]" />
                  Upload Coconut Photo
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleImageFileUpload}
                    className="hidden"
                  />
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Or test with real harvest photo:</span>
                  {SAMPLE_IMAGES.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      disabled={analyzing}
                      onClick={() => void handleLoadSampleImage(sample.url)}
                      className="px-3 py-1.5 rounded-lg bg-[#EEF5EF] dark:bg-[#182C22] hover:bg-[#DFEFE2] text-xs font-semibold text-[#143D2B] dark:text-[#BEF264] cursor-pointer whitespace-nowrap"
                    >
                      {sample.id === 'sample-a' ? 'Sample Photo A' : 'Sample Photo B'}
                    </button>
                  ))}
                </div>
              </div>

              {previewUrl && !analysisResult && !analyzing && (
                <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                  <span className="text-xs font-medium">Photo ready for AI vision coconut detection.</span>
                  <button
                    type="button"
                    onClick={() => void runAiImageAnalysis(previewUrl, previewMime, 'gemini_vision')}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2E7D32] hover:bg-[#24634D] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <ScanEye className="w-4 h-4" />
                    Analyze Coconuts Now
                  </button>
                </div>
              )}
            </div>
          )}

          {/* MODE A: LIVE CAMERA & CONFIGURABLE MODEL INTEGRATION LAYER */}
          {activeMode === 'camera' && (
            <div className="space-y-4">
              {/* Honest Operating Engine Selector */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => setCameraEngine('gemini_snapshot')}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    cameraEngine === 'gemini_snapshot'
                      ? 'border-[#143D2B] bg-[#EEF5EF] dark:bg-[#182E23] dark:border-[#84CC16]'
                      : 'border-[#E2EAE5] dark:border-[#1E3328]'
                  }`}
                >
                  <div className="text-xs font-bold text-[#143D2B] dark:text-white">
                    IMAGE ANALYSIS MODE
                  </div>
                  <p className="text-[11px] text-[#5C7065] dark:text-[#8FA89A] mt-0.5">
                    Capture live camera/video frame for Gemini Vision detection &amp; bounding boxes.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setCameraEngine('custom_yolo')}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    cameraEngine === 'custom_yolo'
                      ? 'border-[#143D2B] bg-[#EEF5EF] dark:bg-[#182E23] dark:border-[#84CC16]'
                      : 'border-[#E2EAE5] dark:border-[#1E3328]'
                  }`}
                >
                  <div className="text-xs font-bold text-[#143D2B] dark:text-white">
                    YOLO / TRACKER LAYER
                  </div>
                  <p className="text-[11px] text-[#5C7065] dark:text-[#8FA89A] mt-0.5">
                    {capabilities.customYoloConfigured
                      ? 'Custom HTTPS YOLO endpoint connected.'
                      : 'Not configured — architecture ready for ByteTrack/YOLO.'}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setCameraEngine('demo_mode')}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    cameraEngine === 'demo_mode'
                      ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-500'
                      : 'border-[#E2EAE5] dark:border-[#1E3328]'
                  }`}
                >
                  <div className="text-xs font-bold text-amber-800 dark:text-amber-300">
                    DEMO MODE (SIMULATED)
                  </div>
                  <p className="text-[11px] text-[#5C7065] dark:text-[#8FA89A] mt-0.5">
                    Explicitly labeled test counter for demos without a physical camera/edge box.
                  </p>
                </button>
              </div>

              {cameraEngine === 'custom_yolo' && (
                <div className="p-4 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D] border border-[#DCE5DF] dark:border-[#243B30] space-y-2 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-[#143D2B] dark:text-[#BEF264]">
                    <Cpu className="w-4 h-4" />
                    Continuous Object Tracking Integration Layer
                  </div>
                  <p className="text-[#44594E] dark:text-[#B5C9BE] leading-relaxed">
                    A raw browser webcam stream cannot reliably track fast-falling coconuts across frames
                    without a dedicated edge detector + multi-object tracker (YOLOv8/v11 + ByteTrack/DeepSORT
                    line-crossing ID tracker). COCOPULSE never fakes live detections. To enable continuous
                    real-time tracking, deploy your trained coconut YOLO model and set{' '}
                    <code className="font-mono">YOLO_INFERENCE_ENDPOINT</code> or connect a Raspberry Pi
                    Smart Basket via the <code className="font-mono">/api/iot/count-event</code> API in Settings.
                  </p>
                </div>
              )}

              {cameraEngine === 'demo_mode' && (
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-300">
                    <FlaskConical className="w-4 h-4" />
                    DEMO MODE — SIMULATED COUNTING (NOT LIVE AI CAMERA DETECTION)
                  </div>
                  <p className="text-xs text-amber-900/80 dark:text-amber-200/80">
                    Use these simulated basket drop buttons to test farmer-wise separation, automatic INR
                    calculation, and receipt generation without physical hardware.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {[1, 5, 10, 25, 50, 100].map((step) => (
                      <button
                        key={step}
                        type="button"
                        onClick={() => handleManualDelta(step, true)}
                        className="h-10 px-4 rounded-xl bg-white dark:bg-[#1B2B22] border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/40 font-mono text-sm font-bold text-amber-900 dark:text-amber-200 cursor-pointer"
                      >
                        +{step} Demo
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Camera Controls + Video Upload */}
              <div className="flex flex-wrap items-center gap-2.5">
                {!cameraRunning ? (
                  <button
                    type="button"
                    onClick={() => void handleStartCamera()}
                    className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#143D2B] hover:bg-[#1B4D3E] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Camera className="w-4 h-4 text-[#BEF264]" />
                    Start Live Camera
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={analyzing}
                      onClick={() => void captureFromVideoElement(videoRef.current)}
                      className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#2E7D32] hover:bg-[#24634D] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <ScanEye className="w-4 h-4" />
                      Capture &amp; Count Frame (AI)
                    </button>
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="inline-flex items-center gap-2 h-10 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <CameraOff className="w-4 h-4" />
                      Stop Camera
                    </button>
                  </>
                )}

                <label className="inline-flex items-center gap-2 h-10 px-3.5 rounded-xl bg-white dark:bg-[#15241D] border border-[#D4DFD8] dark:border-[#274034] hover:border-[#2E7D32] text-xs font-semibold cursor-pointer whitespace-nowrap">
                  <Film className="w-4 h-4 text-[#2E7D32] dark:text-[#84CC16]" />
                  Upload Harvest Video
                  <input type="file" accept="video/*" onChange={handleVideoFileUpload} className="hidden" />
                </label>
              </div>

              {cameraError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300">
                  {cameraError}
                </div>
              )}

              {/* Live Camera Viewport */}
              <div className={cameraRunning ? 'relative rounded-xl overflow-hidden bg-black aspect-video' : 'hidden'}>
                <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
                <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-md bg-black/70 text-white text-[11px] font-mono">
                  IMAGE ANALYSIS MODE · Press Capture to detect coconuts
                </div>
              </div>

              {/* Uploaded Video Frame Analyzer */}
              {uploadedVideoUrl && (
                <div className="space-y-2.5 p-4 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D]">
                  <video
                    ref={uploadedVideoRef}
                    src={uploadedVideoUrl}
                    controls
                    className="w-full max-h-72 rounded-lg bg-black"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
                      Pause video on a clear coconut lot frame and capture for AI counting.
                    </span>
                    <button
                      type="button"
                      disabled={analyzing}
                      onClick={() => void captureFromVideoElement(uploadedVideoRef.current)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#143D2B] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <ScanEye className="w-3.5 h-3.5 text-[#BEF264]" />
                      Capture &amp; Analyze Frame
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ANALYZED IMAGE + INTERACTIVE BOUNDING BOX OVERLAY */}
          {analyzing && (
            <div className="p-10 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D] flex flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="w-7 h-7 text-[#2E7D32] dark:text-[#84CC16] animate-spin" />
              <div>
                <p className="text-sm font-semibold">Analyzing coconut photograph with Browser Vision...</p>
                <p className="text-xs text-[#5C7065] dark:text-[#8FA89A] mt-0.5">
                  Detecting individual coconuts and computing bounding box coordinates
                </p>
              </div>
            </div>
          )}

          {analysisError && (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-800 dark:text-red-300">
              {analysisError}
            </div>
          )}

          {previewUrl && !analyzing && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#374E42] dark:text-[#B9CFC3]">
                  {analysisResult
                    ? `Analyzed Frame · ${analysisResult.detections.length} bounding boxes detected`
                    : 'Uploaded Preview'}
                </span>
                {analysisResult && analysisResult.detections.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowBoxes((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#143D2B] dark:text-[#BEF264] cursor-pointer"
                  >
                    {showBoxes ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    {showBoxes ? 'Hide Boxes' : 'Show Boxes'}
                  </button>
                )}
              </div>

              <div className="relative rounded-xl overflow-hidden border border-[#DCE5DF] dark:border-[#243B30] bg-[#0B1410]">
                <img
                  src={previewUrl}
                  alt="Coconut harvest batch submitted for AI counting"
                  referrerPolicy="no-referrer"
                  className="w-full h-auto block max-h-[440px] object-contain mx-auto"
                />
                {analysisResult && showBoxes && analysisResult.detections.length > 0 && (
                  <svg
                    viewBox="0 0 1000 1000"
                    preserveAspectRatio="none"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    aria-label="Detected coconut bounding boxes"
                  >
                    {analysisResult.detections.map((det, idx) => {
                      const [ymin, xmin, ymax, xmax] = det.box_2d;
                      const w = Math.max(8, xmax - xmin);
                      const h = Math.max(8, ymax - ymin);
                      return (
                        <g key={`${det.id}-${idx}`}>
                          <rect
                            x={xmin}
                            y={ymin}
                            width={w}
                            height={h}
                            fill="rgba(132, 204, 22, 0.14)"
                            stroke="#84CC16"
                            strokeWidth="4"
                            rx="6"
                          />
                          <rect
                            x={xmin}
                            y={Math.max(0, ymin - 28)}
                            width="44"
                            height="26"
                            rx="4"
                            fill="#143D2B"
                          />
                          <text
                            x={xmin + 22}
                            y={Math.max(18, ymin - 10)}
                            fill="#BEF264"
                            fontSize="18"
                            fontWeight="700"
                            textAnchor="middle"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            #{idx + 1}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                )}
              </div>

              {/* AI Detection Verification & Apply Box */}
              {analysisResult && (
                <div className="p-5 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D] border border-[#DCE5DF] dark:border-[#243B30] space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">AI Estimated Count</div>
                      <div className="font-mono text-2xl font-bold tabular-nums text-[#143D2B] dark:text-[#BEF264]">
                        {formatNumber(analysisResult.estimatedCount)} coconuts
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Detection Confidence</div>
                      <div className="text-sm font-semibold capitalize mt-1">
                        {analysisResult.confidence} ({analysisResult.confidenceScore}%)
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">Model</div>
                      <div className="text-xs font-mono mt-1.5 text-[#374E42] dark:text-[#B9CFC3]">
                        {analysisResult.modelUsed}
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-[#374E42] dark:text-[#B9CFC3]">{analysisResult.summary}</p>
                  <p className="text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{analysisResult.disclaimer}</span>
                  </p>

                  {/* Broker Verification & Correction Controls */}
                  <div className="pt-3 border-t border-[#DCE5DF] dark:border-[#243B30] grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold mb-1">Verified Count</label>
                      <input
                        type="number"
                        min="0"
                        value={verifiedBatchCount}
                        onChange={(e) => setVerifiedBatchCount(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-[#C8D6CE] dark:border-[#2B4639] bg-white dark:bg-[#101C16] font-mono text-base font-bold focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-xs font-medium mb-1">
                        Correction Note (if adjusted)
                      </label>
                      <input
                        type="text"
                        value={batchCorrectionNote}
                        onChange={(e) => setBatchCorrectionNote(e.target.value)}
                        placeholder="e.g., 2 hidden under husk"
                        className="w-full h-10 px-3 rounded-xl border border-[#C8D6CE] dark:border-[#2B4639] bg-white dark:bg-[#101C16] text-xs focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                      />
                    </div>
                    <div className="sm:col-span-5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleApplyVerifiedBatch('add')}
                        className="flex-1 h-10 px-3 rounded-xl bg-[#143D2B] hover:bg-[#1B4D3E] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        + Add to Session
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleApplyVerifiedBatch('replace')}
                        className="h-10 px-3 rounded-xl bg-white dark:bg-[#101C16] border border-[#C8D6CE] dark:border-[#2B4639] hover:border-[#2E7D32] text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Set Total
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Large-Button Manual Counter & Live Formula Breakdown */}
        <div className="xl:col-span-4 space-y-6">
          <div className="p-6 rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#1E3328] space-y-5">
            <div>
              <h3 className="font-display text-base font-bold">Manual Count &amp; Correction</h3>
              <p className="text-xs text-[#5C7065] dark:text-[#8FA89A] mt-0.5">
                Tap to increment/adjust directly. Every change is saved to the active farmer session.
              </p>
            </div>

            {/* Big +/- Tap Buttons */}
            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => handleManualDelta(-1)}
                className="h-14 rounded-xl bg-[#F3F6F4] dark:bg-[#182921] hover:bg-[#E6EEE9] font-mono text-lg font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Minus className="w-4 h-4" />1
              </button>
              <button
                type="button"
                onClick={() => handleManualDelta(1)}
                className="h-14 rounded-xl bg-[#143D2B] hover:bg-[#1B4D3E] text-white font-mono text-lg font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-4 h-4 text-[#BEF264]" />1
              </button>
              <button
                type="button"
                onClick={() => handleManualDelta(10)}
                className="h-14 rounded-xl bg-[#2E7D32] hover:bg-[#24634D] text-white font-mono text-lg font-bold cursor-pointer"
              >
                +10
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[5, 25, 50].map((qty) => (
                <button
                  key={qty}
                  type="button"
                  onClick={() => handleManualDelta(qty)}
                  className="h-10 rounded-xl border border-[#D4DFD8] dark:border-[#274034] hover:border-[#2E7D32] font-mono text-sm font-semibold cursor-pointer"
                >
                  +{qty}
                </button>
              ))}
            </div>

            {/* Direct Exact Quantity Input */}
            <div className="pt-2 border-t border-[#EDF2EF] dark:border-[#1D3026]">
              <label className="block text-xs font-medium text-[#5C7065] dark:text-[#8FA89A] mb-1.5">
                Set Exact Confirmed Quantity
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min="0"
                  value={currentCount}
                  onChange={(e) => {
                    const n = Math.max(0, Number.parseInt(e.target.value || '0', 10) || 0);
                    setCurrentCount(n);
                  }}
                  onBlur={() =>
                    void persistSessionCount(
                      currentCount,
                      'manual',
                      aiTotalEstimated,
                      aiTotalEstimated > 0 && currentCount !== aiTotalEstimated,
                      'Direct manual quantity entry',
                    )
                  }
                  className="flex-1 h-11 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] font-mono text-lg font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                />
              </div>
            </div>

            {/* Automatic Payment Formula Box */}
            <div className="p-4 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D] space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[#5C7065] dark:text-[#8FA89A]">Confirmed Coconuts</span>
                <span className="font-mono font-semibold tabular-nums">{formatNumber(currentCount)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C7065] dark:text-[#8FA89A]">Locked Rate / Coconut</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatINR(activeSession.rate_per_coconut)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C7065] dark:text-[#8FA89A]">AI Estimated Subtotal</span>
                <span className="font-mono tabular-nums">{formatNumber(aiTotalEstimated)}</span>
              </div>
              <div className="pt-2 border-t border-[#DCE5DF] dark:border-[#243B30] flex justify-between items-baseline">
                <span className="font-semibold text-[#0F1F17] dark:text-white">Calculated Payment</span>
                <span className="font-mono text-lg font-bold tabular-nums text-[#143D2B] dark:text-[#BEF264]">
                  {formatINR(liveTotalInr)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Complete Collection Confirmation Modal */}
      {completeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#243B30] p-6 space-y-5 shadow-2xl">
            <div>
              <h3 className="font-display text-lg font-bold">Confirm &amp; Complete Harvest Session</h3>
              <p className="text-xs text-[#5C7065] dark:text-[#8FA89A] mt-1">
                Verify the final coconut quantity for <strong>{activeSession.farmer_name}</strong> (
                {activeSession.farmer_code}). Once saved, a permanent digital receipt is generated.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-sm font-semibold mb-1">Final Confirmed Coconut Count *</label>
                <input
                  type="number"
                  min="1"
                  value={finalCountInput}
                  onChange={(e) => setFinalCountInput(e.target.value)}
                  className="w-full h-12 px-4 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] font-mono text-xl font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  Verification / Correction Note (Optional)
                </label>
                <input
                  type="text"
                  value={finalCorrectionReason}
                  onChange={(e) => setFinalCorrectionReason(e.target.value)}
                  placeholder="e.g., Farmer verified final basket count"
                  className="w-full h-10 px-3.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] bg-white dark:bg-[#13221B] text-sm focus:outline-none focus:ring-2 focus:ring-[#2E7D32]"
                />
              </div>

              <div className="p-4 rounded-xl bg-[#F6F8F7] dark:bg-[#15241D] flex items-center justify-between">
                <div className="text-xs text-[#5C7065] dark:text-[#8FA89A]">
                  {formatNumber(Number(finalCountInput) || 0)} coconuts ×{' '}
                  {formatINR(activeSession.rate_per_coconut)}
                </div>
                <div className="font-mono text-xl font-extrabold tabular-nums text-[#143D2B] dark:text-[#BEF264]">
                  {formatINR((Number(finalCountInput) || 0) * activeSession.rate_per_coconut)}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setCompleteModalOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-[#D4DFD8] dark:border-[#274034] text-sm font-medium cursor-pointer"
              >
                Back to Counter
              </button>
              <button
                type="button"
                disabled={completing}
                onClick={handleConfirmComplete}
                className="px-5 py-2.5 rounded-xl bg-[#143D2B] hover:bg-[#1B4D3E] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {completing ? 'Saving Record...' : 'Save & Generate Receipt'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Session Confirmation Modal */}
      {cancelModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#101C16] border border-[#E2EAE5] dark:border-[#243B30] p-6 space-y-4 shadow-2xl">
            <h3 className="font-display text-base font-bold">Cancel Unfinished Session?</h3>
            <p className="text-sm text-[#5C7065] dark:text-[#8FA89A]">
              Cancel active session <span className="font-mono">{activeSession.session_code}</span> for{' '}
              <strong>{activeSession.farmer_name}</strong>? No payment will be recorded and previous
              completed sessions remain untouched.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setCancelModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-[#D4DFD8] dark:border-[#274034] text-sm font-medium cursor-pointer"
              >
                Keep Counting
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={handleCancelSession}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer"
              >
                {cancelling ? 'Cancelling...' : 'Confirm Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
