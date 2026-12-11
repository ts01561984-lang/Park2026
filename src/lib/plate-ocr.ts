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
  workerPromise = (async () => {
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
    return tesseract.createWorker("eng", 1, options as any);
  })();
  return workerPromise;
}
export async function runPlateOcrOnCanvas(
  canvas: HTMLCanvasElement, config: OcrAssetConfig,
  options: { mode: "camera" | "photo"; onStatus?: (status: OcrStatusUpdate) => void }
): Promise<OcrResult> {
  const worker = await getWorker(config, options.onStatus);
  options.onStatus?.({ phase: "recognizing", message: "正在放大與強化車牌影像…" });
  // 車牌在手機預覽中通常只佔整張畫面一小部分；放大並提高對比，改善小字辨識。
  const processed = document.createElement("canvas");
  const scale = Math.min(2, 2400 / Math.max(canvas.width, canvas.height));
  processed.width = Math.max(1, Math.round(canvas.width * scale));
  processed.height = Math.max(1, Math.round(canvas.height * scale));
  const ctx = processed.getContext("2d");
  if (!ctx) throw new Error("無法建立影像畫布");
  ctx.filter = "grayscale(1) contrast(1.8)";
  ctx.drawImage(canvas, 0, 0, processed.width, processed.height);
  // 台灣車牌以英文字母與數字為主，限制字元可減少 OCR 把符號當成車牌內容。
  if (typeof worker.setParameters === "function") {
    await worker.setParameters({ tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789" });
  }
  options.onStatus?.({ phase: "recognizing", message: "正在自動辨識車牌文字…" });
  const result = await worker.recognize(processed);
  const text = result.data.text ?? "";
  const candidates = extractPlateCandidates(text).map(candidate => ({
    ...candidate,
    confidence: Math.round(Number(result.data.confidence ?? 0))
  }));
  const preview = document.createElement("canvas");
  const cropCtx = preview.getContext("2d");
  const maxW = 480, previewScale = Math.min(1, maxW / canvas.width);
  preview.width = Math.max(1, Math.round(canvas.width * previewScale));
  preview.height = Math.max(1, Math.round(canvas.height * previewScale));
  cropCtx?.drawImage(canvas, 0, 0, preview.width, preview.height);
  options.onStatus?.({ phase: "done", message: candidates.length ? `辨識完成，找到 ${candidates.length} 個候選車號；請人工核對。` : "辨識完成，但未找到明確車號，請手動輸入或重新掃描。" });
  return {
    candidates, crops: [{ dataUrl: preview.toDataURL("image/jpeg", 0.72), label: "辨識影像預覽" }],
    rawTextCombined: text,
    assetSource: config.workerPath.trim() && config.corePath.trim() && config.langPath.trim() ? "local" : "online-fallback"
  };
}
export async function terminateOcrWorker(): Promise<void> {
  if (!workerPromise) return;
  const promise = workerPromise;
  workerPromise = null; workerConfigKey = "";
  try { const worker = await promise; await worker.terminate(); } catch { /* ignore load failures */ }
}