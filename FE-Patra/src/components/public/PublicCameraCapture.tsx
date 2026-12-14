import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Check,
  Loader2,
  MapPin,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SwitchCamera,
  X,
} from 'lucide-react';
import {
  formatAccuracy,
  formatCoordinate,
  toDeviceLocation,
  validateLiveDeviceLocation,
  type DeviceLocation,
} from '@/lib/deviceLocation';
import { computeObjectCoverCrop } from '@/lib/publicHelpers';
import { cn } from '@/lib/utils';

const JPEG_QUALITY = 0.88;
const MAX_CAPTURE_EDGE_PX = 1280;

type Facing = 'environment' | 'user';

type GeoState =
  | { status: 'searching' }
  | { status: 'ready'; position: DeviceLocation }
  | { status: 'denied' }
  | { status: 'unavailable' };

interface PublicCameraCaptureProps {
  onCapture: (blob: Blob, location: DeviceLocation) => void;
  onClose: () => void;
}

const liveClockFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

function cameraErrorMessage(err: unknown): string {
  const name = (err as { name?: string })?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Akses kamera ditolak. Izinkan akses kamera di pengaturan browser lalu coba lagi.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'Kamera tidak ditemukan pada perangkat ini.';
  }
  if (name === 'NotReadableError') {
    return 'Kamera sedang digunakan oleh aplikasi lain.';
  }
  return 'Kamera tidak dapat dibuka.';
}

export default function PublicCameraCapture({
  onCapture,
  onClose,
}: PublicCameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const [facing, setFacing] = useState<Facing>('environment');
  const [canSwitch, setCanSwitch] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const [geo, setGeo] = useState<GeoState>({ status: 'searching' });
  const [geoAttempt, setGeoAttempt] = useState(0);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const [shot, setShot] = useState<{
    blob: Blob;
    url: string;
    location: DeviceLocation;
    capturedAt: number;
  } | null>(null);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setError(null);

    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setError('Kamera live hanya dapat diakses melalui HTTPS atau localhost.');
      return;
    }

    navigator.mediaDevices
      .getUserMedia({
        video: {
          facingMode: { ideal: facing },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      })
      .then(async (stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        stopStream();
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        if (!cancelled) {
          setCanSwitch(devices.filter((d) => d.kind === 'videoinput').length > 1);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(cameraErrorMessage(err));
      });

    return () => {
      cancelled = true;
    };
  }, [facing, attempt, stopStream]);

  useEffect(() => stopStream, [stopStream]);

  useEffect(() => {
    if (!window.isSecureContext || !navigator.geolocation) {
      setGeo({ status: 'unavailable' });
      return;
    }

    setGeo({ status: 'searching' });
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        setGeo({ status: 'ready', position: toDeviceLocation(position) });
        setNowTick(Date.now());
      },
      (err) =>
        setGeo((previous) => {
          if (err.code === err.PERMISSION_DENIED) return { status: 'denied' };
          return previous.status === 'ready' ? previous : { status: 'unavailable' };
        }),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [geoAttempt]);

  useEffect(() => {
    if (!shot) return;
    return () => URL.revokeObjectURL(shot.url);
  }, [shot]);

  useEffect(() => {
    dialogRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const gpsValidation =
    geo.status === 'ready'
      ? validateLiveDeviceLocation(geo.position, nowTick)
      : { ok: false as const, reason: '' };

  const canTakePhoto = Boolean(ready && !error && geo.status === 'ready' && gpsValidation.ok);

  const handleTakePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || geo.status !== 'ready') return;

    const freshCheck = validateLiveDeviceLocation(geo.position, Date.now());
    if (!freshCheck.ok) return;

    const srcW = video.videoWidth;
    const srcH = video.videoHeight;
    // Potong persis mengikuti area object-cover yang tampak di viewfinder agar deteksi hanya pada layar yang dibidik
    const viewRect = video.getBoundingClientRect();
    const crop = computeObjectCoverCrop(srcW, srcH, viewRect.width, viewRect.height);
    const scale = Math.min(1, MAX_CAPTURE_EDGE_PX / Math.max(crop.sw, crop.sh));
    const dstW = Math.max(1, Math.round(crop.sw * scale));
    const dstH = Math.max(1, Math.round(crop.sh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = dstW;
    canvas.height = dstH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, dstW, dstH);
    const lockedLoc = { ...geo.position };
    const capturedAt = Date.now();
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        setShot({ blob, url, location: lockedLoc, capturedAt });
      },
      'image/jpeg',
      JPEG_QUALITY,
    );
  };

  const handleConfirmShot = () => {
    if (!shot) return;
    stopStream();
    onCapture(shot.blob, shot.location);
  };

  return createPortal(
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Kamera Laporan Warga PATRA"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/85 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1.25rem,calc(env(safe-area-inset-bottom)+1rem))] backdrop-blur-sm sm:p-5"
    >
      <div className="flex max-h-[calc(100dvh-2.25rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-700/70 bg-slate-950 text-white shadow-2xl">
        {/* Header Bar */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 bg-[#002870] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15">
              <Camera className="h-4 w-4 text-white" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-white">
                Kamera Live &amp; Kunci GPS
              </h2>
              <p className="text-[11px] text-blue-100/80">
                Anti-lokasi tiruan • Foto langsung dari lokasi kejadian
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            aria-label="Tutup kamera"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Viewport / Preview */}
        <div className="relative flex min-h-0 shrink aspect-[4/3] w-full items-center justify-center overflow-hidden bg-black sm:aspect-video">
          <video
            ref={videoRef}
            playsInline
            muted
            onLoadedData={() => setReady(true)}
            className={cn(
              'h-full w-full object-cover',
              (shot || error) && 'hidden',
            )}
          />

          {shot && (
            <img
              src={shot.url}
              alt="Hasil jepretan kamera live"
              className="h-full w-full object-contain bg-black"
            />
          )}

          {!shot && !error && !ready && (
            <div className="flex flex-col items-center gap-2 text-xs text-slate-300">
              <Loader2 className="h-6 w-6 animate-spin text-blue-400" />
              <span>Menyiapkan kamera...</span>
            </div>
          )}

          {error && (
            <div className="mx-6 max-w-md rounded-2xl border border-red-500/40 bg-red-950/80 p-5 text-center">
              <ShieldAlert className="mx-auto h-7 w-7 text-red-400" />
              <p className="mt-2 text-xs font-medium leading-relaxed text-red-100">
                {error}
              </p>
              <button
                type="button"
                onClick={() => setAttempt((n) => n + 1)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-xs font-bold text-slate-900 transition hover:bg-slate-100"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Coba Lagi</span>
              </button>
            </div>
          )}

          {/* Live Camera Timestamp Overlay */}
          {!error && (
            <div className="pointer-events-none absolute left-3 top-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/75 px-3 py-1 font-mono text-[11px] font-semibold text-white shadow backdrop-blur-sm">
                <span className="h-2 w-2 rounded-full bg-red-500" />
                <span>
                  {liveClockFormatter.format(
                    new Date(shot ? shot.capturedAt : nowTick),
                  )}{' '}
                  WIB
                </span>
              </span>
            </div>
          )}

          {/* Status GPS Pill Overlay */}
          {!error && (
            <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap items-center justify-between gap-2">
              {shot ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600/90 px-3 py-1 text-[11px] font-semibold text-white shadow">
                  <MapPin className="h-3.5 w-3.5" />
                  <span>
                    GPS Terkunci: {formatCoordinate(shot.location.lat, shot.location.lon)} (
                    {formatAccuracy(shot.location.accuracy)})
                  </span>
                </span>
              ) : geo.status === 'ready' && gpsValidation.ok ? (
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold text-white shadow backdrop-blur-sm',
                    gpsValidation.trustLevel === 'HIGH'
                      ? 'bg-emerald-600/90'
                      : 'bg-amber-600/90',
                  )}
                >
                  <MapPin className="h-3.5 w-3.5" />
                  <span>
                    {formatCoordinate(geo.position.lat, geo.position.lon)} ·{' '}
                    {formatAccuracy(geo.position.accuracy)} (
                    {gpsValidation.trustLevel === 'HIGH'
                      ? 'Sangat Akurat'
                      : 'Akurasi Sedang'}
                    )
                  </span>
                </span>
              ) : (
                <span className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-red-600/90 px-3 py-1 text-[11px] font-semibold text-white shadow backdrop-blur-sm">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {geo.status === 'searching'
                      ? 'Mengunci sinyal GPS perangkat...'
                      : geo.status === 'denied'
                        ? 'Izin lokasi ditolak. Aktifkan GPS untuk memotret.'
                        : geo.status === 'unavailable'
                          ? 'GPS tidak tersedia. Coba pindah ke area terbuka.'
                          : !gpsValidation.ok
                            ? gpsValidation.reason
                            : ''}
                  </span>
                  {(geo.status === 'denied' || geo.status === 'unavailable') && (
                    <button
                      type="button"
                      onClick={() => setGeoAttempt((n) => n + 1)}
                      className="ml-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold hover:bg-white/30"
                    >
                      Coba Ulang
                    </button>
                  )}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-slate-900 px-4 pt-3.5 pb-[max(1rem,calc(env(safe-area-inset-bottom)+0.75rem))] sm:px-5 sm:py-3.5">
          {shot ? (
            <>
              <button
                type="button"
                onClick={() => setShot(null)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 transition hover:bg-slate-700"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Foto Ulang</span>
              </button>
              <button
                type="button"
                onClick={handleConfirmShot}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#043FA5] px-5 py-2.5 text-xs font-bold text-white shadow-md transition hover:bg-primary"
              >
                <Check className="h-4 w-4" />
                <span>Gunakan Foto Ini</span>
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                {canSwitch && (
                  <button
                    type="button"
                    onClick={() =>
                      setFacing((prev) => (prev === 'environment' ? 'user' : 'environment'))
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
                  >
                    <SwitchCamera className="h-4 w-4" />
                    <span>Balik Kamera</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={!canTakePhoto}
                onClick={handleTakePhoto}
                className="inline-flex items-center gap-2 rounded-xl bg-[#043FA5] px-5 py-2.5 text-xs font-bold text-white shadow-md transition hover:bg-primary disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
              >
                <Camera className="h-4 w-4" />
                <span>
                  {canTakePhoto ? 'Ambil Foto Live' : 'Menunggu Kamera & Kunci GPS...'}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
