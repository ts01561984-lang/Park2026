import { extractPlateCandidates, type OcrPlateCandidate } from "./plate";

export type OcrAssetConfig = { workerPath: string; corePath: string; langPath: string };
export type OcrStatusUpdate = { phase: "idle" | "loading" | "recognizing" | "done" | "error"; message: string };
export type CropPreview = { dataUrl: string; label: string };
export type OcrResult = {
  candidates: OcrPlateCandidate[];
  crops: CropPreview[];
  rawTextCombined: string;
  assetSource: "local" | "online-fallback";
};
const CONFIG_KEY = "park2026.ocr-assets.v1";
let workerPromise: Promise<any> | null = null;
let workerConfigKey = "";
let workerPageSegMode: 7 | 11 | null = null;
let cameraWeakFrameCount = 0;

export function loadOcrAssetConfig(): OcrAssetConfig {
  const defaults = { workerPath: "", corePath: "", langPath: "" };
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(CONFIG_KEY) ?? "{}") }; } catch { return defaults; }
}
export function saveOcrAssetConfig(config: OcrAssetConfig): void {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
}
export function imageFileToCanvas(file: File): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const maxWidth = 1800;
      const scale = Math.min(1, maxWidth / image.naturalWidth);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);
      const context = canvas.getContext("2d");
      if (!context) { URL.revokeObjectURL(url); reject(new Error("無法處理圖片")); return; }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas);
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("照片讀取失敗")); };
    image.src = url;
  });
}
async function getWorker(config: OcrAssetConfig, onStatus?: (status: OcrStatusUpdate) => void) {
  const key = JSON.stringify(config);
  if (workerPromise && workerConfigKey === key) return workerPromise;
  if (workerPromise) await terminateOcrWorker();
  workerConfigKey = key;
  const pendingWorker = (async () => {
    onStatus?.({ phase: "loading", message: "正在載入 OCR 引擎與英文辨識模型…" });
    const tesseract = await import("tesseract.js");
    const options: Record<string, unknown> = {
      logger: (event: { status?: string; progress?: number }) => {
        if (event.status === "recognizing text") {
          onStatus?.({ phase: "recognizing", message: `正在辨識車牌… ${Math.round((event.progress ?? 0) * 100)}%` });
        }
      }
    };
    if (config.workerPath.trim()) options.workerPath = config.workerPath.trim();
    if (config.corePath.trim()) options.corePath = config.corePath.trim();
    if (config.langPath.trim()) options.langPath = config.langPath.trim();
    const worker = await tesseract.createWorker("eng", 1, options as any);
    // Configure the persistent worker once, not on every camera frame.
    await worker.setParameters({
      tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
      tessedit_pageseg_mode: 7 as any,
      preserve_interword_spaces: "1"
    });
    workerPageSegMode = 7;
    return worker;
  })();
  workerPromise = pendingWorker;
  // A failed download or worker startup must not poison every later scan.
  // Clear only this failed promise so a retry can create a fresh worker.
  pendingWorker.catch(() => {
    if (workerPromise === pendingWorker) {
      workerPromise = null;
      workerConfigKey = "";
    }
  });
  return pendingWorker;
}

export async function runPlateOcrOnCanvas(
  canvas: HTMLCanvasElement, config: OcrAssetConfig,
  options: { mode: "camera" | "photo"; onStatus?: (status: OcrStatusUpdate) => void }
): Promise<OcrResult> {
  const startedAt = performance.now();
  if (options.mode === "photo") cameraWeakFrameCount = 0;
  const worker = await getWorker(config, options.onStatus);
  options.onStatus?.({ phase: "recognizing", message: "正在校正車牌畫面並排除周圍干擾…" });

  // Scan the entire camera frame. The visual guide was removed, so OCR must
  // not retain the old center-only crop that could miss plates near the edges.
  // Sparse-text mode is more tolerant of plates at different positions.
  const makeCrop = (sx: number, sy: number, sw: number, sh: number, threshold = false) => {
    // Avoid upscaling every live frame: it adds CPU cost but no real image detail.
    const scale = options.mode === "camera"
      ? Math.min(1.15, 1280 / Math.max(sw, sh))
      : Math.min(1.8, 1800 / Math.max(sw, sh));
    const processed = document.createElement("canvas");
    processed.width = Math.max(1, Math.round(sw * scale));
    processed.height = Math.max(1, Math.round(sh * scale));
    const ctx = processed.getContext("2d", { willReadFrequently: threshold });
    if (!ctx) throw new Error("無法建立影像畫布");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.filter = "grayscale(1) contrast(1.9) brightness(1.08)";
    ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, processed.width, processed.height);
    ctx.filter = "none";
    if (threshold) {
      const frame = ctx.getImageData(0, 0, processed.width, processed.height);
      const histogram = new Uint32Array(256);
      for (let i = 0; i < frame.data.length; i += 4) {
        const gray = Math.round((frame.data[i] * 0.299) + (frame.data[i + 1] * 0.587) + (frame.data[i + 2] * 0.114));
        histogram[gray]++;
      }
      const total = processed.width * processed.height;
      let sum = 0;
      for (let i = 0; i < 256; i++) sum += i * histogram[i];
      let sumBackground = 0, weightBackground = 0, bestVariance = -1, cutoff = 145;
      for (let i = 0; i < 256; i++) {
        weightBackground += histogram[i];
        if (!weightBackground) continue;
        const weightForeground = total - weightBackground;
        if (!weightForeground) break;
        sumBackground += i * histogram[i];
        const meanBackground = sumBackground / weightBackground;
        const meanForeground = (sum - sumBackground) / weightForeground;
        const variance = weightBackground * weightForeground * (meanBackground - meanForeground) ** 2;
        if (variance > bestVariance) { bestVariance = variance; cutoff = i; }
      }
      for (let i = 0; i < frame.data.length; i += 4) {
        const gray = (frame.data[i] * 0.299) + (frame.data[i + 1] * 0.587) + (frame.data[i + 2] * 0.114);
        const value = gray > cutoff ? 255 : 0;
        frame.data[i] = value; frame.data[i + 1] = value; frame.data[i + 2] = value;
      }
      ctx.putImageData(frame, 0, 0);
    }
    return processed;
  };

  const fullFrameCrop = makeCrop(0, 0, canvas.width, canvas.height);

  const recognize = async (image: HTMLCanvasElement, pageSegMode: 7 | 11) => {
    // Tesseract keeps parameters on the worker. Only switch when the mode changes.
    if (workerPageSegMode !== pageSegMode) {
      await worker.setParameters({ tessedit_pageseg_mode: pageSegMode as any });
      workerPageSegMode = pageSegMode;
    }
    const result = await worker.recognize(image);
    const text = String(result.data.text ?? "");
    const confidence = Math.max(0, Math.min(100, Math.round(Number(result.data.confidence ?? 0))));
    return { text, confidence, candidates: extractPlateCandidates(text).map(candidate => ({ ...candidate, confidence })) };
  };

  options.onStatus?.({ phase: "recognizing", message: "正在掃描整個畫面尋找車牌…" });
  let chosenCrop = fullFrameCrop;
  let recognized = await recognize(fullFrameCrop, options.mode === "camera" ? 11 : 7);

  // Run the expensive recovery passes only after repeated weak camera frames.
  const cameraNeedsDeepScan = options.mode === "camera"
    && (recognized.candidates.length === 0 || recognized.confidence < 65);
  if (options.mode === "camera" && !cameraNeedsDeepScan) cameraWeakFrameCount = 0;
  if (cameraNeedsDeepScan) cameraWeakFrameCount += 1;
  const shouldDeepScanCamera = options.mode === "camera" && cameraWeakFrameCount >= 2;
  if (shouldDeepScanCamera) cameraWeakFrameCount = 0;

  // Adaptive thresholding helps reflective plates and uneven lighting, but
  // is intentionally skipped on the first two weak frames for better speed.
  if (shouldDeepScanCamera) {
    options.onStatus?.({ phase: "recognizing", message: "正在強化明暗對比，重新辨識車牌…" });
    const enhancedCrop = makeCrop(0, 0, canvas.width, canvas.height, true);
    const enhanced = await recognize(enhancedCrop, 11);
    if (enhanced.candidates.length > 0
      && (recognized.candidates.length === 0 || enhanced.confidence > recognized.confidence)) {
      recognized = enhanced;
      chosenCrop = enhancedCrop;
    }
    if (recognized.candidates.length === 0 || recognized.confidence < 50) {
      const alternate = await recognize(enhancedCrop, 7);
      if (alternate.candidates.length > 0
        && (recognized.candidates.length === 0 || alternate.confidence > recognized.confidence)) {
        recognized = alternate;
        chosenCrop = enhancedCrop;
      }
    }
  }

  // Do not stop after a weak guess: enlarge four overlapping areas when
  // the complete frame has no plate or only a low-confidence candidate.
  if (shouldDeepScanCamera && (recognized.candidates.length === 0 || recognized.confidence < 65)) {
    const overlapX = Math.round(canvas.width * 0.08);
    const overlapY = Math.round(canvas.height * 0.08);
    const halfW = Math.ceil(canvas.width / 2) + overlapX;
    const halfH = Math.ceil(canvas.height / 2) + overlapY;
    const regions = [
      [0, 0, halfW, halfH],
      [canvas.width - halfW, 0, halfW, halfH],
      [0, canvas.height - halfH, halfW, halfH],
      [canvas.width - halfW, canvas.height - halfH, halfW, halfH]
    ] as const;
    let best = recognized;
    let bestCrop = fullFrameCrop;
    for (let index = 0; index < regions.length; index++) {
      const [sx, sy, sw, sh] = regions[index];
      const region = makeCrop(sx, sy, sw, sh);
      options.onStatus?.({ phase: "recognizing", message: `正在放大掃描第 ${index + 1}／4 區域…` });
      let result = await recognize(region, 11);
      if (result.candidates.length === 0 || result.confidence < 55) {
        const enhancedRegion = makeCrop(sx, sy, sw, sh, true);
        const enhancedResult = await recognize(enhancedRegion, 11);
        if (enhancedResult.candidates.length > 0
          && (result.candidates.length === 0 || enhancedResult.confidence > result.confidence)) {
          result = enhancedResult;
        }
      }
      if (result.candidates.length > 0
        && (best.candidates.length === 0 || result.confidence > best.confidence)) {
        best = result;
        bestCrop = region;
      }
    }
    recognized = best;
    chosenCrop = bestCrop;
  }

  // Photo uploads also get an adaptive threshold pass when the first OCR pass is weak.
  // This brings photo handling closer to the camera pipeline without auto-saving guesses.
  if ((recognized.candidates.length === 0 || recognized.confidence < 65) && options.mode === "photo") {
    options.onStatus?.({ phase: "recognizing", message: "照片辨識結果較弱，正在強化明暗對比並重新辨識…" });
    const enhancedPhoto = makeCrop(0, 0, canvas.width, canvas.height, true);
    const enhanced = await recognize(enhancedPhoto, 7);
    if (enhanced.candidates.length > 0 && (recognized.candidates.length === 0 || enhanced.confidence > recognized.confidence)) {
      recognized = enhanced;
      chosenCrop = enhancedPhoto;
    }
    if (recognized.candidates.length === 0 || recognized.confidence < 55) {
      const sparseText = await recognize(enhancedPhoto, 11);
      if (sparseText.candidates.length > 0 && (recognized.candidates.length === 0 || sparseText.confidence > recognized.confidence)) {
        recognized = sparseText;
        chosenCrop = enhancedPhoto;
      }
    }
  }

  const candidates = recognized.candidates;
  const text = recognized.text;
  const confidence = recognized.confidence;
  const preview = options.mode === "photo" ? document.createElement("canvas") : null;
  const cropCtx = preview?.getContext("2d");
  const previewScale = preview ? Math.min(1, 480 / chosenCrop.width) : 1;
  if (preview) {
    preview.width = Math.max(1, Math.round(chosenCrop.width * previewScale));
    preview.height = Math.max(1, Math.round(chosenCrop.height * previewScale));
    cropCtx?.drawImage(chosenCrop, 0, 0, preview.width, preview.height);
  }

  const elapsedSeconds = ((performance.now() - startedAt) / 1000).toFixed(2);
  const message = candidates.length
    ? `找到 ${candidates.length} 個符合車牌格式的候選（信心度 ${confidence}%）；本次耗時 ${elapsedSeconds} 秒。`
    : `未找到完整車號；本次耗時 ${elapsedSeconds} 秒，請調整位置或手動輸入。`;
  options.onStatus?.({ phase: "done", message });
  return {
    candidates,
    crops: preview ? [{ dataUrl: preview.toDataURL("image/jpeg", 0.72), label: "完整畫面辨識預覽" }] : [],
    rawTextCombined: text,
    assetSource: config.workerPath.trim() && config.corePath.trim() && config.langPath.trim() ? "local" : "online-fallback"
  };
}
export async function terminateOcrWorker(): Promise<void> {
  if (!workerPromise) return;
  const promise = workerPromise;
  workerPromise = null; workerConfigKey = ""; workerPageSegMode = null;
  try { const worker = await promise; await worker.terminate(); } catch { /* ignore load failures */ }
}
