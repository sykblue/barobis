// 영수증 이름을 시세 품목에 잇는 규칙의 시험.
// name_tests.tsv 는 마트 표기 방식을 흉내 내 직접 적은 이름이다. 실제 영수증에서 모은 이름이 아니다.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DATA, matcher } from "@/lib/data";
import { core, unitBase } from "@/lib/match";

const rows = readFileSync(fileURLToPath(new URL("./name_tests.tsv", import.meta.url)), "utf8")
  .split(/\r?\n/)
  .filter((l) => l && !l.startsWith("#"))
  .map((l) => l.split("\t") as [string, string?]);

describe("이름 잇기", () => {
  it("시험 이름이 충분히 있다", () => expect(rows.length).toBeGreaterThan(150));

  it.each(rows)("%s", (name, want = "") => {
    expect(matcher.match(name).item).toBe(want);
  });

  it("양과 원산지 표시를 걷어 낸다", () => {
    expect(core("깐마늘300G(국산)")).toBe(core("깐마늘 300g"));
  });

  it("한 글자 이름은 이름 전체가 같을 때만 맞춘다", () => {
    expect(matcher.match("무").item).toBe("무");
    expect(matcher.match("무선이어폰").item).toBe("");
  });
});

describe("양 바꾸기", () => {
  it("kg 을 g 으로 바꾼다", () => expect(matcher.amountOf("양파 1.5kg", "g")).toEqual({ amount: 1500, seen: "1.5kg" }));
  it("못 바꾸는 단위는 적힌 양만 돌려준다", () => expect(matcher.amountOf("대파 1단", "g")).toEqual({ amount: null, seen: "1단" }));
  it("낱개로 세는 품목은 양이 없으면 한 개로 본다", () => expect(matcher.amountOf("수박", "개")).toEqual({ amount: 1, seen: "" }));
  it("무게로 파는 품목은 양을 짐작하지 않는다", () => expect(matcher.amountOf("양파", "g").amount).toBeNull());
  it("g 를 9 로 잘못 읽은 끝자리를 단위로 본다", () => expect(matcher.amountOf("깐마늘 3009", "g")).toEqual({ amount: 300, seen: "300g" }));
});

describe("시세 단위", () => {
  it("1kg 은 1000 g", () => expect(unitBase("1kg")).toEqual({ per: 1000, u: "g" }));
  it("10개 는 10 개", () => expect(unitBase("10개")).toEqual({ per: 10, u: "개" }));
  it("모르는 단위는 null", () => expect(unitBase("1상자")).toBeNull());
});

describe("시세 찾기", () => {
  it("품목표의 품목은 받아 둔 시세에서 대부분 찾는다", () => {
    const names = Object.keys(DATA.items);
    const found = names.filter((n) => matcher.priceOf(n, DATA.snapshot));
    expect(found.length / names.length).toBeGreaterThan(0.9);
  });

  it("계란은 양이 적으면 10구 기준, 많으면 30구 기준으로 견준다", () => {
    expect(matcher.priceOf("계란", DATA.snapshot, 10)?.per).toBe(10);
    expect(matcher.priceOf("계란", DATA.snapshot, 30)?.per).toBe(30);
  });
});
