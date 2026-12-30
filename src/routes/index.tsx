import { useCallback, useEffect, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { CameraScanner } from "@/components/CameraScanner";
import { OcrReviewPanel } from "@/components/OcrReviewPanel";
import { LookupResultCard } from "@/components/LookupResultCard";
import { CsvManager } from "@/components/CsvManager";
import { OcrSettingsPanel } from "@/components/OcrSettingsPanel";
import { ScanHistoryPanel } from "@/components/ScanHistoryPanel";
import {
  clearSavedRoster, clearScanHistory, DEMO_RECORDS, loadSavedRoster,
  loadScanHistory, lookupPlate, saveRoster, saveScanHistory,
  type CsvImportResult, type PlateLookupResult, type ScanLogEntry,
} from "@/lib/csv-roster";
import type { OcrPlateCandidate } from "@/lib/plate";
import {
  imageFileToCanvas, loadOcrAssetConfig, runPlateOcrOnCanvas, terminateOcrWorker,
  type CropPreview, type OcrAssetConfig, type OcrStatusUpdate,
} from "@/lib/plate-ocr";

function Index() {
  const [savedRoster, setSavedRoster] = useState<CsvImportResult | null>(null);
  const [useDemo, setUseDemo] = useState(false);
  const [ocrConfig, setOcrConfig] = useState<OcrAssetConfig>({ workerPath: "", corePath: "", langPath: "" });
  const [isProcessingOcr, setIsProcessingOcr] = useState(false);
  const [ocrStatus, setOcrStatus] = useState<OcrStatusUpdate>({ phase: "idle", message: "待命" });
  const [consecutiveOcrErrors, setConsecutiveOcrErrors] = useState(0);
  const [plateInput, setPlateInput] = useState("");
  const [needsPhotoConfirmation, setNeedsPhotoConfirmation] = useState(false);
  const [spaceNumber, setSpaceNumber] = useState("");
  const [candidates, setCandidates] = useState<OcrPlateCandidate[]>([]);
  const [crops, setCrops] = useState<CropPreview[]>([]);
  const [rawText, setRawText] = useState("");
  const [assetSource, setAssetSource] = useState<"local" | "online-fallback" | null>(null);
  const [lookupResult, setLookupResult] = useState<PlateLookupResult | null>(null);
  const [scanHistory, setScanHistory] = useState<ScanLogEntry[]>([]);
  const userEditedPlateRef = useRef(false);
  const cameraCandidateStreakRef = useRef({ plate: "", count: 0 });
  const cameraMissStreakRef = useRef(0);
  const lastAutoSavedPlateRef = useRef("");

  useEffect(() => {
    setSavedRoster(loadSavedRoster());
    setOcrConfig(loadOcrAssetConfig());
    setScanHistory(loadScanHistory());
  }, []);

  const activeRecords = useDemo ? DEMO_RECORDS : (savedRoster?.records ?? []);

  const recordLookup = useCallback((value: string) => {
    const result = lookupPlate(value, activeRecords);
    const scannedAt = new Date().toISOString();
    const effectiveSpace = spaceNumber.trim() || result.record?.spaceNumber || "";
    const enriched: PlateLookupResult = { ...result, scannedAt, spaceNumber: effectiveSpace };
    setLookupResult(enriched);
    const entry: ScanLogEntry = { id: `${scannedAt}-${result.normalizedPlate}`, plate: result.normalizedPlate, status: result.status, label: result.label, spaceNumber: effectiveSpace, scannedAt, isDemoMode: useDemo };
    if (result.normalizedPlate) {
      setScanHistory(prev => { const next = [entry, ...prev].slice(0, 50); saveScanHistory(next); return next; });
    }
    userEditedPlateRef.current = false;
  }, [activeRecords, spaceNumber, useDemo]);

  const handleRunOcr = useCallback(async (canvas: HTMLCanvasElement, source: "camera" | "photo" = "camera") => {
    setIsProcessingOcr(true);
    try {
      const res = await runPlateOcrOnCanvas(canvas, ocrConfig, { mode: source, onStatus: setOcrStatus });
      setConsecutiveOcrErrors(0);
      // Keep the last visible OCR candidates when a later camera frame misses.
      // A transient miss must never make a previously recognized plate disappear.
      if (res.candidates.length > 0) setCandidates(res.candidates);
      if (res.crops.length > 0) setCrops(res.crops);
      if (res.rawTextCombined.trim()) setRawText(res.rawTextCombined);
      setAssetSource(res.assetSource);
      const best = res.candidates[0];
      if (source === "photo") {
        setNeedsPhotoConfirmation(false);
        cameraCandidateStreakRef.current = { plate: "", count: 0 };
        cameraMissStreakRef.current = 0;
        if (best && best.confidence >= 55) {
          setPlateInput(best.plate);
          setNeedsPhotoConfirmation(true);
          setOcrStatus({ phase: "done", message: "照片辨識完成，請先核對車牌號碼，再按下方確認加入紀錄。" });
        } else if (best) {
          setNeedsPhotoConfirmation(false);
          setOcrStatus({ phase: "done", message: "有辨識候選，但信心度不足；暫不自動存檔，避免錯誤車號進入紀錄。" });
        }
      } else if (best) {
        cameraMissStreakRef.current = 0;
        const previous = cameraCandidateStreakRef.current;
        const count = previous.plate === best.plate ? previous.count + 1 : 1;
        cameraCandidateStreakRef.current = { plate: best.plate, count };
        // Treat three matching consecutive camera reads as a stable plate.
        // Freeze the current frame as the automatic still capture, then run a
        // dedicated photo-mode OCR pass against that captured image.
        if (count >= 3) {
          const captured = document.createElement("canvas");
          captured.width = canvas.width;
          captured.height = canvas.height;
          captured.getContext("2d")?.drawImage(canvas, 0, 0);
          const finalShot = await runPlateOcrOnCanvas(captured, ocrConfig, {
            mode: "photo",
            onStatus: setOcrStatus
          });
          const finalBest = finalShot.candidates[0];
          if (finalBest) {
            setCandidates(finalShot.candidates);
            setCrops(finalShot.crops);
            setRawText(finalShot.rawTextCombined);
            setAssetSource(finalShot.assetSource);
            setPlateInput(finalBest.plate);
            if (finalBest.confidence >= 70) {
              setNeedsPhotoConfirmation(false);
              if (lastAutoSavedPlateRef.current !== finalBest.plate) {
                recordLookup(finalBest.plate);
                lastAutoSavedPlateRef.current = finalBest.plate;
              }
              setOcrStatus({ phase: "done", message: "車牌連續三次辨識一致，已自動拍攝並完成照片 OCR，車牌已加入紀錄。" });
            } else {
              setNeedsPhotoConfirmation(true);
              setOcrStatus({ phase: "done", message: "已自動拍攝並完成照片 OCR，但信心度低於七成；請在下方核對、修改或刪除候選。" });
            }
          } else {
            setOcrStatus({ phase: "done", message: "已自動拍攝穩定車牌畫面，但照片 OCR 未能確認完整車號，請手動核對。" });
          }
          cameraCandidateStreakRef.current = { plate: "", count: 0 };
        }
      } else {
        cameraCandidateStreakRef.current = { plate: "", count: 0 };
        if (source === "camera") {
          cameraMissStreakRef.current += 1;
          // A low-confidence candidate is also a miss: never keep the prior car's plate.
          // Keep the last recognized plate and lookup result visible when later frames miss.
          // A new confirmed plate will replace it; a transient OCR miss must not erase it.
        }
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : "";
      setConsecutiveOcrErrors(c => c + 1);
      setOcrStatus({ phase: "error", message: `OCR 引擎載入或辨識失敗${detail ? `（${detail}）` : ""}，請按「重試引擎」、改用「上傳照片測試」或手動輸入車號。` });
    } finally { setIsProcessingOcr(false); }
  }, [ocrConfig, recordLookup]);

  const handleRetryOcr = useCallback(() => {
    setConsecutiveOcrErrors(0); setOcrStatus({ phase: "idle", message: "準備重新載入 OCR 引擎…" }); void terminateOcrWorker();
  }, []);

  const handlePhotoFile = useCallback(async (file: File) => {
    try {
      const canvas = await imageFileToCanvas(file);
      userEditedPlateRef.current = false;
      await handleRunOcr(canvas, "photo");
    } catch {
      setOcrStatus({ phase: "error", message: "無法載入所選照片，請改選其他圖片檔案。" });
    }
  }, [handleRunOcr]);

  const handleConfirmLookup = () => {
    recordLookup(plateInput);
    setNeedsPhotoConfirmation(false);
  };

  const handleImportSuccess = (result: CsvImportResult) => {
    saveRoster(result); setSavedRoster(result); setUseDemo(false); setLookupResult(null);
  };
  const handleClearRoster = () => { clearSavedRoster(); setSavedRoster(null); setLookupResult(null); };

  return <div className="min-h-screen bg-background text-foreground">
    <header className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur">
      <div className="mx-auto flex max-w-md items-center justify-between px-4 py-3">
        <div className="flex items-center gap-2"><ShieldCheck className="h-6 w-6 text-primary" /><h1 className="text-lg font-black tracking-tight">車牌月租查驗</h1></div>
        <span className={`rounded-md px-2.5 py-1 text-xs font-bold ${useDemo ? "bg-status-warn text-status-warn-foreground" : "bg-secondary text-secondary-foreground"}`}>{useDemo ? "展示資料" : `本機 ${savedRoster?.validCount ?? 0} 筆`}</span>
      </div>
    </header>
    <main className="mx-auto max-w-md space-y-4 px-4 py-4 pb-10">
      <CameraScanner isProcessingOcr={isProcessingOcr} ocrStatus={ocrStatus} consecutiveOcrErrors={consecutiveOcrErrors} onRetryOcr={handleRetryOcr} onCaptureFrame={(canvas, source) => handleRunOcr(canvas, source)} onPhotoFile={handlePhotoFile} />
      <OcrReviewPanel plateInput={plateInput} onPlateInputChange={val => { userEditedPlateRef.current = val.trim().length > 0; setPlateInput(val); setNeedsPhotoConfirmation(false); }} spaceNumber={spaceNumber} onSpaceNumberChange={setSpaceNumber} candidates={candidates} crops={crops} rawText={rawText} assetSource={assetSource} needsPhotoConfirmation={needsPhotoConfirmation} onConfirmLookup={handleConfirmLookup} onDeleteCandidate={plate => { setCandidates(prev => prev.filter(item => item.plate !== plate)); if (plateInput === plate) { setPlateInput(""); setNeedsPhotoConfirmation(false); } }} />
      {lookupResult && <LookupResultCard result={lookupResult} isDemoMode={useDemo} />}
      <ScanHistoryPanel entries={scanHistory} onDelete={id => { setScanHistory(prev => { const next = prev.filter(entry => entry.id !== id); saveScanHistory(next); return next; }); }} onClear={() => { clearScanHistory(); setScanHistory([]); }} />
      <CsvManager savedRoster={savedRoster} useDemo={useDemo} onToggleDemo={demo => { setUseDemo(demo); setLookupResult(null); }} onImportSuccess={handleImportSuccess} onClearRoster={handleClearRoster} />
      <OcrSettingsPanel config={ocrConfig} onConfigChange={setOcrConfig} />
      <details className="rounded-xl border border-border bg-card p-4 text-xs text-muted-foreground">
        <summary className="cursor-pointer text-sm font-bold text-foreground">快速試用與測試步驟（免安裝，開網址即可測）</summary>
        <ol className="mt-2.5 list-decimal space-y-1.5 pl-4 leading-relaxed">
          <li>在「本機月租名單（CSV）」手動匯入本機 CSV，或切換展示資料試用。</li>
          <li>點選「開啟相機掃描」（需 HTTPS 與允許相機權限），將後鏡頭對準車牌。</li>
          <li>光線不足或 OCR 引擎無法連線時，可上傳照片測試或手動輸入車號，並選填車格號碼。</li>
          <li>車牌連續辨識成功後，系統會自動查詢月租名單並寫入掃描紀錄。</li>
        </ol>
      </details>
    </main>
  </div>;
}

export default Index;
