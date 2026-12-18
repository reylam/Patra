// Browser ONNX Runtime Web khusus Laporan Warga (`/models/public-gerobak.onnx`)
// - Terpisah total dari model high-angle CCTV (`/models/best.onnx`)
// - Di-load secara lazy hanya saat warga membuka menu Lapor PKL (/lapor)

import * as ort from 'onnxruntime-web/webgpu';
import mjsAsyncUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import wasmAsyncUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import type { RawDetection } from './roiAndTracker';
import {
  PUBLIC_YOLO_CONF_THRESH,
  PUBLIC_YOLO_INPUT_SIZE,
  PUBLIC_YOLO_IOU_NMS,
  parsePublicYoloOutput,
} from './publicYoloParse';
import {
  parseModelSidecarMeta,
  resolveModelFetchPlan,
  type ModelSidecarMeta,
} from './yoloModelCache';

const PUBLIC_MODEL_URL = '/models/public-gerobak.onnx';
const PUBLIC_MODEL_META_URL = '/models/public-gerobak.json';

function resolveAssetUrl(rawUrl: string): string {
  if (typeof window === 'undefined' || !window.location?.href) return rawUrl;
  try {
    return new URL(rawUrl, window.location.href).href;
  } catch {
    return rawUrl;
  }
}

ort.env.wasm.wasmPaths = {
  mjs: resolveAssetUrl(mjsAsyncUrl),
  wasm: resolveAssetUrl(wasmAsyncUrl),
};
ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = typeof Worker !== 'undefined';

export interface PublicYoloInferenceOutput {
  detections: RawDetection[];
  inferenceMs: number;
}

interface LoadedPublicSession {
  session: ort.InferenceSession;
  inputName: string;
  outputName: string;
}

let publicSession: LoadedPublicSession | null = null;
let publicSessionPromise: Promise<LoadedPublicSession> | null = null;

function isInvalidOnnxBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 64) return true;
  const head = String.fromCharCode(...bytes.slice(0, 16))
    .trim()
    .toLowerCase();
  return head.startsWith('<!doctype') || head.startsWith('<html') || head.startsWith('<');
}

async function fetchPublicModelSidecarMeta(): Promise<ModelSidecarMeta> {
  try {
    const res = await fetch(PUBLIC_MODEL_META_URL, { cache: 'no-cache' });
    if (!res.ok || (res.headers.get('content-type') ?? '').includes('text/html')) {
      return { dims: null, version: null };
    }
    return parseModelSidecarMeta(await res.json());
  } catch {
    return { dims: null, version: null };
  }
}

async function createPublicSession(): Promise<LoadedPublicSession> {
  const sidecarMeta = await fetchPublicModelSidecarMeta();
  const modelPlan = resolveModelFetchPlan(PUBLIC_MODEL_URL, sidecarMeta.version);
  const res = await fetch(modelPlan.url, { cache: modelPlan.cache });
  if (!res.ok) {
    throw new Error(
      `Model deteksi warga tidak ditemukan (${PUBLIC_MODEL_URL}, HTTP ${res.status}).`,
    );
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (isInvalidOnnxBytes(bytes)) {
    throw new Error(`File model ${PUBLIC_MODEL_URL} bukan binary ONNX yang valid.`);
  }

  const session = await ort.InferenceSession.create(bytes, {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  });

  const loaded: LoadedPublicSession = {
    session,
    inputName: session.inputNames[0] ?? 'images',
    outputName: session.outputNames[0] ?? 'output0',
  };
  publicSession = loaded;
  return loaded;
}

export function ensurePublicYoloSession(): Promise<LoadedPublicSession> {
  if (publicSession) return Promise.resolve(publicSession);
  if (!publicSessionPromise) {
    publicSessionPromise = createPublicSession().catch((err) => {
      publicSessionPromise = null;
      throw err;
    });
  }
  return publicSessionPromise;
}

export async function runPublicYoloOnImage(
  img: HTMLImageElement,
  confThresh = PUBLIC_YOLO_CONF_THRESH,
  iouNms = PUBLIC_YOLO_IOU_NMS,
): Promise<PublicYoloInferenceOutput> {
  const loaded = await ensurePublicYoloSession();
  const t0 = performance.now();

  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) {
    return { detections: [], inferenceMs: 0 };
  }

  const size = PUBLIC_YOLO_INPUT_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Canvas 2D tidak tersedia untuk analisis foto.');
  }

  const scale = Math.min(size / srcW, size / srcH);
  const newW = Math.round(srcW * scale);
  const newH = Math.round(srcH * scale);
  const padX = Math.floor((size - newW) / 2);
  const padY = Math.floor((size - newH) / 2);

  ctx.fillStyle = '#727272';
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(img, 0, 0, srcW, srcH, padX, padY, newW, newH);
  const { data: rgba } = ctx.getImageData(0, 0, size, size);

  const planeSize = size * size;
  const buffer = new Float32Array(3 * planeSize);
  for (let i = 0; i < planeSize; i++) {
    const p = i * 4;
    buffer[i] = rgba[p]! / 255;
    buffer[planeSize + i] = rgba[p + 1]! / 255;
    buffer[2 * planeSize + i] = rgba[p + 2]! / 255;
  }

  const inputTensor = new ort.Tensor('float32', buffer, [1, 3, size, size]);
  let outputs: ort.InferenceSession.OnnxValueMapType | null = null;

  try {
    outputs = await loaded.session.run({ [loaded.inputName]: inputTensor });
    const outTensor = outputs[loaded.outputName] ?? Object.values(outputs)[0];
    if (!outTensor) {
      return { detections: [], inferenceMs: Math.max(1, Math.round(performance.now() - t0)) };
    }

    const detections = parsePublicYoloOutput(
      outTensor.data as Float32Array,
      outTensor.dims,
      srcW,
      srcH,
      scale,
      padX,
      padY,
      confThresh,
      iouNms,
    );

    return {
      detections,
      inferenceMs: Math.max(1, Math.round(performance.now() - t0)),
    };
  } finally {
    inputTensor.dispose?.();
    if (outputs) {
      for (const tensor of Object.values(outputs)) {
        tensor.dispose?.();
      }
    }
  }
}
