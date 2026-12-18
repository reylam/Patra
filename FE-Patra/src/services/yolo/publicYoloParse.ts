import type { RawDetection } from './roiAndTracker';
import { parseYoloOutput } from './yoloPostprocess';

export const PUBLIC_YOLO_INPUT_SIZE = 640;
export const PUBLIC_YOLO_CONF_THRESH = 0.55;
export const PUBLIC_YOLO_IOU_NMS = 0.4;

/**
 * Parser khusus model eye-level warga (`public-gerobak.onnx` dari Civision).
 * Tidak memakai batas area kecil CCTV (`maxAreaNorm = 0.15`) karena foto jarak dekat
 * dari kamera HP dapat menampilkan gerobak besar, namun tetap menolak box raksasa
 * (>72% area atau >90% sisi frame) yang sering memicu False Positive pada selfie/dinding.
 */
export function parsePublicYoloOutput(
  data: Float32Array,
  dims: readonly number[],
  srcW: number,
  srcH: number,
  scale: number,
  padX: number,
  padY: number,
  confThresh = PUBLIC_YOLO_CONF_THRESH,
  iouNms = PUBLIC_YOLO_IOU_NMS,
): RawDetection[] {
  return parseYoloOutput(
    data,
    dims,
    srcW,
    srcH,
    scale,
    padX,
    padY,
    confThresh,
    iouNms,
    { minDimNorm: 0.02, maxAreaNorm: 0.6, maxDimNorm: 0.85 },
  );
}
