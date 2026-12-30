import { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, ImagePlus, RefreshCw, Zap } from "lucide-react";
import type { OcrStatusUpdate } from "@/lib/plate-ocr";

type Props = {
  isProcessingOcr: boolean;
  ocrStatus: OcrStatusUpdate;
  consecutiveOcrErrors: number;
  onRetryOcr: () => void;
  onCaptureFrame: (canvas: HTMLCanvasElement, source: "camera" | "photo") => void | Promise<void>;
  onPhotoFile: (file: File) => void;
};

export function CameraScanner({ isProcessingOcr, ocrStatus, consecutiveOcrErrors, onRetryOcr, onCaptureFrame, onPhotoFile }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const processingRef = useRef(false);
  const captureRef = useRef(onCaptureFrame);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [zoom, setZoom] = useState(1.5);
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number; step: number } | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [focusStatus, setFocusStatus] = useState("等待相機自動對焦");

  useEffect(() => { captureRef.current = onCaptureFrame; }, [onCaptureFrame]);

  const stopCamera = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    setCameraOn(false); setTorchOn(false); setFocusStatus("等待相機自動對焦");
  };

  const startCamera = async () => {
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("此瀏覽器無法使用相機，請使用 Chrome 並以 HTTPS 網址開啟。");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }
      });
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      const capabilities = ((track as any).getCapabilities?.() ?? {}) as any;
      if (capabilities.zoom) {
        const minZoom = capabilities.zoom.min ?? 1;
        const maxZoom = capabilities.zoom.max ?? 1;
        const initialZoom = Math.min(maxZoom, Math.max(minZoom, 1.5));
        setZoomRange({ min: minZoom, max: maxZoom, step: capabilities.zoom.step ?? 0.1 });
        setZoom(initialZoom);
        try { await track.applyConstraints({ advanced: [{ zoom: initialZoom } as any] }); } catch { /* Keep browser-reported zoom value when constraint application is unavailable. */ }
      } else setZoomRange(null);
      setTorchSupported(Boolean(capabilities.torch));
      const focusModes = capabilities.focusMode as string[] | undefined;
      if (focusModes?.includes("continuous")) {
        try {
          await track.applyConstraints({ advanced: [{ focusMode: "continuous" } as any] });
          setFocusStatus("自動連續對焦已啟用");
        } catch {
          setFocusStatus("相機已開啟；裝置未允許程式調整對焦");
        }
      } else {
        setFocusStatus("使用相機內建自動對焦（此裝置未提供對焦控制）");
      }
      // The preview element is rendered after cameraOn changes.
      setCameraOn(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      setCameraError(message.includes("NotAllowed") || message.includes("Permission")
        ? "相機權限尚未允許，請到瀏覽器網站設定開啟相機權限。"
        : "無法開啟後鏡頭。請確認相機沒有被其他程式使用，並檢查 HTTPS 與權限。");
      stopCamera();
    }
  };

  useEffect(() => {
    if (!cameraOn) return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (video && stream) {
      video.srcObject = stream;
      void video.play().catch(() => setCameraError("相機畫面無法播放，請重新開啟相機。"));
    }
    let stopped = false;
    const scanNextFrame = () => {
      if (stopped) return;
      const currentVideo = videoRef.current;
      if (!currentVideo || currentVideo.readyState < 2 || currentVideo.videoWidth === 0 || processingRef.current) {
        timerRef.current = window.setTimeout(scanNextFrame, 100);
        return;
      }
      // Downsample before OCR: avoid sending full 1080p/4K frames to Tesseract.
      const scale = Math.min(1, 1280 / currentVideo.videoWidth, 720 / currentVideo.videoHeight);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(currentVideo.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(currentVideo.videoHeight * scale));
      const context = canvas.getContext("2d", { willReadFrequently: false });
      if (!context) {
        timerRef.current = window.setTimeout(scanNextFrame, 150);
        return;
      }
      context.drawImage(currentVideo, 0, 0, canvas.width, canvas.height);
      processingRef.current = true;
      Promise.resolve(captureRef.current(canvas, "camera"))
        .catch(() => undefined)
        .finally(() => {
          processingRef.current = false;
          if (!stopped) timerRef.current = window.setTimeout(scanNextFrame, 120);
        });
    };
    timerRef.current = window.setTimeout(scanNextFrame, 150);
    return () => {
      stopped = true;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = null;
      if (video) video.pause();
    };
  }, [cameraOn]);

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    streamRef.current?.getTracks().forEach(track => track.stop());
  }, []);

  const updateZoom = async (value: number) => {
    setZoom(value);
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try { await track.applyConstraints({ advanced: [{ zoom: value } as any] }); } catch { setZoomRange(null); }
  };
  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torchOn } as any] });
      setTorchOn(value => !value);
    } catch { setTorchSupported(false); }
  };

  return <section className="panel scanner-panel">
    <div className="section-heading"><div><span className="eyebrow">LIVE CAMERA</span><h2>車牌即時掃描</h2></div><span className={cameraOn ? "live-dot" : "muted-dot"}>{cameraOn ? "相機已開啟" : "相機待命"}</span></div>
    <div className="camera-frame">
      {cameraOn
        ? <video ref={videoRef} autoPlay muted playsInline />
        : <div className="camera-placeholder"><Camera size={38}/><strong>使用手機後鏡頭掃描</strong><span>將車牌放在畫面中央，保持清晰與光線充足</span></div>}
    </div>
    <div className="camera-controls">
      {!cameraOn
        ? <button className="btn btn-primary" onClick={startCamera}><Camera size={18}/> 開啟相機掃描</button>
        : <button className="btn btn-danger" onClick={stopCamera}><CameraOff size={18}/> 關閉相機</button>}
      <label className="btn btn-light"><ImagePlus size={18}/> 上傳照片
        <input type="file" accept="image/*" capture="environment" hidden onChange={event => {
          const file = event.target.files?.[0]; if (file) onPhotoFile(file); event.currentTarget.value = "";
        }}/>
      </label>
      {torchSupported && <button className={torchOn ? "btn btn-active" : "btn btn-light"} onClick={toggleTorch}><Zap size={17}/> 閃光燈</button>}
    </div>
    {cameraOn && zoomRange && zoomRange.max > zoomRange.min && <div className="control-row">
      <label>鏡頭倍率 <b>{zoom.toFixed(1)}×</b></label>
      <input type="range" min={zoomRange.min} max={zoomRange.max} step={zoomRange.step} value={zoom} onChange={event => void updateZoom(Number(event.target.value))}/>
    </div>}
    {cameraError && <p className="message-error">{cameraError}</p>}
    <p className="hint">對焦狀態：{focusStatus}。相機支援時會要求連續自動對焦；若裝置不提供控制，仍使用相機內建對焦。變焦只使用手機實際提供的範圍。</p>
    <div className="ocr-status"><span className={ocrStatus.phase === "error" ? "status-error" : "status-dot"} /><span>{ocrStatus.message}</span></div>
    {consecutiveOcrErrors >= 2 && <button className="text-button" onClick={onRetryOcr}><RefreshCw size={14}/> 重試 OCR 引擎</button>}
  </section>;
}