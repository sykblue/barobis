// 낸 값과 평균을 견주는 셈, 시세 응답 바꾸기, 화면 글자의 시험. 시세는 시험 안에서 정한 값을 쓴다
import { describe, expect, it } from "vitest";
import { calc, fillAmount, makeFinder, ready, totalText, why } from "@/lib/compare";
import { matcher } from "@/lib/data";
import { diffSegments } from "@/lib/diff";
import { day, qty, sign, srcName, tone } from "@/lib/format";
import { latestDay, toPrices } from "@/lib/prices";
import type { PriceMap, ReceiptItem } from "@/lib/types";

const national: PriceMap = {
  "양파/양파": { unit: "1kg", price: 2000, day: "2026-12-24" },
  "사과/후지": { unit: "10개", price: 30000, day: "2026-12-24" },
  "파/대파": { unit: "1kg", price: 3000, day: "2026-12-23" },
};
const seoul: PriceMap = { "양파/양파": { unit: "1kg", price: 2500, day: "2026-12-24" } };
const item = (part: Partial<ReceiptItem>): ReceiptItem => ({ id: "t", raw: "", match: "", amount: 1, price: 0, ...part });

describe("비교 셈", () => {
  const find = makeFinder(matcher, national, null, "");

  it("양에 맞춰 평균을 내고 차이를 퍼센트로 낸다", () => {
    const c = calc([item({ match: "양파", amount: 1500, price: 3300 }), item({ match: "사과", amount: 5, price: 12000 })], find);
    expect(c.used.map((x) => [Math.round(x.avg), x.pct])).toEqual([[3000, 10], [15000, -20]]);
    expect([c.paid, c.avg, c.pct]).toEqual([15300, 18000, -15]);
    expect(totalText(c)).toBe("2,700원 덜 냈어요 -15%");
  });

  it("양이나 가격이 없는 줄은 셈에서 빠지고 까닭을 적는다", () => {
    const noAmount = item({ raw: "대파 1단", match: "대파", amount: null, price: 2480 });
    expect(ready(noAmount, find)).toBe(false);
    expect(why(noAmount, find)).toBe("양을 g 단위로 적어 주세요");
    expect(why(item({ raw: "새우깡" }), find)).toBe("시세 자료가 없어 비교하지 않아요");
    expect(why(item({}), find)).toBe("품목을 골라 주세요");
    expect(why(item({ match: "양파", amount: 500 }), find)).toBe("가격을 적어 주세요");
    expect(calc([noAmount], find).used).toHaveLength(0);
  });

  it("낸 값과 평균이 같으면 같다고 적는다", () => {
    expect(totalText(calc([item({ match: "양파", amount: 1000, price: 2000 })], find))).toBe("평균과 같아요");
  });

  it("이름에 적힌 양을 시세 단위로 바꿔 넣는다", () => {
    expect(fillAmount(item({ raw: "양파 1.5kg", match: "양파" }), matcher, find).amount).toBe(1500);
    expect(fillAmount(item({ raw: "양파 1.5kg", match: "양파", qty: 2 }), matcher, find).amount).toBe(3000);
    expect(fillAmount(item({ raw: "대파 1단", match: "대파" }), matcher, find)).toMatchObject({ amount: null, seen: "1단" });
  });
});

describe("지역 시세", () => {
  const find = makeFinder(matcher, national, seoul, "서울");

  it("고른 지역에 값이 있으면 그 값으로 견준다", () => {
    expect(find({ match: "양파", raw: "", amount: 1000 })).toMatchObject({ price: 2500, where: "서울" });
  });

  it("그 지역에 값이 없는 품목은 전국 평균으로 견주고 그렇게 적는다", () => {
    expect(find({ match: "사과", raw: "", amount: 5 })).toMatchObject({ price: 30000, where: "전국" });
  });
});

describe("시세 응답 바꾸기", () => {
  const body = {
    price: [
      { product_cls_code: "01", productName: "양파/양파", unit: "1kg", dpr1: "2,000", lastest_day: "2026-12-24" },
      { product_cls_code: "01", productName: "양파/양파", unit: "1kg", dpr1: "9,999", lastest_day: "2026-12-24" },
      { product_cls_code: "02", productName: "쌀/20kg", unit: "20kg", dpr1: "60,000", lastest_day: "2026-12-24" },
      { product_cls_code: "01", productName: "배추/월동", unit: "1포기", dpr1: "-", dpr2: "4,500", lastest_day: "2026-12-23" },
      { product_cls_code: "01", productName: "모르는/단위", unit: "1상자", dpr1: "1,000", lastest_day: "2026-12-24" },
    ],
  };

  it("소매 값이고 단위를 셈할 수 있는 줄만, 같은 이름은 첫 줄만 남긴다", () => {
    const got = toPrices(body);
    expect(Object.keys(got)).toEqual(["양파/양파", "배추/월동"]);
    expect(got["양파/양파"].price).toBe(2000);
    expect(got["배추/월동"].price).toBe(4500);
    expect(latestDay(got)).toBe("2026-12-24");
  });
});

describe("화면 글자", () => {
  it("날짜만 있는 글자는 시간대와 상관없이 같은 날로 적는다", () => expect(day("2026-12-25")).toBe("12월 25일"));
  it("1000g 이상은 kg 으로 적는다", () => expect([qty(1500, "g"), qty(300, "g"), qty(5, "개")]).toEqual(["1.5kg", "300g", "5개"]));
  it("부호와 색 이름", () => expect([sign(10), sign(-3), sign(0), tone(10), tone(-3), tone(0)]).toEqual(["+10%", "-3%", "0%", "up", "down", ""]));
  it("시세 품목 이름", () => expect([srcName("양파/양파"), srcName("사과/후지")]).toEqual(["양파", "사과 후지"]));
  it("다르게 읽은 글자만 가려낸다", () => {
    expect(diffSegments("가나다마트시험점", "가나다마트 시험점").some((s) => s.mark)).toBe(false);
    expect(diffSegments("깐마늘 300g", "깐마늘 3009")).toEqual([{ text: "깐마늘 300", mark: false }, { text: "g", mark: true }]);
  });
});
