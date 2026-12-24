import { describe, expect, it } from "vitest";
import { extractPlateCandidates, isPlausibleTaiwanPlate, normalizePlate } from "./plate";

describe("Taiwan license plate OCR parsing", () => {
  it("normalizes separators and case", () => {
    expect(normalizePlate(" ab-1234 ")).toBe("AB1234");
  });

  it("accepts supported Taiwan plate layouts", () => {
    expect(isPlausibleTaiwanPlate("ABC1234")).toBe(true);
    expect(isPlausibleTaiwanPlate("1234ABC")).toBe(true);
    expect(isPlausibleTaiwanPlate("1234A5")).toBe(true);
    expect(isPlausibleTaiwanPlate("AB123")).toBe(false);
  });

  it("extracts exact plate candidates from separate OCR lines", () => {
    const candidates = extractPlateCandidates("noise text\nABC-1234\n1234-AB");
    expect(candidates.map(item => item.plate)).toContain("ABC1234");
    expect(candidates.map(item => item.plate)).toContain("1234AB");
  });

  it("repairs common OCR letter-digit confusion by position", () => {
    const candidates = extractPlateCandidates("A8C1234");
    expect(candidates.map(item => item.plate)).toContain("ABC1234");
  });

  it("repairs B and 8 confusion only in a letter position", () => {
    expect(extractPlateCandidates("1234A8").map(item => item.plate)).toContain("1234AB");
  });

  it("repairs O and 0 confusion only in a digit position", () => {
    expect(extractPlateCandidates("O234AB").map(item => item.plate)).toContain("0234AB");
  });

  it("does not extract a plate embedded in a longer alphanumeric string", () => {
    expect(extractPlateCandidates("ABC1234XYZ")).toEqual([]);
  });

  it("does not combine fragments across separate lines", () => {
    expect(extractPlateCandidates("ABC\n1234")).toEqual([]);
  });
});
