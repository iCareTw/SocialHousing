import { describe, expect, test } from "vitest";
import { LEGACY_PERIODS, legacyPeriodOf } from "./legacyPeriods";

describe("既有社宅揭露期間表", () => {
  test("從最早的資料起就有涵蓋, 且依年月由舊到新排列", () => {
    expect(LEGACY_PERIODS[0]?.from).toBe(0);
    const froms = LEGACY_PERIODS.map(period => period.from);
    expect(froms).toEqual([...froms].sort((a, b) => a - b));
    expect(new Set(froms).size).toBe(froms.length);
  });

  test("年月落在下一段開始前一個月, 仍屬前一段", () => {
    expect(legacyPeriodOf(202302).source).toBe("往回套用");
    expect(legacyPeriodOf(202303).source).toBe("官方揭露");
    expect(legacyPeriodOf(202609).source).toBe("人工抄寫");
    expect(legacyPeriodOf(202610).source).toBe("官方揭露");
  });
});
