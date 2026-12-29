// 읽은 글자 줄에서 품목과 가격을 뽑는 규칙의 시험
import { describe, expect, it } from "vitest";
import { groupLines, parseItems } from "@/lib/parse";

const lines = (...texts: string[]) => texts.map((text) => ({ text, score: 0.95 }));

describe("품목 뽑기", () => {
  it("이름과 가격이 한 줄인 영수증", () => {
    const got = parseItems(lines("바로마트 연남점", "깐마늘 300g  3,980", "대파 1단  2,680", "합계  6,660", "카드  6,660"));
    expect(got.map((x) => [x.raw, x.price])).toEqual([["깐마늘 300g", 3980], ["대파 1단", 2680]]);
  });

  it("이름 아랫줄에 숫자가 오는 영수증", () => {
    const got = parseItems(lines("001 양파 1.5kg", "4,200  1  4,200", "002 사과 5입", "9,900  1  9,900"));
    expect(got.map((x) => [x.raw, x.price, x.qty])).toEqual([["양파 1.5kg", 4200, 1], ["사과 5입", 9900, 1]]);
  });

  it("단가 × 수량 = 금액이면 금액과 수량으로 본다", () => {
    const [it0] = parseItems(lines("대파 1단  2,680  2  5,360"));
    expect([it0.price, it0.qty]).toEqual([5360, 2]);
  });

  it("할인 줄은 바로 앞 품목에서 뺀다", () => {
    const [it0] = parseItems(lines("사과 5입  9,900", "행사 -1,000"));
    expect([it0.price, it0.discount]).toEqual([8900, 1000]);
  });

  it("합계 줄부터는 품목으로 보지 않는다", () => {
    const got = parseItems(lines("감자 1kg  3,300", "합 계  3,300", "거스름돈  1,700", "당근 500g  2,150"));
    expect(got).toHaveLength(1);
  });

  it("글자 사이를 벌려 찍은 결제 낱말도 걸러 낸다", () => {
    expect(parseItems(lines("면 세 물 품  12,000", "부 가 세  1,200"))).toHaveLength(0);
  });

  it("이름표와 값 꼴의 줄은 품목이 아니다", () => {
    expect(parseItems(lines("Tel: 042-123-4567", "승인번호: 12345678"))).toHaveLength(0);
  });

  it("가격만 읽은 줄은 이름을 비워 넘긴다", () => {
    const got = parseItems(lines("3,980"));
    expect(got).toEqual([{ raw: "", price: 3980, qty: 1, score: 0 }]);
  });
});

describe("줄 묶기", () => {
  it("같은 높이의 이름과 가격을 한 줄로 묶는다", () => {
    const got = groupLines([
      { x: 300, y: 100, h: 30, text: "3,980", score: 0.9 },
      { x: 20, y: 102, h: 30, text: "깐마늘 300g", score: 0.8 },
      { x: 20, y: 150, h: 30, text: "대파 1단", score: 0.9 },
    ]);
    expect(got).toEqual([{ text: "깐마늘 300g  3,980", score: 0.8 }, { text: "대파 1단", score: 0.9 }]);
  });
});
