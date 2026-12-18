import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import L from 'leaflet';
import {
  AlertCircle,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Ticket,
  X,
} from 'lucide-react';
import CityscapeBackdrop from '@/components/public/CityscapeBackdrop';
import PublicCameraCapture from '@/components/public/PublicCameraCapture';
import {
  formatAccuracy,
  formatCoordinate,
  resolveNearestPublicRegion,
  validateLiveDeviceLocation,
  type DeviceLocation,
} from '@/lib/deviceLocation';
import { computeObjectContainRect } from '@/lib/publicHelpers';
import {
  AUDIT_ACTION_LABELS,
  formatHeaderClock,
  formatWibDateTime,
  REPORT_STATUS_META,
} from '@/lib/formatters';
import { publicApi } from '@/services/publicApi';
import {
  ensurePublicYoloSession,
  runPublicYoloOnImage,
} from '@/services/yolo/publicYoloInference';
import type { RawDetection } from '@/services/yolo/roiAndTracker';
import type {
  AuditAction,
  PublicCaptureSessionDto,
  PublicReportSubmitResponseDto,
  PublicReportTrackDto,
} from '@/types';
import { cn } from '@/lib/utils';

type ReportTab = 'submit' | 'track';

interface CapturedDraft {
  blob: Blob;
  previewUrl: string;
  imageSize: { width: number; height: number };
  location: DeviceLocation;
  capturedAtIso: string;
  detections: RawDetection[];
  inferenceMs: number;
  aiNote: string | null;
}

function loadImageElementFromUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal membaca preview foto.'));
    img.src = url;
  });
}

function formatRemainingSec(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(safe / 60)).padStart(2, '0');
  const ss = String(safe % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

const cameraStampFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

// Cetak watermark timestamp + GPS setelah YOLO agar deteksi AI tetap melihat frame bersih
function stampCameraWatermark(
  img: HTMLImageElement,
  capturedAtIso: string,
  location: DeviceLocation,
  fallbackBlob: Blob,
): Promise<Blob> {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) return Promise.resolve(fallbackBlob);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(fallbackBlob);

  ctx.drawImage(img, 0, 0, w, h);

  const stampTime = `${cameraStampFormatter.format(new Date(capturedAtIso))} WIB`;
  const line1 = `PATRA LIVE • ${stampTime}`;
  const line2 = `GPS ${formatCoordinate(location.lat, location.lon)} (${formatAccuracy(location.accuracy)})`;

  const fontSize = Math.max(13, Math.round(Math.min(w, h) * 0.024));
  const subFontSize = Math.max(11, Math.round(fontSize * 0.85));
  const padX = Math.round(fontSize * 0.75);
  const padY = Math.round(fontSize * 0.55);
  const gap = Math.round(fontSize * 0.35);
  const margin = Math.round(Math.min(w, h) * 0.025);

  ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const w1 = ctx.measureText(line1).width;
  ctx.font = `600 ${subFontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const w2 = ctx.measureText(line2).width;

  const boxW = Math.min(w - margin * 2, Math.ceil(Math.max(w1, w2)) + padX * 2);
  const boxH = fontSize + subFontSize + gap + padY * 2;
  const x = margin;
  const y = h - margin - boxH;

  ctx.fillStyle = 'rgba(2, 6, 23, 0.74)';
  ctx.fillRect(x, y, boxW, boxH);
  ctx.fillStyle = '#38BDF8';
  ctx.fillRect(x, y, 4, boxH);

  ctx.textBaseline = 'top';
  ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(line1, x + padX, y + padY, boxW - padX * 2);

  ctx.font = `600 ${subFontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = '#CBD5E1';
  ctx.fillText(line2, x + padX, y + padY + fontSize + gap, boxW - padX * 2);

  return new Promise((resolve) => {
    canvas.toBlob((out) => resolve(out ?? fallbackBlob), 'image/jpeg', 0.88);
  });
}

// Bakar bbox YOLO biru ke JPEG upload saat submit agar laporan warga konsisten dengan CCTV di dashboard Satpol PP & Gemini Layer 2
async function burnYoloBoxesOntoBlob(
  sourceBlob: Blob,
  detections: RawDetection[],
): Promise<Blob> {
  if (detections.length === 0) return sourceBlob;

  const objectUrl = URL.createObjectURL(sourceBlob);
  try {
    const img = await loadImageElementFromUrl(objectUrl);
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) return sourceBlob;

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return sourceBlob;

    ctx.drawImage(img, 0, 0, w, h);

    const strokeW = Math.max(2.5, Math.min(w, h) * 0.004);
    const fontSize = Math.max(13, Math.round(Math.min(w, h) * 0.022));
    const padX = Math.round(fontSize * 0.55);
    const badgeH = Math.round(fontSize * 1.55);

    for (const det of detections) {
      const x = det.bboxNorm.x1 * w;
      const y = det.bboxNorm.y1 * h;
      const bw = (det.bboxNorm.x2 - det.bboxNorm.x1) * w;
      const bh = (det.bboxNorm.y2 - det.bboxNorm.y1) * h;

      ctx.save();
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = strokeW;
      ctx.strokeRect(x, y, bw, bh);

      const label = `Gerobak PKL ${Math.round(det.confidence * 100)}%`;
      ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      const badgeW = Math.min(w, Math.ceil(ctx.measureText(label).width) + padX * 2);
      const badgeX = Math.min(Math.max(0, x), Math.max(0, w - badgeW));
      const badgeY = y - badgeH >= 0 ? y - badgeH : Math.max(0, y);

      ctx.fillStyle = '#043FA5';
      ctx.fillRect(badgeX, badgeY, badgeW, badgeH);
      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, badgeX + padX, badgeY + badgeH / 2 + 0.5, badgeW - padX * 2);
      ctx.restore();
    }

    return await new Promise((resolve) => {
      canvas.toBlob((out) => resolve(out ?? sourceBlob), 'image/jpeg', 0.9);
    });
  } catch {
    return sourceBlob;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default function PublicReportPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab: ReportTab =
    searchParams.get('tab') === 'lacak' || searchParams.get('kode')
      ? 'track'
      : 'submit';

  const [activeTab, setActiveTab] = useState<ReportTab>(initialTab);

  // State tab Buat Laporan
  const [captureSession, setCaptureSession] = useState<PublicCaptureSessionDto | null>(
    null,
  );
  const [sessionRemainingSec, setSessionRemainingSec] = useState<number>(0);
  const [openingCamera, setOpeningCamera] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [analyzingPhoto, setAnalyzingPhoto] = useState(false);
  const [draft, setDraft] = useState<CapturedDraft | null>(null);

  const [reporterNotes, setReporterNotes] = useState('');
  const [reporterName, setReporterName] = useState('');
  const [reporterContact, setReporterContact] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [errorToastText, setErrorToastText] = useState<string | null>(null);
  const [errorToastOpen, setErrorToastOpen] = useState(false);
  const [submittedResult, setSubmittedResult] =
    useState<PublicReportSubmitResponseDto | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // State tab Lacak Tiket
  const [trackCodeInput, setTrackCodeInput] = useState(
    () => searchParams.get('kode') ?? '',
  );
  const [tracking, setTracking] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackResult, setTrackResult] = useState<PublicReportTrackDto | null>(null);
  const [clockText, setClockText] = useState(() => formatHeaderClock());

  // Refs untuk canvas bounding box & Leaflet mini-map
  const previewImgRef = useRef<HTMLImageElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const miniMapContainerRef = useRef<HTMLDivElement | null>(null);
  const miniMapRef = useRef<L.Map | null>(null);

  const citiesQuery = useQuery({
    queryKey: ['public', 'cities'],
    queryFn: () => publicApi.listCities(),
    staleTime: 10 * 60_000,
  });
  const cities = useMemo(() => citiesQuery.data ?? [], [citiesQuery.data]);

  useEffect(() => {
    const id = window.setInterval(() => setClockText(formatHeaderClock()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  // Preload model eye-level warga saat tab Lapor dibuka (lazy hanya di halaman ini)
  useEffect(() => {
    ensurePublicYoloSession().catch(() => {});
  }, []);

  // Sinkronkan toast error meluncur halus dari kanan ke kiri di pojok kanan bawah
  useEffect(() => {
    if (submitError) {
      setErrorToastText(submitError);
      setErrorToastOpen(false);
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setErrorToastOpen(true);
        });
      });
      const autoDismissId = window.setTimeout(() => {
        setSubmitError(null);
      }, 8000);
      return () => {
        window.cancelAnimationFrame(raf1);
        if (raf2) window.cancelAnimationFrame(raf2);
        window.clearTimeout(autoDismissId);
      };
    }

    setErrorToastOpen(false);
    const clearId = window.setTimeout(() => {
      setErrorToastText(null);
    }, 320);
    return () => window.clearTimeout(clearId);
  }, [submitError]);

  // Countdown captureToken TTL 90 detik
  useEffect(() => {
    if (!captureSession) {
      setSessionRemainingSec(0);
      return;
    }
    const updateTimer = () => {
      const rem = Math.max(
        0,
        Math.ceil((new Date(captureSession.expiresAt).getTime() - Date.now()) / 1000),
      );
      setSessionRemainingSec(rem);
    };
    updateTimer();
    const id = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(id);
  }, [captureSession]);

  // Bebaskan previewUrl saat diganti atau unmount
  useEffect(() => {
    if (!draft) return;
    return () => URL.revokeObjectURL(draft.previewUrl);
  }, [draft]);

  // Gambar bounding box dari public-gerobak.onnx di atas foto (gaya Civision)
  useEffect(() => {
    const img = previewImgRef.current;
    const canvas = overlayCanvasRef.current;
    if (!img || !canvas || !draft) return;

    const drawBoxes = () => {
      const rect = img.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const natW = img.naturalWidth || draft.imageSize.width;
      const natH = img.naturalHeight || draft.imageSize.height;
      // Petakan ke area gambar aktual di dalam object-contain agar box tidak jatuh ke area hitam di luar foto
      const content = computeObjectContainRect(natW, natH, rect.width, rect.height);

      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);

      for (const det of draft.detections) {
        const x = content.x + det.bboxNorm.x1 * content.width;
        const y = content.y + det.bboxNorm.y1 * content.height;
        const w = (det.bboxNorm.x2 - det.bboxNorm.x1) * content.width;
        const h = (det.bboxNorm.y2 - det.bboxNorm.y1) * content.height;

        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#043FA5';
        ctx.strokeRect(x, y, w, h);

        const label = `Gerobak PKL ${Math.round(det.confidence * 100)}%`;
        ctx.font = '700 12px "Plus Jakarta Sans", system-ui, sans-serif';
        const labelW = ctx.measureText(label).width + 12;
        const labelH = 20;
        const minLabelX = content.x;
        const maxLabelX = Math.max(content.x, content.x + content.width - labelW);
        const labelX = Math.min(Math.max(x, minLabelX), maxLabelX);
        const labelY = y - labelH >= content.y ? y - labelH : y;

        ctx.fillStyle = '#043FA5';
        ctx.fillRect(labelX, labelY, labelW, labelH);
        ctx.fillStyle = '#FFFFFF';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, labelX + 6, labelY + labelH / 2 + 0.5);
      }
    };

    drawBoxes();
    img.addEventListener('load', drawBoxes);
    const observer = new ResizeObserver(drawBoxes);
    observer.observe(img);
    return () => {
      img.removeEventListener('load', drawBoxes);
      observer.disconnect();
    };
  }, [draft]);

  // Mini-map Leaflet konfirmasi koordinat GPS terkunci
  useEffect(() => {
    const el = miniMapContainerRef.current;
    if (!el || !draft) return;

    if (miniMapRef.current) {
      miniMapRef.current.remove();
      miniMapRef.current = null;
    }

    const { lat, lon, accuracy } = draft.location;
    const map = L.map(el, {
      center: [lat, lon],
      zoom: 17,
      zoomControl: false,
      attributionControl: false,
      dragging: false,
      scrollWheelZoom: false,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);
    L.circle([lat, lon], {
      radius: Math.max(5, accuracy),
      color: '#043FA5',
      fillColor: '#043FA5',
      fillOpacity: 0.14,
      weight: 1.5,
    }).addTo(map);
    L.circleMarker([lat, lon], {
      radius: 7,
      color: '#FFFFFF',
      weight: 2.5,
      fillColor: '#043FA5',
      fillOpacity: 1,
    }).addTo(map);

    miniMapRef.current = map;
    return () => {
      map.remove();
      miniMapRef.current = null;
    };
  }, [draft]);

  const startLiveCaptureFlow = async () => {
    setSubmitError(null);
    setSubmittedResult(null);
    setOpeningCamera(true);
    try {
      const session = await publicApi.createReportSession();
      setCaptureSession(session);
      setCameraOpen(true);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Gagal memulai sesi kamera live. Coba beberapa saat lagi.',
      );
    } finally {
      setOpeningCamera(false);
    }
  };

  const handlePhotoCaptured = async (blob: Blob, location: DeviceLocation) => {
    setCameraOpen(false);
    setSubmitError(null);
    setAnalyzingPhoto(true);
    const previewUrl = URL.createObjectURL(blob);
    const capturedAtIso = new Date().toISOString();

    try {
      const img = await loadImageElementFromUrl(previewUrl);
      let detections: RawDetection[] = [];
      let inferenceMs = 0;
      let aiNote: string | null = null;

      try {
        const res = await runPublicYoloOnImage(img);
        detections = res.detections;
        inferenceMs = res.inferenceMs;
      } catch (yoloErr) {
        aiNote =
          yoloErr instanceof Error
            ? `Model browser belum siap (${yoloErr.message}). Foto tetap akan diverifikasi AI di server.`
            : 'Model browser belum siap. Foto tetap akan diverifikasi AI di server.';
      }

      const stampedBlob = await stampCameraWatermark(img, capturedAtIso, location, blob);
      const stampedPreviewUrl =
        stampedBlob === blob ? previewUrl : URL.createObjectURL(stampedBlob);
      if (stampedPreviewUrl !== previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }

      setDraft({
        blob: stampedBlob,
        previewUrl: stampedPreviewUrl,
        imageSize: { width: img.naturalWidth, height: img.naturalHeight },
        location,
        capturedAtIso,
        detections,
        inferenceMs,
        aiNote,
      });
    } catch (err) {
      URL.revokeObjectURL(previewUrl);
      setSubmitError(err instanceof Error ? err.message : 'Gagal memproses foto.');
    } finally {
      setAnalyzingPhoto(false);
    }
  };

  const handleSubmitReport = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft || !captureSession) return;
    setSubmitError(null);

    if (draft.detections.length === 0) {
      setSubmitError(
        'Tidak ada gerobak PKL terdeteksi pada foto. Arahkan kamera langsung ke gerobak PKL lalu jepret ulang.',
      );
      return;
    }

    if (sessionRemainingSec <= 0) {
      setSubmitError(
        'Sesi kamera (90 detik) telah habis agar foto tetap real-time. Silakan jepret ulang di lokasi.',
      );
      return;
    }

    const gpsCheck = validateLiveDeviceLocation(
      { ...draft.location, timestamp: Date.now() },
      Date.now(),
    );
    if (!gpsCheck.ok) {
      setSubmitError(gpsCheck.reason);
      return;
    }

    setSubmitting(true);
    try {
      const uploadBlob = await burnYoloBoxesOntoBlob(draft.blob, draft.detections);
      const maxConf = draft.detections.reduce(
        (max, d) => Math.max(max, d.confidence),
        0,
      );
      const res = await publicApi.submitPublicReport({
        photoBlob: uploadBlob,
        captureToken: captureSession.captureToken,
        lat: draft.location.lat,
        lng: draft.location.lon,
        gpsAccuracyMeters: draft.location.accuracy,
        capturedAt: draft.capturedAtIso,
        detectedCount: draft.detections.length,
        maxConfidence: maxConf,
        yoloBoxes: draft.detections.map((d) => ({
          x1: d.bboxNorm.x1,
          y1: d.bboxNorm.y1,
          x2: d.bboxNorm.x2,
          y2: d.bboxNorm.y2,
          confidence: d.confidence,
          label: 'Gerobak PKL',
        })),
        reporterNotes,
        reporterName,
        reporterContact,
      });

      setSubmittedResult(res);
      setDraft(null);
      setCaptureSession(null);
      setReporterNotes('');
      setReporterName('');
      setReporterContact('');
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Gagal mengirim laporan. Periksa koneksi Anda lalu coba lagi.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const runTrackLookup = async (codeToLookup: string) => {
    const clean = codeToLookup.trim().toUpperCase();
    if (!clean) {
      setTrackError('Masukkan kode tiket laporan terlebih dahulu.');
      return;
    }
    setTrackError(null);
    setTracking(true);
    try {
      const res = await publicApi.trackPublicReport(clean);
      setTrackResult(res);
      setTrackCodeInput('');
      setSearchParams({ tab: 'lacak', kode: clean });
    } catch (err) {
      setTrackResult(null);
      setTrackError(
        err instanceof Error ? err.message : 'Tiket laporan tidak ditemukan.',
      );
    } finally {
      setTracking(false);
    }
  };

  useEffect(() => {
    const codeParam = searchParams.get('kode');
    if (codeParam && !trackResult && !tracking) {
      void runTrackLookup(codeParam);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const draftGpsTrust = useMemo(() => {
    if (!draft) return null;
    return validateLiveDeviceLocation({
      ...draft.location,
      timestamp: Date.now(),
    });
  }, [draft]);

  const regionMatch = useMemo(() => {
    if (!draft || cities.length === 0) return null;
    return resolveNearestPublicRegion(draft.location.lat, draft.location.lon, cities);
  }, [draft, cities]);

  const isOutOfServiceArea = Boolean(
    draft && cities.length > 0 && regionMatch && !regionMatch.matched,
  );
  const hasNoGerobakDetection = Boolean(draft && draft.detections.length === 0);

  const handleCopyTicket = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Fallback diabaikan
    }
  };

  return (
    <div className="relative flex min-h-[calc(100dvh-4rem-48px)] flex-col justify-start overflow-x-clip bg-white px-4 pt-8 pb-[max(5rem,calc(env(safe-area-inset-bottom)+3.5rem))] sm:px-6 sm:py-10 lg:px-10">
      <CityscapeBackdrop />

      <div className="relative z-10 mx-auto w-full max-w-5xl">
        {/* Top Header Ringkas (Gaya Civision, Palet PATRA) */}
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-primary sm:text-[28px]">
              Lapor PKL
            </h1>
            <p className="mt-0.5 text-xs font-medium text-slate-400">
              {clockText} WIB • Kamera Live &amp; GPS Real-Time
            </p>
          </div>

          <div data-tour="public-report-tabs" className="relative inline-grid shrink-0 grid-cols-2 rounded-full border border-accent/70 bg-white/90 p-1 shadow-sm backdrop-blur-sm">
            <span
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-[#043FA5] shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
                activeTab === 'track' ? 'translate-x-full' : 'translate-x-0',
              )}
            />
            <button
              type="button"
              onClick={() => {
                setActiveTab('submit');
                setSearchParams({});
              }}
              className={cn(
                'relative z-10 inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition-colors duration-200',
                activeTab === 'submit'
                  ? 'text-white'
                  : 'text-slate-500 hover:text-primary',
              )}
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Buat Laporan</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('track');
                setSearchParams({ tab: 'lacak' });
              }}
              className={cn(
                'relative z-10 inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition-colors duration-200',
                activeTab === 'track'
                  ? 'text-white'
                  : 'text-slate-500 hover:text-primary',
              )}
            >
              <Ticket className="h-3.5 w-3.5" />
              <span>Lacak Tiket</span>
            </button>
          </div>
        </div>

        {/* ================================================================ */}
        {/* TAB 1: BUAT LAPORAN LIVE                                         */}
        {/* ================================================================ */}
        {activeTab === 'submit' && (
          <div key="tab-submit" className="animate-patra-page">
            {/* STEP 3: KONFIRMASI TIKET SUKSES */}
            {submittedResult ? (
              <div className="rounded-[28px] border border-accent/60 bg-white/95 p-6 shadow-[0_18px_48px_-18px_rgba(4,63,165,0.18)] backdrop-blur-sm sm:p-8">
                <div className="space-y-5">
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 text-center sm:p-6">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-white shadow">
                      <CheckCircle2 className="h-6 w-6" />
                    </div>
                    <p className="mt-3 text-xs font-bold uppercase tracking-wider text-emerald-700">
                      Kode Tiket Pelacakan Anda
                    </p>
                    <div className="mt-2 inline-flex items-center gap-2 rounded-2xl border border-emerald-300 bg-white px-4 py-2 shadow-sm">
                      <span className="font-mono text-lg font-extrabold text-primary sm:text-xl">
                        {submittedResult.reportCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyTicket(submittedResult.reportCode)}
                        className="rounded-lg bg-[#EEF4FC] p-1.5 text-primary transition hover:bg-primary hover:text-white"
                        aria-label="Salin kode tiket"
                      >
                        {copiedCode ? (
                          <Check className="h-4 w-4 text-emerald-600" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    <p className="mt-2 text-xs text-slate-600">
                      Laporan Anda telah masuk secara real-time ke antrean{' '}
                      <span className="font-bold text-primary">
                        {submittedResult.satpolAgencyName ||
                          `Satpol PP ${submittedResult.regionCity}`}
                      </span>
                      .
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-[#F8FAFD] p-4 text-xs sm:grid-cols-2">
                    <div>
                      <p className="text-[11px] font-semibold text-slate-500">
                        Lokasi Terverifikasi
                      </p>
                      <p className="mt-0.5 font-bold text-slate-900">
                        {submittedResult.address}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold text-slate-500">
                        Kepercayaan GPS &amp; AI
                      </p>
                      <p className="mt-0.5 font-bold text-primary">
                        {formatAccuracy(submittedResult.gpsAccuracyMeters)} (
                        {submittedResult.locationTrustLevel}) ·{' '}
                        {submittedResult.aiVerification.status === 'VERIFIED_VALID'
                          ? `Terverifikasi AI (${Math.round(
                              (submittedResult.aiVerification.confidence ?? 0) * 100,
                            )}%)`
                          : 'Diteruskan ke Petugas'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setSubmittedResult(null)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                    >
                      <Camera className="h-4 w-4" />
                      <span>Buat Laporan Baru</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTrackCodeInput(submittedResult.reportCode);
                        setActiveTab('track');
                        void runTrackLookup(submittedResult.reportCode);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#043FA5] px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-primary"
                    >
                      <Ticket className="h-4 w-4" />
                      <span>Lacak Progres Tiket Ini</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : analyzingPhoto ? (
              <div className="flex min-h-[420px] flex-col items-center justify-center gap-3 rounded-[28px] border-2 border-dashed border-[#043FA5]/60 bg-[#EEF4FC]/85 p-8 text-center backdrop-blur-[2px] sm:min-h-[470px]">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
                <p className="text-sm font-bold text-primary">
                  Menganalisis foto di browser...
                </p>
                <p className="text-xs text-slate-500">
                  Menjalankan model deteksi gerobak lapangan untuk pratinjau cepat.
                </p>
              </div>
            ) : draft ? (
              /* STEP 2: HASIL DETEKSI GAYA CIVISION + KONFIRMASI PETA + FORM */
              <div className="rounded-[28px] border border-accent/60 bg-white/95 p-5 shadow-[0_18px_48px_-18px_rgba(4,63,165,0.18)] backdrop-blur-sm sm:p-7">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                  <div>
                    <h2 className="text-sm font-extrabold text-primary sm:text-base">
                      Hasil Deteksi &amp; Konfirmasi Lokasi
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Periksa kotak deteksi dan pin GPS terkunci sebelum dikirim ke Satpol PP.
                    </p>
                  </div>
                  {captureSession && (
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-bold',
                        sessionRemainingSec > 20
                          ? 'border-blue-200 bg-[#EEF4FC] text-primary'
                          : 'border-amber-300 bg-amber-50 text-amber-800',
                      )}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      <span>Sesi {formatRemainingSec(sessionRemainingSec)}</span>
                    </span>
                  )}
                </div>

                <form onSubmit={handleSubmitReport} className="space-y-5">
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                    {/* Kiri: Foto + Bounding Box Overlay */}
                    <div className="space-y-3 lg:col-span-7">
                      <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
                        <img
                          ref={previewImgRef}
                          src={draft.previewUrl}
                          alt="Preview foto laporan warga"
                          className="max-h-[340px] w-full object-contain"
                        />
                        <canvas
                          ref={overlayCanvasRef}
                          className="pointer-events-none absolute inset-0 h-full w-full"
                        />
                      </div>

                      {/* Ringkasan Deteksi AI Browser (gaya Civision) */}
                      <div
                        className={cn(
                          'flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs',
                          draft.detections.length > 0
                            ? 'border-blue-200 bg-[#EEF4FC] text-primary'
                            : 'border-red-200 bg-red-50 text-red-700',
                        )}
                      >
                        <div className="flex items-center gap-2 font-bold">
                          <Sparkles className="h-4 w-4 shrink-0" />
                          <span>
                            {draft.detections.length > 0
                              ? `Terdeteksi ${draft.detections.length} kandidat gerobak/lapak PKL (${draft.inferenceMs} ms)`
                              : 'Tidak ada gerobak PKL terdeteksi pada foto. Arahkan kamera ke gerobak PKL lalu jepret ulang.'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void startLiveCaptureFlow()}
                          className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-primary shadow-sm ring-1 ring-slate-200 transition hover:bg-slate-50"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>Jepret Ulang</span>
                        </button>
                      </div>

                      {draft.aiNote && (
                        <p className="text-[11px] text-slate-500">{draft.aiNote}</p>
                      )}
                    </div>

                    {/* Kanan: Lokasi GPS Terkunci + Mini Map + Catatan */}
                    <div className="flex flex-col justify-between gap-4 lg:col-span-5">
                      <div className="space-y-3">
                        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-[#F8FAFD]">
                          <div ref={miniMapContainerRef} className="h-36 w-full" />
                          <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-3.5 py-2.5 text-xs">
                            <div className="min-w-0">
                              <p className="flex items-center gap-1 font-bold text-primary">
                                <MapPin className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">
                                  {formatCoordinate(
                                    draft.location.lat,
                                    draft.location.lon,
                                  )}
                                </span>
                              </p>
                              <p className="text-[11px] text-slate-500">
                                Diambil {formatWibDateTime(draft.capturedAtIso)}
                              </p>
                            </div>
                            <span
                              className={cn(
                                'shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-bold',
                                draftGpsTrust?.ok && draftGpsTrust.trustLevel === 'HIGH'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                  : 'border-amber-200 bg-amber-50 text-amber-800',
                              )}
                            >
                              {formatAccuracy(draft.location.accuracy)}
                            </span>
                          </div>
                        </div>

                        {/* Indikator Visual Region & Satpol PP Tujuan (Otomatis dari GPS) */}
                        {citiesQuery.isLoading ? (
                          <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-[#F8FAFD] px-3.5 py-2.5 text-xs text-slate-500">
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                            <span>Mencocokkan wilayah Satpol PP tujuan...</span>
                          </div>
                        ) : regionMatch?.matched ? (
                          <div className="rounded-2xl border border-[#BBD4F5] bg-[#EEF4FC] px-3.5 py-2.5 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex min-w-0 items-start gap-2">
                                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#043FA5] text-white">
                                  <Building2 className="h-3.5 w-3.5" />
                                </span>
                                <div className="min-w-0">
                                  <p className="text-[10.5px] font-semibold text-primary/75">
                                    Akan masuk ke wilayah tugas:
                                  </p>
                                  <p className="truncate font-extrabold text-primary">
                                    {regionMatch.satpolAgencyName}
                                  </p>
                                  <p className="mt-0.5 text-[10.5px] text-slate-600">
                                    {regionMatch.city.city}, {regionMatch.city.province}{' '}
                                    ·{' '}
                                    {(regionMatch.distanceMeters / 1000).toFixed(1)} km
                                    dari pusat kota
                                  </p>
                                </div>
                              </div>
                              <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[9.5px] font-bold text-emerald-700">
                                Auto GPS
                              </span>
                            </div>
                          </div>
                        ) : isOutOfServiceArea ? (
                          <div className="rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                            <div className="flex items-start gap-2">
                              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                              <div>
                                <p className="font-bold">
                                  Di Luar Wilayah Layanan PATRA
                                </p>
                                <p className="mt-0.5 text-[11px] leading-snug text-red-700">
                                  Koordinat GPS berada &gt; 50 km dari wilayah layanan
                                  terdaftar
                                  {regionMatch &&
                                  !regionMatch.matched &&
                                  regionMatch.nearestCity &&
                                  regionMatch.distanceMeters !== null
                                    ? ` (terdekat: ${regionMatch.nearestCity.city}, ${(
                                        regionMatch.distanceMeters / 1000
                                      ).toFixed(1)} km)`
                                    : ''}
                                  .
                                </p>
                              </div>
                            </div>
                          </div>
                        ) : null}

                        <div>
                          <label
                            htmlFor="reporter-notes"
                            className="block text-xs font-bold text-slate-700"
                          >
                            Patokan / Keterangan Lokasi{' '}
                            <span className="font-normal text-slate-400">
                              (opsional)
                            </span>
                          </label>
                          <textarea
                            id="reporter-notes"
                            rows={2}
                            maxLength={400}
                            value={reporterNotes}
                            onChange={(e) => setReporterNotes(e.target.value)}
                            placeholder="Misal: Depan gerbang sekolah / trotoar barat simpang..."
                            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-primary focus:outline-none"
                          />
                        </div>

                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor="reporter-name"
                              className="block text-xs font-bold text-slate-700"
                            >
                              Nama{' '}
                              <span className="font-normal text-slate-400">
                                (opsional)
                              </span>
                            </label>
                            <input
                              id="reporter-name"
                              type="text"
                              maxLength={80}
                              value={reporterName}
                              onChange={(e) => setReporterName(e.target.value)}
                              placeholder="Anonim"
                              className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-primary focus:outline-none"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="reporter-contact"
                              className="block text-xs font-bold text-slate-700"
                            >
                              No. HP{' '}
                              <span className="font-normal text-slate-400">
                                (opsional)
                              </span>
                            </label>
                            <input
                              id="reporter-contact"
                              type="tel"
                              maxLength={30}
                              value={reporterContact}
                              onChange={(e) => setReporterContact(e.target.value)}
                              placeholder="08xxxxxxxxxx"
                              className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-primary focus:outline-none"
                            />
                          </div>
                        </div>
                        <p className="text-[10.5px] leading-snug text-slate-500">
                          Foto dan kontak Anda hanya dilihat oleh petugas Satpol PP
                          internal dan tidak pernah dipublikasikan.
                        </p>
                      </div>

                      <button
                        type="submit"
                        disabled={
                          submitting ||
                          sessionRemainingSec <= 0 ||
                          isOutOfServiceArea ||
                          hasNoGerobakDetection
                        }
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#043FA5] px-5 py-3 text-xs font-bold text-white shadow-md transition hover:bg-primary disabled:cursor-not-allowed disabled:bg-slate-300"
                      >
                        {submitting ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>Memverifikasi &amp; Mengirim...</span>
                          </>
                        ) : sessionRemainingSec <= 0 ? (
                          <span>Sesi Kedaluwarsa, Jepret Ulang</span>
                        ) : hasNoGerobakDetection ? (
                          <span>Tidak Ada Gerobak Terdeteksi</span>
                        ) : isOutOfServiceArea ? (
                          <span>Lokasi di Luar Wilayah PATRA</span>
                        ) : (
                          <>
                            <Send className="h-4 w-4" />
                            <span>Kirim Laporan ke Satpol PP</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            ) : (
              /* STEP 1: DASHED BOX GAYA CIVISION + WARNA & BACKDROP PATRA */
              <div className="flex min-h-[420px] flex-col items-center justify-center rounded-[28px] border-2 border-dashed border-[#043FA5]/60 bg-[#EEF4FC]/85 px-6 py-12 text-center backdrop-blur-[2px] transition-colors hover:border-[#043FA5] sm:min-h-[470px]">
                {/* Exact Civision Folder SVG dengan gradasi Cobalt PATRA */}
                <svg
                  viewBox="0 0 124 96"
                  width="124"
                  height="96"
                  fill="none"
                  aria-hidden="true"
                  className="mb-4"
                >
                  <defs>
                    <linearGradient id="patra-folder-back" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#60A5FA" />
                      <stop offset="1" stopColor="#043FA5" />
                    </linearGradient>
                    <linearGradient id="patra-folder-front" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="#ffffff" stopOpacity="0.96" />
                      <stop offset="1" stopColor="#CFE2FA" stopOpacity="0.92" />
                    </linearGradient>
                    <filter
                      id="patra-folder-shadow"
                      x="-20%"
                      y="-20%"
                      width="140%"
                      height="160%"
                    >
                      <feDropShadow
                        dx="0"
                        dy="6"
                        stdDeviation="6"
                        floodColor="#043FA5"
                        floodOpacity="0.24"
                      />
                    </filter>
                  </defs>
                  <path
                    d="M26 6h26l9 9h47a8 8 0 018 8v52a8 8 0 01-8 8H26a8 8 0 01-8-8V14a8 8 0 018-8Z"
                    fill="url(#patra-folder-back)"
                  />
                  <rect
                    x="6"
                    y="34"
                    width="100"
                    height="56"
                    rx="11"
                    fill="url(#patra-folder-front)"
                    stroke="#ffffff"
                    strokeOpacity="0.9"
                    strokeWidth="1.5"
                    filter="url(#patra-folder-shadow)"
                  />
                </svg>

                <h2 className="text-xl font-extrabold tracking-tight text-primary sm:text-2xl">
                  Ambil Foto Langsung di Sini!
                </h2>
                <p className="mt-1.5 text-xs font-medium text-slate-500">
                  *Kamera live + kunci GPS real-time (JPG maks. 4MB, tanpa foto galeri)
                </p>

                <button
                  type="button"
                  disabled={openingCamera}
                  onClick={() => void startLiveCaptureFlow()}
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#043FA5] px-6 py-3 text-xs font-bold text-white shadow-[0_12px_26px_-6px_rgba(4,63,165,0.45)] transition hover:bg-primary active:scale-[0.99] disabled:opacity-60 sm:text-sm"
                >
                  {openingCamera ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Menyiapkan Kamera...</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4 stroke-[2.75]" />
                      <span>Ambil Foto Live</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 2: LACAK STATUS TIKET                                        */}
        {/* ================================================================ */}
        {activeTab === 'track' && (
          <div
            key="tab-track"
            className="animate-patra-page rounded-[28px] border border-accent/60 bg-white/95 p-5 shadow-[0_18px_48px_-18px_rgba(4,63,165,0.18)] backdrop-blur-sm sm:p-7"
          >
            <div className="mb-4 border-b border-slate-100 pb-3.5">
              <h2 className="text-sm font-extrabold text-primary sm:text-base">
                Lacak Progres Laporan Warga
              </h2>
              <p className="text-[11px] text-slate-500">
                Masukkan kode tiket (contoh: PUB-202612-XXXXX) untuk melihat status
                penanganan Satpol PP dan Dinas UMKM.
              </p>
            </div>

            <div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runTrackLookup(trackCodeInput);
                }}
                className="flex flex-col gap-2.5 sm:flex-row"
              >
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={trackCodeInput}
                    onChange={(e) => setTrackCodeInput(e.target.value)}
                    placeholder="Masukkan kode tiket laporan..."
                    className="h-11 w-full rounded-xl border border-slate-200 bg-[#F8FAFD] pl-10 pr-4 font-mono text-xs font-bold uppercase text-primary placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:text-slate-400 focus:border-primary focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={tracking}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#043FA5] px-6 text-xs font-bold text-white shadow-sm transition hover:bg-primary disabled:opacity-60"
                >
                  {tracking ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Search className="h-4 w-4" />
                  )}
                  <span>Cek Status</span>
                </button>
              </form>

              {trackError && (
                <div className="mt-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{trackError}</span>
                </div>
              )}

              {trackResult && (
                <div className="mt-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-[#F8FAFD] p-4">
                    <div>
                      <p className="font-mono text-base font-extrabold text-primary">
                        {trackResult.reportCode}
                      </p>
                      <p className="mt-0.5 text-xs font-semibold text-slate-700">
                        {trackResult.address || trackResult.regionCity}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Dilaporkan {formatWibDateTime(trackResult.createdAt)} ·{' '}
                        {trackResult.detectedCount} PKL
                      </p>
                    </div>
                    {trackResult.status === 'VALIDATED' &&
                    trackResult.relocationSiteName ? (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800">
                        <span className="font-bold">Lokasi Relokasi Ditetapkan:</span>{' '}
                        {trackResult.relocationSiteName}
                      </div>
                    ) : (
                      <span
                        className={cn(
                          'rounded-full border px-3 py-1 text-xs font-bold',
                          REPORT_STATUS_META[trackResult.status].badgeClass,
                        )}
                      >
                        {REPORT_STATUS_META[trackResult.status].label}
                      </span>
                    )}
                  </div>

                  {trackResult.relocationSiteName &&
                    trackResult.status !== 'VALIDATED' && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
                        <span className="font-bold">Lokasi Relokasi Ditetapkan:</span>{' '}
                        {trackResult.relocationSiteName}
                      </div>
                    )}

                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                      Riwayat Penanganan (Audit Trail SDG 16)
                    </h3>
                    <div className="mt-3 max-h-64 overflow-y-auto rounded-xl border border-slate-100 bg-[#F8FAFD]/50 py-3 pl-4 pr-3">
                      <ol className="space-y-3 border-l-2 border-primary/40 pl-4">
                        {trackResult.timeline.map((step, idx) => (
                          <li key={`${step.createdAt}-${idx}`} className="relative text-xs">
                            <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-primary" />
                            <p className="font-bold text-primary">
                              {AUDIT_ACTION_LABELS[step.action as AuditAction] ??
                                step.action}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {formatWibDateTime(step.createdAt)}
                            </p>
                            {step.note && (
                              <p className="mt-0.5 text-[11px] text-slate-700">
                                {step.note}
                              </p>
                            )}
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="pointer-events-none fixed bottom-5 right-5 z-50 w-[min(calc(100vw-2rem),420px)]">
        {errorToastText && (
          <div
            role="alert"
            aria-live="assertive"
            className={cn(
              'pointer-events-auto relative overflow-hidden rounded-2xl border border-red-200/90 bg-white/95 p-4 shadow-[0_18px_42px_-12px_rgba(220,38,38,0.28)] backdrop-blur-md transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
              errorToastOpen
                ? 'translate-x-0 opacity-100'
                : 'translate-x-[calc(100%+2rem)] opacity-0',
            )}
          >
            <span
              aria-hidden="true"
              className="absolute inset-y-0 left-0 w-1 bg-red-500"
            />
            <div className="flex items-start gap-3 pl-1.5">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 ring-1 ring-red-200/70">
                <AlertCircle className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-extrabold text-slate-900">
                  Laporan Tidak Dapat Dikirim
                </p>
                <p className="mt-1 text-xs leading-relaxed text-red-700">
                  {errorToastText}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubmitError(null)}
                aria-label="Tutup notifikasi error"
                className="shrink-0 rounded-lg p-1 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {cameraOpen && (
        <PublicCameraCapture
          onCapture={(blob, loc) => void handlePhotoCaptured(blob, loc)}
          onClose={() => setCameraOpen(false)}
        />
      )}
    </div>
  );
}
