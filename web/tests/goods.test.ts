// 가격 비교 사이트의 검색 화면에서 낱개 최저가를 뽑는 규칙의 시험.
// 아래 화면은 실제 화면을 옮겨 온 것이 아니라 같은 모양으로 직접 적은 것이다.
import { describe, expect, it } from "vitest";
import { calc, makeFinder, why } from "@/lib/compare";
import { matcher } from "@/lib/data";
import { autoPick, meatQuery, overlap, parseEnuri, per100g, pickRelevant, sizeOf, toQuery, withoutSize } from "@/lib/goods";
import type { ReceiptItem } from "@/lib/types";

const list = {
  listCount: { total: 4 },
  items: [
    { type: "model", name: "가나음료  가나사이다 250ml", link: "/catalog/1", condiName: "30개", priceInfo: { price: 20150 }, purchaseOptions: [{ optionName: "30개", price: 20150 }, { optionName: "1개", price: 700 }, { optionName: "6개", price: 5870 }] },
    { type: "model", name: "가나음료 가나사이다 500ml", link: "/catalog/2", condiName: "20개", priceInfo: { price: 15000 }, purchaseOptions: [{ optionName: "20개", price: 15000 }, { optionName: "6개", price: 5400 }] },
    { type: "product", name: "어느 쇼핑몰의 사이다 {묶음}", link: "/p/3", priceInfo: { price: 9900 } },
    { type: "model", name: "품절된 사이다", link: "/catalog/4", isSoldOut: true, purchaseOptions: [{ optionName: "1개", price: 500 }] },
    { type: "model", name: "묶음 정보가 없는 사이다", link: "/catalog/5", condiName: "", priceInfo: { price: 800 }, purchaseOptions: [] },
  ],
};
// 실제 화면처럼 자료를 글자 토막 여러 개로 나눠 넣는다
const payload = `7f:["$","div",null,{"data":{"initProductList":${JSON.stringify(list)},"other":"} 따옴표 \\" 와 괄호"}}]`;
const half = Math.floor(payload.length / 2);
const html = `<html><body><script>self.__next_f.push([1,${JSON.stringify(payload.slice(0, half))}])</script><script>self.__next_f.push([1,${JSON.stringify(payload.slice(half))}])</script></body></html>`;

describe("온라인 낱개 최저가 뽑기", () => {
  it("낱개 값이 있으면 그 값, 없으면 가장 작은 묶음을 개수로 나눈 값을 쓴다", () => {
    expect(parseEnuri(html)).toEqual([
      { name: "가나음료 가나사이다 250ml", price: 700, pack: 1, url: "https://price.enuri.com/catalog/1" },
      { name: "가나음료 가나사이다 500ml", price: 900, pack: 6, url: "https://price.enuri.com/catalog/2" },
    ]);
  });

  it("화면 자료가 없으면 오류로 알리고, 결과만 없는 검색은 빈 목록으로 돌려준다", () => {
    expect(() => parseEnuri("<html><body>점검 중</body></html>")).toThrow();
    expect(parseEnuri('<script>self.__next_f.push([1,"결과 없음"])</script>')).toEqual([]);
  });

  it("검색어에서 기호를 빼고 40자까지만 쓴다", () => {
    expect(toQuery("  02* 칠성사이다(캔) 250ML  ")).toBe("02 칠성사이다 캔 250ML");
    expect(toQuery("가".repeat(60))).toHaveLength(40);
  });

  it("붙여 쓴 한글과 숫자를 띄운다", () => {
    expect(toQuery("갈배사이다제로1L")).toBe("갈배사이다제로 1L");
    expect(withoutSize("갈배사이다제로 1L")).toBe("갈배사이다제로");
    expect(withoutSize("피코크 마녀스프 350g")).toBe("피코크 마녀스프");
  });

  it("용량은 단위를 맞춰 견준다", () => {
    expect([sizeOf("사이다 1L"), sizeOf("사이다 1000ml"), sizeOf("스프 1.5kg"), sizeOf("새우깡")]).toEqual(["1000ml", "1000ml", "1500g", ""]);
  });

  it("이름이 겹치지 않는 엉뚱한 상품은 버리고, 용량이 같은 상품을 앞에 둔다", () => {
    const g = (name: string) => ({ name, price: 1000, pack: 1, url: name });
    const goods = [g("가나정유 엔진오일 5W30 1L"), g("해태음료 갈배 사이다 제로 355ml"), g("해태음료 갈배 사이다 제로 1L")];
    expect(overlap("갈배사이다제로 1L", goods[0].name)).toBe(0);
    expect(pickRelevant("갈배사이다제로 1L", goods).map((x) => x.name)).toEqual(["해태음료 갈배 사이다 제로 1L", "해태음료 갈배 사이다 제로 355ml"]);
    expect(pickRelevant("소 호주부채육전샤브", [g("장흥한우 구이 1호 1.3kg")])).toEqual([]);
    // 사람 대신 고를 때: 용량이 같으면 그 상품, 없으면 가장 가까운 용량의 값을 맞춰 셈하고, 너무 다르면 고르지 않는다
    expect(autoPick("가나 마녀스프 350g", [g("가나 마녀스프 500g"), g("가나 마녀스프 350g")])?.name).toBe("가나 마녀스프 350g");
    const near = autoPick("갈배사이다제로 1L", [{ ...g("갈배 사이다 제로 210ml"), price: 400 }, { ...g("갈배 사이다 제로 1.5L"), price: 4970 }]);
    expect([near?.price, near?.scaled]).toEqual([3310, "1500ml 상품 값을 1000ml로 맞춰 셈했어요"]);
    expect(autoPick("사이다 2L", [g("사이다 190ml"), g("사이다 과자 80g")])).toBeUndefined();
    expect(autoPick("새우깡", [g("가나제과 새우깡 90g")])?.name).toBe("가나제과 새우깡 90g");
  });
});

describe("무게로 파는 고기", () => {
  it("마트식 줄임 이름에서 원산지와 부위를 뽑는다", () => {
    expect([meatQuery("소 호주부채육전샤브"), meatQuery("한돈 삼겹살구이용"), meatQuery("차돌박이"), meatQuery("새우깡")]).toEqual(["호주산 부채살", "한돈 삼겹살", "차돌박이", ""]);
    expect([meatQuery("고기갈비만두"), meatQuery("안심 콩나물 300g")]).toEqual(["", ""]);
  });

  it("한 팩 값을 100g당 값으로 바꾸고, 무게를 적으면 그 무게만큼 견준다", () => {
    const [g] = per100g([{ name: "호주산 부채살 구이용 300g", price: 11570, pack: 1, url: "u" }, { name: "무게 없는 부채살", price: 9000, pack: 1, url: "v" }]);
    expect([g.price, g.per]).toEqual([3860, 100]);
    const find = makeFinder(matcher, {}, null, "");
    const beef: ReceiptItem = { id: "m", raw: "(소)호주부채육전샤브", match: "", amount: null, price: 17700, online: g };
    expect(why(beef, find)).toBe("무게를 g 단위로 적어 주세요. 온라인 최저가는 100g당 3,860원");
    const c = calc([{ ...beef, amount: 400 }], find);
    expect([c.used[0].label, c.used[0].avg, c.used[0].pct]).toEqual(["(소)호주부채육전샤브 400g", 15440, 15]);
  });
});

describe("온라인 최저가와 견주기", () => {
  const find = makeFinder(matcher, { "양파/양파": { unit: "1kg", price: 2000, day: "2026-12-24" } }, null, "");
  const soda: ReceiptItem = { id: "a", raw: "가나사이다 250ml", match: "", amount: 2, price: 1800, online: { name: "가나음료 가나사이다 250ml", price: 700, pack: 1, url: "u" } };

  it("낱개 최저가에 산 개수를 곱한 값과 견준다", () => {
    const c = calc([soda, { id: "b", raw: "양파 1kg", match: "양파", amount: 1000, price: 2000 }], find);
    expect(c.used.map((x) => [x.label, x.avg, x.pct, x.p === null])).toEqual([["가나사이다 250ml 2개", 1400, 29, true], ["양파 1kg", 2000, 0, false]]);
    expect([c.paid, c.avg]).toEqual([3800, 3400]);
  });

  it("상품을 고르지 않은 가공식품은 비교에서 빠진다", () => {
    const plain = { ...soda, online: undefined };
    expect(calc([plain], find).used).toHaveLength(0);
    expect(why(plain, find)).toBe("시세 자료가 없어 비교하지 않아요");
    expect(why({ ...soda, amount: 0 }, find)).toBe("개수를 적어 주세요");
  });
});
