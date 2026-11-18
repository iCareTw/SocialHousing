import { GOVERNMENTS, PROGRESSES, REGIONS, type HousingRow } from "./housingRows";
import { isLegacyRegion, legacyPeriodOf } from "./legacyPeriods";

/** 圖表分組方式：總計a, 中央地方g, 主體s, 進度p */
export type Category = "a" | "g" | "s" | "p";

/** 勾選狀態，1 為勾選、0 為未勾選；順序與 housingRows 的分類清單一致 */
export type CheckedList = readonly number[];

/** 圖表的一個月份：t 為年月，其餘鍵為各分組的戶數 */
export type ChartPoint = { t: string } & Record<string, number | string>;

const monthOf = (item: HousingRow): number => parseInt(item.t);

/*
  回傳像是年度 v 的加總, example:
  {'201703': 100, '201704': 200}
*/
const monthlyTotalCalculate = (data: readonly HousingRow[]): Record<string, number> => {
  return data.reduce<Record<string, number>>((acc, item) => {
    acc[item.t] = (acc[item.t] ?? 0) + item.v;
    return acc;
  }, {});
};


/* 既有社宅調整
  官方在不同期間揭露既有的方式不同，各期間怎麼補值記在 legacyPeriods.ts 的揭露期間表。
  只調整 地方 的 既有 / 新完工，且只限有既有社宅的縣市。
*/
const adjustLegacy = (data: readonly HousingRow[], gonnaAdjust: boolean): readonly HousingRow[] => {
  if (!gonnaAdjust) return data; // 不調整, 直接返回原始值
  const monthlyTotal = monthlyTotalCalculate(data);

  return data.map(item => {
    if (monthlyTotal[item.t] === 0) return item; // 缺資料月份不處理
    if (item.g !== "地方" || !isLegacyRegion(item.r)) return item;

    const period = legacyPeriodOf(monthOf(item));
    if (period.source === "官方揭露") return item;

    const count = period.counts[item.r];
    if (item.c === "既有") return { ...item, v: item.v + count };
    if (item.c === "新完工" && period.finishedIncludesLegacy) return { ...item, v: item.v - count };
    return item;
  });
};


/* 世大運社宅調整邏輯
  此為特殊處理, 因林口世大運社會住宅屬於 內政部委託台北市政府興建
  https://pip.moi.gov.tw/V3/F/SCRF0401.aspx
  https://pip.moi.gov.tw/Upload/File/SocialHousing/社會住宅興辦計畫彙整表之執行進度-1070321(上網用).pdf
  20180831 完工
  201809 以前, 揭露資訊為 3408 戶 (當時列為新北市政府)
  201810 以後, 揭露資訊減少為 2907 戶 (當時列為新北市政府) (原因不明)
  202004 以後, 開始區分地方及中央, 完工歸屬到 新北市 中央
*/
const adjUniversiade2017 = (data: readonly HousingRow[], gonnaAdjust2017: boolean): readonly HousingRow[] => {
  if (!gonnaAdjust2017) return data; // 不調整, 直接返回原始值
  const monthlyTotal = monthlyTotalCalculate(data);

  return data.map(item => {
    if (monthlyTotal[item.t] === 0) return { ...item }; // 缺資料月份不處理，返回拷貝

    const timeInt = monthOf(item);
    const newItem = { ...item };

    if (item.c === "興建中" && timeInt < 201809) {
      if (item.r === "臺北市" && item.g === "地方") {
        newItem.v += 3408;
      } else if (item.r === "新北市" && item.g === "地方") {
        newItem.v = Math.max(0, item.v - 3408);
      }
    } else if (item.c === "新完工" && timeInt >= 201809 && timeInt < 202004) {
      // 201810起數量變為2907
      const adjustmentValue = timeInt >= 201810 ? 2907 : 3408;
      if (item.r === "臺北市" && item.g === "地方") {
        newItem.v += adjustmentValue;
      } else if (item.r === "新北市" && item.g === "地方") {
        newItem.v = Math.max(0, item.v - adjustmentValue);
      }
    } else if (item.c === "新完工" && timeInt >= 202004) {
      if (item.r === "臺北市" && item.g === "地方") {
        newItem.v += 2907;
      } else if (item.r === "新北市" && item.g === "中央") {
        newItem.v = Math.max(0, item.v - 2907);
      }
    }

    return newItem;
  });
};


const pickChecked = <T>(list: readonly T[], checked: CheckedList): T[] =>
  list.filter((_, index) => checked[index] === 1);

export const aggregateData = (
  data: readonly HousingRow[],
  category: Category,
  checkedProgress: CheckedList,
  checkedRegion: CheckedList,
  checkedGov: CheckedList,
  universiade2017: boolean,
  checkAdjustLegacy: boolean,
): ChartPoint[] => {
  const ymRange = new Set(data.map(item => item.t));

  const filteredRegion: readonly string[] = pickChecked(REGIONS, checkedRegion);
  const filteredGov: readonly string[] = pickChecked(GOVERNMENTS, checkedGov);
  const filteredProgress: readonly string[] = pickChecked(PROGRESSES, checkedProgress);

  let adjusted = adjUniversiade2017(data, universiade2017);
  adjusted = adjustLegacy(adjusted, checkAdjustLegacy);

  return diagramProcessedData(
    category,
    ymRange,
    adjusted,
    filteredProgress,
    filteredRegion,
    filteredGov
  );
};


const GROUP_KEY = { p: "c", s: "r", g: "g", a: "t" } as const satisfies Record<Category, keyof HousingRow>;

const diagramProcessedData = (
  category: Category,
  ymRange: Set<string>,
  data: readonly HousingRow[],
  filteredProgress: readonly string[],
  filteredRegion: readonly string[],
  filteredGov: readonly string[]
): ChartPoint[] => {
  let result: ChartPoint[] = [];

  const itemKey = GROUP_KEY[category];

  for (const ym of ymRange.values()) {
    const rows = data.filter(item => item.t === ym);

    const categorySet = itemKey === "t"
      ? new Set(["t"])
      : new Set(rows.map(item => item[itemKey]));
    const tmp: ChartPoint = { t: ym };

    for (const cat of categorySet.values()) {
      const { kk, vv } =
        cat === "t" ? { kk: "a", vv: ym } : { kk: cat, vv: cat };

      tmp[kk] = rows
        .filter(item => item[itemKey] === vv)
        .filter(
          item =>
            filteredProgress.includes(item.c) &&
            filteredRegion.includes(item.r) &&
            filteredGov.includes(item.g)
        )
        .reduce((accu, curr) => accu + curr.v, 0);
    }
    result.push(tmp);
  }

  // 當期合計
  if (category === "a") {
    result = result.map(item => {
      const { a, ...rest } = item;
      return { ...rest, 合計: a } as ChartPoint;
    });
  }

  return result;
};
