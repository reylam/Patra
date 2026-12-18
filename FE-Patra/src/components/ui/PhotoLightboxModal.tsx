import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Eye, EyeOff, X } from 'lucide-react';
import type { AiDetectedBoxDto } from '@/types';
import { extractLatestGeminiBoxes } from '@/lib/reportHelpers';
import { cn } from '@/lib/utils';

export { extractLatestGeminiBoxes };

export interface PhotoLightboxModalProps {
  url: string;
  title: string;
  onClose: () => void;
  detectedBoxes?: AiDetectedBoxDto[];
}

export function GeminiBoxOverlay({
  boxes,
  compact = false,
}: {
  boxes: AiDetectedBoxDto[];
  compact?: boolean;
}) {
  if (boxes.length === 0) return null;
  return (
    <>
      {boxes.map((box, idx) => {
        const labelInside = box.y1 < 0.06;
        const isYolo = box.source === 'yolo';
        const pctSuffix =
          typeof box.confidence === 'number'
            ? ` ${Math.round(box.confidence * 100)}%`
            : '';
        const labelText = isYolo
          ? compact
            ? `PKL${pctSuffix}`
            : `${box.label || 'Gerobak PKL'}${pctSuffix}`
          : compact
            ? box.missedByYolo
              ? 'Gemini +PKL'
              : 'Gemini ✓'
            : box.missedByYolo
              ? `Gemini +PKL • ${box.label}`
              : `Gemini ✓ • ${box.label}`;
        return (
          <div
            key={`gemini-box-${idx}`}
            className={cn(
              'pointer-events-none absolute rounded-sm border-2',
              isYolo
                ? 'border-[#38BDF8] bg-[#043FA5]/15'
                : box.missedByYolo
                  ? 'border-dashed border-amber-400 bg-amber-400/15'
                  : 'border-emerald-400 bg-emerald-400/15',
            )}
            style={{
              left: `${box.x1 * 100}%`,
              top: `${box.y1 * 100}%`,
              width: `${(box.x2 - box.x1) * 100}%`,
              height: `${(box.y2 - box.y1) * 100}%`,
            }}
          >
            <span
              className={cn(
                'absolute left-0 whitespace-nowrap rounded font-mono font-bold text-white shadow',
                compact ? 'px-1 py-0.5 text-[8px]' : 'px-1.5 py-0.5 text-[10px]',
                labelInside ? 'top-1' : compact ? '-top-4' : '-top-5',
                isYolo
                  ? 'bg-[#043FA5]'
                  : box.missedByYolo
                    ? 'bg-amber-500'
                    : 'bg-emerald-600',
              )}
            >
              {labelText}
            </span>
          </div>
        );
      })}
    </>
  );
}

function isSafePhotoHref(url: string): boolean {
  const trimmed = url.trim();
  return (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('blob:') ||
    (trimmed.startsWith('/') && !trimmed.startsWith('//'))
  );
}

/**
 * Modal pratinjau foto ukuran penuh (`object-contain`) dengan tombol Escape, tautan buka asli,
 * dan overlay bounding box Gemini Layer 2 bila tersedia.
 */
export default function PhotoLightboxModal({
  url,
  title,
  onClose,
  detectedBoxes = [],
}: PhotoLightboxModalProps) {
  const [showGeminiBoxes, setShowGeminiBoxes] = useState(true);

  useEffect(() => {
    setShowGeminiBoxes(true);
  }, [url]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const canOpenOriginal = isSafePhotoHref(url);
  const hasGeminiBoxes = detectedBoxes.length > 0;
  const isYoloOnlyOverlay =
    hasGeminiBoxes && detectedBoxes.every((b) => b.source === 'yolo');

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/75 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl overflow-hidden rounded-3xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
          <p className="min-w-0 truncate font-mono text-xs font-bold text-primary">{title}</p>
          <div className="flex shrink-0 items-center gap-2">
            {hasGeminiBoxes && (
              <button
                type="button"
                onClick={() => setShowGeminiBoxes((prev) => !prev)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition',
                  showGeminiBoxes
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50',
                )}
                title="Tampilkan atau sembunyikan kotak deteksi Gemini Layer 2"
              >
                {showGeminiBoxes ? (
                  <Eye className="h-3.5 w-3.5" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" />
                )}
                <span>
                  {isYoloOnlyOverlay ? 'YOLO' : 'Gemini'} ({detectedBoxes.length})
                </span>
              </button>
            )}
            {canOpenOriginal && (
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-primary transition hover:border-primary/40 hover:bg-[#EEF4FD]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Buka Asli</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Tutup lightbox foto"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div className="flex items-center justify-center bg-video-frame p-2">
          <div className="relative inline-block max-w-full">
            <img
              src={url}
              alt={title}
              className="block max-h-[82vh] max-w-full object-contain"
            />
            {showGeminiBoxes && <GeminiBoxOverlay boxes={detectedBoxes} />}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
