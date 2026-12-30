import { describe, expect, it } from "vitest";
import { lookupPlate, parseRosterCsv } from "./csv-roster";
import { normalizePlate, isPlausibleTaiwanPlate, extractPlateCandidates } from "./plate";

describe("CSV 月租名單", () => {
  const csv = "\uFEFF編號位置,姓名,車號,啟始日期,結束日期,啟用\r\nA-01,\"王,小明\",ABC-1234,20200101,20991231,1\r\nB-02,李先生,DEF5678,20200101,20200131,1\r\nC-03,陳小姐,GHI9012,20200101,20991231,0";

  it("讀取 UTF-8 BOM、含逗號引號欄位與 YYYYMMDD 日期", () => {
    const result = parseRosterCsv(csv, "fixture.csv");
    expect(result.totalRows).toBe(3);
    expect(result.validCount).toBe(3);
    expect(result.records[0].plate).toBe("ABC1234");
    expect(result.records[0].name).toBe("王,小明");
    expect(result.records[0].startDate).toBe("2020-01-01");
    expect(result.records[0].spaceNumber).toBe("A-01");
  });

  it("有效月租車顯示 active", () => {
    const result = parseRosterCsv(csv);
    expect(lookupPlate("ABC-1234", result.records).status).toBe("active");
  });

  it("過期與停用資料不會判成有效", () => {
    const result = parseRosterCsv(csv);
    expect(lookupPlate("DEF5678", result.records).status).toBe("expired");
    expect(lookupPlate("GHI9012", result.records).status).toBe("inactive");
  });

  it("相同車號有多筆資料時優先取目前有效紀錄", () => {
    const duplicateCsv = "車號,啟始日期,結束日期,啟用\r\nABC1234,20200101,20210101,1\r\nABC1234,20200101,20991231,1";
    const result = parseRosterCsv(duplicateCsv);
    expect(lookupPlate("ABC1234", result.records).status).toBe("active");
    expect(lookupPlate("ABC1234", result.records).record?.endDate).toBe("2099-12-31");
  });

  it("第一輪：同一行內分開的字母與數字可組成完整車牌", () => {
    expect(extractPlateCandidates("ABC 1234").some(item => item.plate === "ABC1234")).toBe(true);
    expect(extractPlateCandidates("BPP-1232").some(item => item.plate === "BPP1232")).toBe(true);
  });

  it("第二輪：不同 OCR 行的文字不得拼接成車牌", () => {
    expect(extractPlateCandidates("ABC\n1234")).toHaveLength(0);
    expect(extractPlateCandidates("PARKING\n1234")).toHaveLength(0);
  });

  it("第三輪：拒絕錄影中出現的錯誤雜訊字串", () => {
    for (const noise of ["FTBS8", "FVNIVY3", "EEEBR4", "2TTER", "DR5CAL"]) {
      expect(extractPlateCandidates(noise), noise).toHaveLength(0);
    }
  });

  it("第四輪：只接受台灣常見的完整字母數字排列", () => {
    expect(isPlausibleTaiwanPlate("BPP1232")).toBe(true);
    expect(isPlausibleTaiwanPlate("ABC1234")).toBe(true);
    expect(isPlausibleTaiwanPlate("ABC123")).toBe(true);
    expect(isPlausibleTaiwanPlate("AB123")).toBe(true);
    expect(isPlausibleTaiwanPlate("AB12")).toBe(true);
    expect(isPlausibleTaiwanPlate("AB1234")).toBe(false);
    expect(isPlausibleTaiwanPlate("ABC12")).toBe(false);
  });

  it("第五輪：同一車牌去重，背景文字不產生候選", () => {
    const candidates = extractPlateCandidates("BPP-1232\nBPP-1232\nPARKING 56");
    expect(candidates.map(item => item.plate)).toEqual(["BPP1232"]);
  });

  it("支援三英三數與二英三數格式", () => {
    expect(extractPlateCandidates("BPP-123").map(item => item.plate)).toContain("BPP123");
    expect(extractPlateCandidates("YR-617").map(item => item.plate)).toContain("YR617");
  });

  it("修正常見 OCR 英數混淆，例如 B 被讀成 8", () => {
    const candidates = extractPlateCandidates("A8C123");
    expect(candidates.map(item => item.plate)).toContain("ABC123");
    expect(candidates.every(item => isPlausibleTaiwanPlate(item.plate))).toBe(true);
  });

  it("忽略沒有英文字母或沒有數字的文字", () => {
    expect(extractPlateCandidates("1234567")).toHaveLength(0);
    expect(extractPlateCandidates("ABCDEFG")).toHaveLength(0);
  });

  it("正規化車牌並拒絕明顯不完整輸入", () => {
    expect(normalizePlate(" abc-1234 ")).toBe("ABC1234");
    expect(isPlausibleTaiwanPlate("ABC1234")).toBe(true);
    expect(isPlausibleTaiwanPlate("1234")).toBe(false);
    expect(lookupPlate("1234", []).status).toBe("invalid");
  });
});