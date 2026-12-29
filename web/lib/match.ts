// 영수증 이름을 시세 품목에 잇고, 이름에 적힌 양을 시세 단위로 바꾼다.
// 화면과 시험(tests/match.test.ts)이 같은 파일을 쓴다.
import type { BaroData, MatchHow, PriceMap, PriceRow, UnitBase } from "./types";

const UNIT = "(?:kg|g|ml|l|개|입|통|단|포기|송이|봉|팩|묶음|망|박스|구|마리|미|과|알|줄|손|장|매)";

/** 이름에서 양, 원산지 표시, 기호를 걷어 낸다. 깐마늘 300g 과 깐마늘300G(국산) 이 같은 이름이 되게 한다 */
export function core(name: string): string {
  let s = String(name).toLowerCase();
  s = s.replace(/\(.*?\)|\[.*?\]/g, "");
  s = s.replace(new RegExp("\\d+(?:\\.\\d+)?\\s*" + UNIT, "g"), "");
  s = s.replace(/국산|국내산|수입|행사|특가|gap|친환경|유기농|무농약/g, "");
  return s.replace(/[^0-9a-z가-힣]/g, "");
}

function bigrams(s: string): Set<string> {
  const o = new Set<string>();
  for (let i = 0; i < s.length - 1; i++) o.add(s.slice(i, i + 2));
  if (!o.size) o.add(s);
  return o;
}

function lcs(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i][j] = a[i - 1] === b[j - 1] ? d[i - 1][j - 1] + 1 : Math.max(d[i - 1][j], d[i][j - 1]);
  return d[a.length][b.length];
}

/** 두 글자씩 끊어 겹치는 정도와, 글자 순서대로 겹치는 정도 가운데 큰 쪽을 쓴다 */
export function similar(a: string, b: string): number {
  const x = bigrams(a), y = bigrams(b);
  let n = 0;
  x.forEach((v) => { if (y.has(v)) n++; });
  return Math.max((2 * n) / (x.size + y.size), (2 * lcs(a, b)) / (a.length + b.length));
}

export type MatchResult = { item: string; how: MatchHow };
export type PriceOf = PriceRow & UnitBase & { src: string };
export type AmountOf = { amount: number | null; seen: string };

/** 영수증에 등급이나 원산지가 적혀 있으면 그 등급의 줄을 먼저 찾는다. 한우1+등심, 호주산 갈비 */
const HINT: [RegExp, string][] = [[/1\s*\+\s*\+|투뿔|투플/, "(1++등급)"], [/1\s*\+|원뿔|원플/, "(1+등급)"], [/호주/, "(호주산)"]];

/** 영수증에 적힌 단위를 시세 단위로 바꾸는 표. 시세가 g 기준이면 kg 은 1000 을 곱한다 */
const TO: Record<string, Record<string, number>> = {
  g: { g: 1, kg: 1000 },
  ml: { ml: 1, l: 1000 },
  개: { 개: 1, 입: 1, 과: 1, 알: 1, 통: 1 },
  포기: { 포기: 1, 통: 1 },
  구: { 구: 1, 입: 1, 알: 1, 개: 1 },
  마리: { 마리: 1, 미: 1 },
  손: { 손: 1 },
  장: { 장: 1, 매: 1 },
};

/** KAMIS 단위 글자를 { per, u } 로. 1kg 은 1000 g, 10개 는 10 개 */
export function unitBase(unit: string): UnitBase | null {
  const m = String(unit).trim().match(/^(\d+(?:\.\d+)?)\s*(kg|g|L|ml|개|포기|구|마리|손|장)$/i);
  if (!m) return null;
  const n = parseFloat(m[1]), u = m[2].toLowerCase();
  return u === "kg" ? { per: n * 1000, u: "g" } : u === "l" ? { per: n * 1000, u: "ml" } : { per: n, u };
}

export function createMatcher(data: Pick<BaroData, "items" | "block">) {
  const pairs: [string, string][] = [];
  for (const [item, it] of Object.entries(data.items)) for (const a of it.alias) pairs.push([a, item]);

  function match(name: string): MatchResult {
    const key = core(name);
    if (!key) return { item: "", how: "못 맞춤" };
    let best: [string, string][] = [], len = 0;
    for (const [a, item] of pairs) {
      // 한 글자 이름(무, 배, 쌀, 귤)은 다른 낱말 속에 흔히 들어 있어서 이름 전체가 같을 때만 맞춘다
      if (a.length === 1 ? key !== a : !key.includes(a)) continue;
      if (a.length > len) { best = [[a, item]]; len = a.length; } else if (a.length === len) best.push([a, item]);
    }
    // 걸러 낼 낱말은 품목 이름을 뺀 나머지에서 찾는다. 오이맛고추의 맛, 설향딸기의 향 때문에 걸러지지 않게 한다
    const blocked = (item: string): boolean => {
      let rest = key;
      if (item) [...data.items[item].alias].sort((a, b) => b.length - a.length).forEach((a) => { rest = rest.split(a).join(" "); });
      const names = item ? data.items[item].alias : [];
      // 마늘쫑, 흑마늘처럼 품목 이름을 품은 낱말은 이름 전체에서 찾는다
      return data.block.some((b) => rest.includes(b) || (key.includes(b) && names.some((n) => b !== n && b.includes(n))));
    };
    if (best.length) {
      if (new Set(best.map((b) => b[1])).size > 1) return { item: "", how: "여러 품목에 걸림" };
      return blocked(best[0][1]) ? { item: "", how: "가공식품으로 보임" } : { item: best[0][1], how: "이름에 들어 있음" };
    }
    if (blocked("") || key.length < 3) return { item: "", how: "못 맞춤" };
    // 글자 읽기가 한두 글자 틀린 경우
    let item = "", score = 0;
    for (const [a, it] of pairs) if (a.length >= 3) { const s = similar(key, a); if (s > score) { score = s; item = it; } }
    return score >= 0.65 ? { item, how: "비슷한 이름" } : { item: "", how: "못 맞춤" };
  }

  /** 시세 목록에서 품목의 평균 가격을 찾는다. amount 는 계란처럼 양에 따라 기준 품목이 달라질 때 쓴다 */
  function priceOf(item: string, prices: PriceMap, amount?: number | null, raw?: string): PriceOf | null {
    const it = data.items[item];
    if (!it) return null;
    const names = Object.keys(prices);
    let ks = it.k;
    if (it.pick && amount != null && amount > 0 && amount <= it.pick.upTo) ks = [it.pick.k].concat(it.k);
    const hint = raw ? (HINT.find((h) => h[0].test(raw)) ?? [])[1] : "";
    for (const k of ks) {
      const name = (hint && names.find((n) => n.startsWith(k) && n.endsWith(hint))) || names.find((n) => n.startsWith(k));
      const b = name ? unitBase(prices[name].unit) : null;
      if (name && b) return { src: name, unit: prices[name].unit, price: prices[name].price, day: prices[name].day, per: b.per, u: b.u };
    }
    return null;
  }

  /** 영수증 이름에 적힌 양을 시세 단위 u 로 바꾼다. 못 바꾸면 { amount: null, seen: "1단" } 처럼 이름에 적힌 양을 돌려준다 */
  function amountOf(name: string, u: string): AmountOf {
    const s = String(name).replace(/\s/g, "").toLowerCase();
    const found = [...s.matchAll(new RegExp("(\\d+(?:\\.\\d+)?)(" + UNIT.slice(3, -1) + ")", "g"))].map((m) => [parseFloat(m[1]), m[2]] as [number, string]);
    const table = TO[u] ?? {};
    for (const [v, unit] of found) if (table[unit]) return { amount: +(v * table[unit]).toFixed(3), seen: v + unit };
    if (!found.length && u === "g") {
      // 글자 읽기에서 g 를 6 이나 9 로 잘못 읽는 일이 잦다. 무게로 파는 품목이면 끝자리를 단위로 본다
      const g = s.match(/(\d{2,4})[69]$/);
      if (g) return { amount: parseFloat(g[1]), seen: g[1] + "g" };
    }
    // 낱개로 세는 품목은 양이 안 적혀 있으면 한 개로 본다. 무게로 파는 품목은 짐작하지 않는다
    if (!found.length && (u === "개" || u === "포기" || u === "마리" || u === "손")) return { amount: 1, seen: "" };
    return { amount: null, seen: found.length ? found[0][0] + found[0][1] : "" };
  }

  return { match, priceOf, amountOf };
}

export type Matcher = ReturnType<typeof createMatcher>;
