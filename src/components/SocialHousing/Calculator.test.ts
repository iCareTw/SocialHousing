import { describe, expect, test } from "vitest";
import { aggregateData } from "./Calculator";
import { GOVERNMENTS, REGIONS, type Government, type HousingRow, type Region } from "./housingRows";

// 既有社宅調整的期間邊界, 規則見 docs/adr/0001-保留官方原始數字並以可開關修正處理揭露格式異動.md
const RAW_EXISTING = 100; // 官方揭露的既有 (僅部分期間有值)
const RAW_FINISHED = 20000; // 官方揭露的新完工

const monthRows = (t: string, g: Government = "地方"): HousingRow[] => [
  { t, r: "臺北市", g, c: "既有", v: RAW_EXISTING },
  { t, r: "臺北市", g, c: "新完工", v: RAW_FINISHED },
  { t, r: "臺北市", g, c: "興建中", v: 1 }
];

const byProgress = (rows: HousingRow[], adjustLegacy: boolean) =>
  aggregateData(
    rows,
    "p",
    [1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1],
    [1, 1],
    false,
    adjustLegacy
  );

const legacyAdjusted = (t: string, g?: Government) => {
  const [month] = byProgress(monthRows(t, g), true);
  if (!month) throw new Error(`沒有 ${t} 的資料`);
  return { 既有: month["既有"], 已完工: month["新完工"] };
};

describe("既有社宅調整 (開關開啟, 臺北市地方)", () => {
  test.each([
    // 202302 以前: 以 202303 首次揭露值往回補既有, 已完工不動
    ["202302", RAW_EXISTING + 5592, RAW_FINISHED],
    // 202303 ~ 202411: 官方已拆分揭露, 不調整
    ["202303", RAW_EXISTING, RAW_FINISHED],
    ["202411", RAW_EXISTING, RAW_FINISHED],
    // 202412 ~ 202505: 沿用 202411 揭露值, 從已完工拆出
    ["202412", RAW_EXISTING + 5508, RAW_FINISHED - 5508],
    ["202505", RAW_EXISTING + 5508, RAW_FINISHED - 5508],
    // 202506 ~ 202609: 人工抄寫值, 從已完工拆出
    ["202506", RAW_EXISTING + 5506, RAW_FINISHED - 5506],
    ["202609", RAW_EXISTING + 5506, RAW_FINISHED - 5506],
    // 202610 起: 官方重新拆分揭露, 不調整
    ["202610", RAW_EXISTING, RAW_FINISHED]
  ])("%s", (t, existing, finished) => {
    expect(legacyAdjusted(t)).toEqual({ 既有: existing, 已完工: finished });
  });

  test("中央不調整", () => {
    expect(legacyAdjusted("202506", "中央")).toEqual({
      既有: RAW_EXISTING,
      已完工: RAW_FINISHED
    });
  });

  test("調整前後當月合計不變 (202412 起只在既有與已完工之間搬移)", () => {
    const total = (adjust: boolean) =>
      Object.entries(byProgress(monthRows("202506"), adjust)[0] ?? {})
        .filter(([k]) => k !== "t")
        .reduce((sum, [, v]) => sum + Number(v), 0);
    expect(total(true)).toBe(total(false));
  });
});

describe("既有社宅調整 (開關關閉)", () => {
  test("顯示官方原始數字", () => {
    const [month] = byProgress(monthRows("202506"), false);
    if (!month) throw new Error("沒有 202506 的資料");
    expect(month["既有"]).toBe(RAW_EXISTING);
    expect(month["新完工"]).toBe(RAW_FINISHED);
  });
});

// 世大運社宅調整: 林口世大運社宅由臺北市興建, 官方卻列在新北市, 改算回臺北市
const RAW = 10000;

const universiadeRows = (t: string, v = RAW): HousingRow[] =>
  (["臺北市", "新北市"] as const).flatMap(r =>
    GOVERNMENTS.flatMap(g => [
      { t, r, g, c: "興建中" as const, v },
      { t, r, g, c: "新完工" as const, v }
    ])
  );

const universiadeAdjusted = (rows: HousingRow[], region: Region, g: Government) => {
  const [month] = aggregateData(
    rows,
    "p",
    [1, 1, 1, 1, 1],
    REGIONS.map(r => (r === region ? 1 : 0)),
    GOVERNMENTS.map(x => (x === g ? 1 : 0)),
    true,
    false
  );
  if (!month) throw new Error("沒有資料");
  return { 興建中: month["興建中"], 已完工: month["新完工"] };
};

describe("世大運社宅調整 (開關開啟)", () => {
  test.each([
    // 201808 以前: 尚未完工, 3408 戶興建中從新北市地方移到臺北市地方
    ["201808", "臺北市", "地方", RAW + 3408, RAW],
    ["201808", "新北市", "地方", RAW - 3408, RAW],
    // 201809: 完工當月, 3408 戶已完工
    ["201809", "臺北市", "地方", RAW, RAW + 3408],
    ["201809", "新北市", "地方", RAW, RAW - 3408],
    // 201810 ~ 202003: 揭露戶數減為 2907
    ["201810", "臺北市", "地方", RAW, RAW + 2907],
    ["201810", "新北市", "地方", RAW, RAW - 2907],
    ["202003", "新北市", "地方", RAW, RAW - 2907],
    // 202004 起: 官方改列在新北市中央
    ["202004", "臺北市", "地方", RAW, RAW + 2907],
    ["202004", "新北市", "中央", RAW, RAW - 2907],
    ["202004", "新北市", "地方", RAW, RAW]
  ] as const)("%s %s%s", (t, region, g, building, finished) => {
    expect(universiadeAdjusted(universiadeRows(t), region, g)).toEqual({
      興建中: building,
      已完工: finished
    });
  });

  test.each(["201808", "201809", "201810", "202004"])("%s 調整前後當月合計不變", t => {
    const total = (adjust: boolean) =>
      aggregateData(universiadeRows(t), "a", [1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1, 1], [1, 1], adjust, false)[0]?.["合計"];
    expect(total(true)).toBe(total(false));
  });

  test("新北市戶數不足時不扣成負數", () => {
    expect(universiadeAdjusted(universiadeRows("202004", 100), "新北市", "中央")).toEqual({
      興建中: 100,
      已完工: 0
    });
  });

  test("缺資料月份不調整", () => {
    expect(universiadeAdjusted(universiadeRows("202008", 0), "臺北市", "地方")).toEqual({
      興建中: 0,
      已完工: 0
    });
  });
});
