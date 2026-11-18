import type { Region } from "./housingRows";

/** 有既有社宅的縣市 */
export const LEGACY_REGIONS = ["臺北市", "新北市", "高雄市", "其他縣市"] as const satisfies readonly Region[];
export type LegacyRegion = (typeof LEGACY_REGIONS)[number];

export const isLegacyRegion = (region: string): region is LegacyRegion =>
  (LEGACY_REGIONS as readonly string[]).includes(region);

/**
 * 一段揭露期間：從 from (YYYYMM, 含) 起，到下一段的 from 之前。
 * - 官方揭露：data.json 已有既有，不調整
 * - 其他來源：既有要由我們補上 counts；若官方的新完工內含既有，也要從新完工扣掉
 */
export type LegacyPeriod =
  | { from: number; source: "官方揭露" }
  | {
      from: number;
      source: "往回套用" | "沿用前期" | "人工抄寫";
      /** 官方的新完工是否已內含既有 */
      finishedIncludesLegacy: boolean;
      /** 要補的既有戶數 (僅地方) */
      counts: Record<LegacyRegion, number>;
    };

/**
 * 既有社宅的揭露期間表，依 from 由舊到新排列。
 * 官方再次改變既有的揭露方式時，在最後加一列即可。
 * 各期間的來源與理由見 docs/adr/0001-保留官方原始數字並以可開關修正處理揭露格式異動.md
 */
export const LEGACY_PERIODS: readonly LegacyPeriod[] = [
  // 早期格式不含既有，以 202303 首次揭露值往回套用 (估算)
  {
    from: 0,
    source: "往回套用",
    finishedIncludesLegacy: false,
    counts: { "臺北市": 5592, "新北市": 418, "高雄市": 241, "其他縣市": 6 },
  },
  { from: 202303, source: "官方揭露" },
  // 既有併入已完工，沿用 202411 最後一次揭露值 (估算)
  {
    from: 202412,
    source: "沿用前期",
    finishedIncludesLegacy: true,
    counts: { "臺北市": 5508, "新北市": 453, "高雄市": 241, "其他縣市": 6 },
  },
  // 既有併入已完工，從 pip.moi.gov.tw 個案頁面人工抄寫
  {
    from: 202506,
    source: "人工抄寫",
    finishedIncludesLegacy: true,
    counts: { "臺北市": 5506, "新北市": 445, "高雄市": 241, "其他縣市": 6 },
  },
  // 官方重新把既有從新完工拆出
  { from: 202610, source: "官方揭露" },
];

/** 回傳某年月 (YYYYMM) 所屬的揭露期間 */
export const legacyPeriodOf = (month: number, periods: readonly LegacyPeriod[] = LEGACY_PERIODS): LegacyPeriod => {
  const found = periods.findLast(period => period.from <= month);
  if (!found) throw new Error(`揭露期間表沒有涵蓋 ${month}`);
  return found;
};
