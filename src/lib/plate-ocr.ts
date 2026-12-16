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
  const worker = await getWorker(config, options.onStatus);
  options.onStatus?.({ phase: "recognizing", message: "正在校正車牌畫面並排除周圍干擾…" });

  // Camera OCR uses the same centered ROI as the visible scan guide:
  // 65% of frame width x 38% of frame height (about one quarter of the frame).
  // The fallback expands the ROI if the plate is slightly displaced.
  const guideX = options.mode === "camera" ? Math.round(canvas.width * 0.10) : 0;
  const guideY = options.mode === "camera" ? Math.round(canvas.height * 0.24) : 0;
  const guideW = options.mode === "camera" ? Math.round(canvas.width * 0.80) : canvas.width;
  const guideH = options.mode === "camera" ? Math.round(canvas.height * 0.52) : canvas.height;
  const narrowX = options.mode === "camera" ? Math.round(canvas.width * 0.175) : 0;
  const narrowY = options.mode === "camera" ? Math.round(canvas.height * 0.31) : 0;
  const narrowW = options.mode === "camera" ? Math.round(canvas.width * 0.65) : canvas.width;
  const narrowH = options.mode === "camera" ? Math.round(canvas.height * 0.38) : canvas.height;

  const makeCrop = (sx: number, sy: number, sw: number, sh: number) => {
    // Keep camera crops large enough for plate characters without feeding
    // unnecessarily huge bitmaps to Tesseract on mobile devices.
    const scale = options.mode === "camera"
      ? Math.min(1.5, 1400 / Math.max(sw, sh))
      : Math.min(2, 1800 / Math.max(sw, sh));
    const processed = document.createElement("canvas");
    processed.width = Math.max(1, Math.round(sw * scale));
    processed.height = Math.max(1, Math.round(sh * scale));
    const ctx = processed.getContext("2d");
    if (!ctx) throw new Error("無法建立影像畫布");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = options.mode === "camera" ? "medium" : "high";
    ctx.filter = "grayscale(1) contrast(1.7)";
    ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, processed.width, processed.height);
    return processed;
  };

  const narrowCrop = makeCrop(narrowX, narrowY, narrowW, narrowH);
  // Build the larger fallback crop only when the first OCR pass needs it.
  // Creating and filtering this second canvas on every frame wastes mobile CPU.

  const recognize = async (image: HTMLCanvasElement, pageSegMode: 7 | 11) => {
    // A single text line is best for the tight plate ROI; sparse-text mode is
    // more tolerant when the plate is tilted or shifted inside the wider ROI.
    // Tesseract keeps parameters on the worker. Avoid a redundant parameter
    // round-trip on every camera frame; only switch when the fallback mode changes.
    if (workerPageSegMode !== pageSegMode) {
      await worker.setParameters({ tessedit_pageseg_mode: pageSegMode as any });
      workerPageSegMode = pageSegMode;
    }
    const result = await worker.recognize(image);
    const text = String(result.data.text ?? "");
    const confidence = Math.max(0, Math.min(100, Math.round(Number(result.data.confidence ?? 0))));
    return { text, confidence, candidates: extractPlateCandidates(text).map(candidate => ({ ...candidate, confidence })) };
  };

  options.onStatus?.({ phase: "recognizing", message: "第一階段：辨識車牌中央文字…" });
  let chosenCrop = narrowCrop;
  let recognized = await recognize(narrowCrop, 7);

  // Do not stop at a weak, possibly noisy match. Retry the wider guide when
  // the tight crop has no complete plate OR its OCR confidence is low.
  if ((recognized.candidates.length === 0 || recognized.confidence < 45)
    && options.mode === "camera") {
    options.onStatus?.({ phase: "recognizing", message: "中央辨識結果不夠清楚，正在擴大範圍再次辨識…" });
    const guideCrop = makeCrop(guideX, guideY, guideW, guideH);
    const wider = await recognize(guideCrop, 11);
    if (wider.candidates.length > 0
      && (recognized.candidates.length === 0 || wider.confidence > recognized.confidence)) {
      chosenCrop = guideCrop;
      recognized = wider;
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
    crops: preview ? [{ dataUrl: preview.toDataURL("image/jpeg", 0.72), label: chosenCrop === narrowCrop ? "中央車牌裁切預覽" : "擴大車牌框裁切預覽" }] : [],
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
