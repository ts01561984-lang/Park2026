# 停車場車牌月租查驗 APP

此專案用於台灣停車場管理員，以手機相機辨識車牌，並比對管理系統手動匯出的 CSV 月租名單。

## 已提交
- `src/routes/index.tsx`：使用者提供的主畫面來源，包含相機 OCR 呼叫、人工確認、車格號碼、CSV 名單、查詢結果及掃描紀錄的串接。

## 目前狀態
這不是可直接部署的完整版本。原始主畫面依賴尚未放入此 repo 的元件與函式庫：
- `src/components/CameraScanner`
- `src/components/OcrReviewPanel`
- `src/components/LookupResultCard`
- `src/components/CsvManager`
- `src/components/OcrSettingsPanel`
- `src/components/ScanHistoryPanel`
- `src/lib/csv-roster`
- `src/lib/plate`
- `src/lib/plate-ocr`

在補齊以上檔案與建置設定前，不應把此 repo 當成可安裝 APK 或已完成的 PWA。

## 預期資料原則
- 每天由管理員手動匯出並匯入 CSV，不自動同步雲端。
- 月租判斷需同時檢查啟用欄位及起訖日期。
- OCR 結果需由管理員確認，不可將不確定辨識直接當作放行依據。
- CSV 名單與掃描紀錄預設留在裝置本機；不得把真實車牌 CSV 提交到公開 repo。

## 下一步
補齊相機掃描、OCR、CSV 解析與本機儲存模組，加入測試及 PWA 建置設定，再部署 HTTPS 測試網址，最後在小米手機實機驗證相機權限、對焦、連續掃描與 OCR 準確度。
