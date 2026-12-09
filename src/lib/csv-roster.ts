import { normalizePlate } from "./plate";

export type RosterRecord = {
  plate: string;
  startDate: string;
  endDate: string;
  enabled: boolean;
  spaceNumber?: string;
  name?: string;
  raw: Record<string, string>;
};

export type CsvImportResult = {
  records: RosterRecord[];
  totalRows: number;
  validCount: number;
  invalidCount: number;
  importedAt: string;
  fileName: string;
  warnings: string[];
};

export type PlateStatus = "active" | "expired" | "inactive" | "not-found" | "invalid";
export type PlateLookupResult = {
  normalizedPlate: string;
  status: PlateStatus;
  label: string;
  message: string;
  record?: RosterRecord;
  scannedAt?: string;
  spaceNumber?: string;
};
export type ScanLogEntry = {
  id: string;
  plate: string;
  status: PlateStatus;
  label: string;
  spaceNumber: string;
  scannedAt: string;
  isDemoMode: boolean;
};

const ROSTER_KEY = "park2026.roster.v1";
const HISTORY_KEY = "park2026.history.v1";

function parseCsvRows(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (char === '"') {
      if (quoted && input[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(cell); cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && input[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some(value => value.trim() !== "")) rows.push(row);
      row = [];
    } else {
      cell += char;
    }
  }
  row.push(cell);
  if (row.some(value => value.trim() !== "")) rows.push(row);
  return rows;
}

function parseDate(value: string): string {
  const v = value.trim();
  if (!v) return "";
  let y = 0, m = 0, d = 0;
  if (/^\d{8}$/.test(v)) {
    y = Number(v.slice(0, 4)); m = Number(v.slice(4, 6)); d = Number(v.slice(6, 8));
  } else {
    const match = v.match(/^(\d{3,4})[\/.-](\d{1,2})[\/.-](\d{1,2})$/);
    if (!match) return "";
    y = Number(match[1]); m = Number(match[2]); d = Number(match[3]);
    if (y < 1911) y += 1911;
  }
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return "";
  return \`\${y.toString().padStart(4, "0")}-\${m.toString().padStart(2, "0")}-\${d.toString().padStart(2, "0")}\`;
}

function getTaipeiDate(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date());
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? "";
  return \`\${part("year")}-\${part("month")}-\${part("day")}\`;
}

function findColumn(headers: string[], names: string[]): number {
  return headers.findIndex(header => names.includes(header.trim().replace(/^\uFEFF/, "")));
}

export function parseRosterCsv(text: string, fileName = "匯入CSV"): CsvImportResult {
  const rows = parseCsvRows(text);
  if (rows.length < 2) throw new Error("CSV 沒有可匯入的資料列。");
  const headers = rows[0].map(header => header.trim().replace(/^\uFEFF/, ""));
  const plateCol = findColumn(headers, ["車號", "車牌", "車牌號碼", "牌照號碼", "Plate"]);
  const startCol = findColumn(headers, ["啟始日期", "開始日期", "起始日期", "StartDate"]);
  const endCol = findColumn(headers, ["結束日期", "到期日期", "截止日期", "EndDate"]);
  const enabledCol = findColumn(headers, ["啟用", "啟用狀態", "有效", "Enabled"]);
  const nameCol = findColumn(headers, ["姓名", "名稱", "Name"]);
  const spaceCol = findColumn(headers, ["編號位置", "車格號碼", "車位", "位置"]);
  if ([plateCol, startCol, endCol, enabledCol].some(index => index < 0)) {
    throw new Error("找不到必要欄位。CSV 至少需要：車號、啟始日期、結束日期、啟用。");
  }
  const records: RosterRecord[] = [];
  let invalidCount = 0;
  const warnings: string[] = [];
  for (const cells of rows.slice(1)) {
    const raw: Record<string, string> = {};
    headers.forEach((header, index) => { if (header) raw[header] = (cells[index] ?? "").trim(); });
    const plate = normalizePlate(cells[plateCol] ?? "");
    if (!plate) continue;
    const startDate = parseDate(cells[startCol] ?? "");
    const endDate = parseDate(cells[endCol] ?? "");
    if (!startDate || !endDate) { invalidCount++; continue; }
    const enabledValue = (cells[enabledCol] ?? "").trim().toLowerCase();
    records.push({
      plate, startDate, endDate,
      enabled: ["1", "true", "yes", "y", "啟用", "是"].includes(enabledValue),
      name: nameCol >= 0 ? (cells[nameCol] ?? "").trim() : undefined,
      spaceNumber: spaceCol >= 0 ? (cells[spaceCol] ?? "").trim() : undefined,
      raw
    });
  }
  if (!records.length) throw new Error("沒有找到有效車號與日期資料，請確認 CSV 格式。");
  if (invalidCount) warnings.push(\`\${invalidCount} 筆日期格式無效，已略過。\`);
  return {
    records, totalRows: rows.length - 1, validCount: records.length, invalidCount,
    importedAt: new Date().toISOString(), fileName, warnings
  };
}

export async function importCsvFile(file: File): Promise<CsvImportResult> {
  return parseRosterCsv(await file.text(), file.name);
}

export function lookupPlate(value: string, records: RosterRecord[]): PlateLookupResult {
  const normalizedPlate = normalizePlate(value);
  if (!normalizedPlate || normalizedPlate.length < 5) {
    return { normalizedPlate, status: "invalid", label: "車號格式不足", message: "請確認車牌號碼後再查詢。" };
  }
  const matches = records.filter(record => record.plate === normalizedPlate);
  if (!matches.length) return { normalizedPlate, status: "not-found", label: "查無月租資料", message: "名單中沒有這個車號，請人工確認。" };
  const today = getTaipeiDate();
  // A plate can occur more than once in exported data; prefer any currently valid enabled entry.
  const activeMatch = matches.find(record => record.enabled && today >= record.startDate && today <= record.endDate);
  if (activeMatch) return { normalizedPlate, status: "active", label: "月租有效", message: \`有效期間：\${activeMatch.startDate} 至 \${activeMatch.endDate}\`, record: activeMatch };
  const enabledMatches = matches.filter(record => record.enabled).sort((a, b) => b.endDate.localeCompare(a.endDate));
  const match = enabledMatches[0] ?? matches[matches.length - 1];
  if (!match.enabled) return { normalizedPlate, status: "inactive", label: "月租未啟用", message: "名單中的啟用欄位不是 1，請人工確認。", record: match };
  return { normalizedPlate, status: "expired", label: "不在有效日期內", message: \`有效期間：\${match.startDate} 至 \${match.endDate}\`, record: match };
}

export const DEMO_RECORDS: RosterRecord[] = [
  { plate: "ABC1234", startDate: "2025-01-01", endDate: "2027-12-31", enabled: true, spaceNumber: "A01", raw: {} },
  { plate: "KLM5678", startDate: "2025-01-01", endDate: "2025-12-31", enabled: true, spaceNumber: "B12", raw: {} },
  { plate: "XYZ9876", startDate: "2025-01-01", endDate: "2027-12-31", enabled: false, raw: {} }
];

export function loadSavedRoster(): CsvImportResult | null {
  try { const raw = localStorage.getItem(ROSTER_KEY); return raw ? JSON.parse(raw) as CsvImportResult : null; } catch { return null; }
}
export function saveRoster(value: CsvImportResult): void {
  try { localStorage.setItem(ROSTER_KEY, JSON.stringify(value)); } catch { throw new Error("手機儲存空間不足，無法保存 CSV 名單。"); }
}
export function clearSavedRoster(): void { localStorage.removeItem(ROSTER_KEY); }
export function loadScanHistory(): ScanLogEntry[] {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]") as ScanLogEntry[]; } catch { return []; }
}
export function saveScanHistory(value: ScanLogEntry[]): void { localStorage.setItem(HISTORY_KEY, JSON.stringify(value)); }
export function clearScanHistory(): void { localStorage.removeItem(HISTORY_KEY); }