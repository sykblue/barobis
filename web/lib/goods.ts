// 가공식품의 온라인 최저가. 농산물 시세(KAMIS)에 없는 품목을 견줄 때 쓴다.
// 가격 비교 사이트 에누리의 검색 화면에서 읽는다. 그 사이트의 robots.txt 가 /search 수집을 허용하고 요청 사이 1초를 요구한다(2026-12-27 확인).
// 낱개 값만 쓴다. 검색 결과의 대표 가격은 30개 묶음 값인 경우가 많아 그대로 견주면 안 된다.

export type OnlineGood = {
  /** 상품 이름. "롯데칠성음료 칠성사이다 250ml" */
  name: string;
  /** 낱개 한 개의 온라인 최저가. 배송비는 빠져 있다 */
  price: number;
  /** 낱개 값을 어느 묶음에서 냈는지. 1 이면 낱개로 파는 값 그대로, 6 이면 6개 묶음 값을 6으로 나눈 것 */
  pack: number;
  url: string;
  /** 용량이 다른 상품의 값을 용량에 맞춰 셈했을 때의 설명 */
  scaled?: string;
  /** 무게로 파는 고기일 때. price 가 몇 g 의 값인지. 100 이면 100g당 값이다 */
  per?: number;
};

type RawOption = { optionName?: string; price?: number };
type RawItem = { type?: string; name?: string; link?: string; isSoldOut?: boolean; condiName?: string; priceInfo?: { price?: number }; purchaseOptions?: RawOption[] };

const SITE = "https://price.enuri.com";
const count = (s: unknown) => { const m = String(s ?? "").match(/^(\d+)개$/); return m ? Number(m[1]) : 0; };

/** 글자 안에서 { 로 시작하는 JSON 덩어리 하나를 잘라 낸다. 따옴표 안의 괄호는 세지 않는다 */
function sliceObject(text: string, from: number): string {
  let depth = 0, inString = false;
  for (let i = from; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return text.slice(from, i + 1);
  }
  throw new Error("상품 목록의 끝을 찾지 못했다");
}

/** 검색 화면의 HTML 에서 상품과 낱개 최저가를 뽑는다. 화면 모양이 바뀌면 여기서 오류가 난다 */
export function parseEnuri(html: string): OnlineGood[] {
  // 화면 자료는 self.__next_f.push([1,"..."]) 꼴의 글자 여러 토막으로 들어 있다
  const chunks = html.match(/self\.__next_f\.push\(\[1,"(?:[^"\\]|\\.)*"\]\)/g) ?? [];
  const text = chunks.map((c) => JSON.parse(c.slice(c.indexOf('"'), c.lastIndexOf('"') + 1)) as string).join("");
  const at = text.indexOf('"initProductList":');
  // 결과가 하나도 없는 검색은 상품 목록 없이 온다. 화면 자료 자체가 없을 때만 모양이 바뀐 것으로 본다
  if (at < 0) { if (chunks.length) return []; throw new Error("검색 화면에서 화면 자료를 찾지 못했다"); }
  const list = JSON.parse(sliceObject(text, text.indexOf("{", at))) as { items?: RawItem[] };
  const out: OnlineGood[] = [];
  for (const it of list.items ?? []) {
    // 여러 쇼핑몰 값을 모은 상품(model)만 쓴다. 한 쇼핑몰의 낱개 등록 상품은 묶음 수를 알 수 없다
    if (it.type !== "model" || !it.name || !it.link || it.isSoldOut) continue;
    const options = (it.purchaseOptions ?? []).map((o) => ({ n: count(o.optionName), price: Number(o.price) })).filter((o) => o.n > 0 && o.price > 0);
    if (!options.length && count(it.condiName) > 0 && Number(it.priceInfo?.price) > 0) options.push({ n: count(it.condiName), price: Number(it.priceInfo?.price) });
    if (!options.length) continue;
    // 낱개로 파는 값이 있으면 그 값, 없으면 가장 작은 묶음을 개수로 나눈 값
    const best = options.sort((a, b) => a.n - b.n)[0];
    out.push({ name: it.name.replace(/\s+/g, " ").trim(), price: Math.round(best.price / best.n), pack: best.n, url: SITE + it.link });
  }
  return out;
}

const SIZE = /(\d+(?:\.\d+)?)\s*(ml|l|kg|g)(?![a-z])/i;

/** 영수증에 적힌 이름을 검색어로 다듬는다. 기호를 빼고, 붙여 쓴 한글과 숫자를 띄우고, 40자까지만 쓴다. 갈배사이다제로1L → 갈배사이다제로 1L */
export const toQuery = (name: string) =>
  name.replace(/[^0-9A-Za-z가-힣.\s]/g, " ").replace(/([가-힣])(\d)/g, "$1 $2").replace(/\s+/g, " ").trim().slice(0, 40);

/** 검색어에서 용량을 뺀다. 같은 용량의 상품이 없을 때 이름만으로 다시 찾는 데 쓴다 */
export const withoutSize = (query: string) => query.replace(new RegExp(SIZE.source, "gi"), " ").replace(/\s+/g, " ").trim();

/** 용량을 ml 나 g 로 맞춰 돌려준다. 1L 과 1000ml 를 같은 것으로 본다. 없으면 빈 글자 */
export function sizeOf(text: string): string {
  const m = text.match(SIZE);
  if (!m) return "";
  const n = parseFloat(m[1]), u = m[2].toLowerCase();
  return u === "l" ? `${n * 1000}ml` : u === "kg" ? `${n * 1000}g` : `${n}${u}`;
}

/** 검색어의 한글이 상품 이름에 얼마나 들어 있는지. 두 글자씩 끊어 겹치는 비율이다 */
export function overlap(query: string, name: string): number {
  const q = withoutSize(query).replace(/[^가-힣]/g, ""), n = name.replace(/\s/g, "");
  if (q.length < 2) return 0;
  let hit = 0;
  for (let i = 0; i < q.length - 1; i++) if (n.includes(q.slice(i, i + 2))) hit++;
  return hit / (q.length - 1);
}

/** 검색 사이트는 맞는 상품이 없으면 엉뚱한 상품을 대신 보여 준다. 이름이 절반 넘게 겹치는 것만 남기고, 용량이 같은 것을 앞에 둔다 */
export function pickRelevant(query: string, goods: OnlineGood[]): OnlineGood[] {
  const size = sizeOf(query);
  return goods
    .filter((g) => overlap(query, g.name) >= 0.6)
    .map((g, i) => ({ g, i, same: size !== "" && sizeOf(g.name) === size }))
    .sort((a, b) => Number(b.same) - Number(a.same) || a.i - b.i)
    .map((x) => x.g);
}

// 마트 영수증은 고기 이름을 줄여 적는다. (소)호주부채육전샤브 는 호주산 부채살이다. 부위와 원산지만 뽑아 다시 찾는다
const CUTS: [RegExp, string][] = [
  [/부채/, "부채살"], [/차돌/, "차돌박이"], [/우삼겹/, "우삼겹"], [/삼겹/, "삼겹살"], [/목살|목심/, "목심"], [/앞다리/, "앞다리살"], [/뒷다리/, "뒷다리살"],
  [/항정/, "항정살"], [/살치/, "살치살"], [/토시/, "토시살"], [/안창/, "안창살"], [/치마/, "치마살"], [/업진/, "업진살"], [/채끝/, "채끝"], [/등심/, "등심"], [/안심/, "안심"],
  [/갈비/, "갈비"], [/양지/, "양지"], [/사태/, "사태"], [/설도/, "설도"], [/우둔/, "우둔"], [/닭가슴/, "닭가슴살"], [/닭다리/, "닭다리살"],
];
const ORIGINS: [RegExp, string][] = [[/호주/, "호주산"], [/미국/, "미국산"], [/캐나다/, "캐나다산"], [/한우/, "한우"], [/한돈/, "한돈"], [/국내산|국산/, "국내산"]];

/** 고기 이름이면 "호주산 부채살"처럼 원산지와 부위로 줄인 검색어를 돌려준다. 아니면 빈 글자 */
export function meatQuery(query: string): string {
  // 갈비만두, 안심 콩나물처럼 부위 이름이 들어간 가공식품과 채소는 고기로 보지 않는다
  if (/만두|탕|찜|양념|소스|맛|라면|과자|칩|볶음|햄|소시지|육포|죽|콩나물|두부|우유|계란|김치/.test(query)) return "";
  const cut = CUTS.find(([re]) => re.test(query));
  if (!cut) return "";
  const origin = ORIGINS.find(([re]) => re.test(query));
  return (origin ? origin[1] + " " : "") + cut[1];
}

/** 무게로 파는 고기는 한 팩 값을 그대로 견줄 수 없다. 100g당 값으로 바꾼다. 무게가 적히지 않은 상품은 버린다 */
export function per100g(goods: OnlineGood[]): OnlineGood[] {
  const out: OnlineGood[] = [];
  for (const g of goods) {
    const s = sizeOf(g.name);
    if (!s.endsWith("g")) continue;
    out.push({ ...g, price: Math.round((g.price / parseFloat(s)) * 10) * 10, per: 100, scaled: `${s} 한 팩 값을 100g당으로 바꿨어요` });
  }
  return out;
}

/** 영수증을 읽은 뒤 사람 대신 고르는 상품.
 * 용량이 같은 상품이 있으면 그것을 쓴다. 없으면 용량이 가장 가까운 상품의 값을 용량에 맞춰 셈하고 그렇게 적는다(네 배 넘게 차이 나면 쓰지 않는다).
 * 검색어에 용량이 없으면 첫 결과를 쓴다. */
export function autoPick(query: string, goods: OnlineGood[]): OnlineGood | undefined {
  const want = sizeOf(query);
  if (!want) return goods[0];
  const same = goods.find((g) => sizeOf(g.name) === want);
  if (same) return same;
  const unit = want.replace(/[\d.]/g, ""), n = parseFloat(want);
  let best: OnlineGood | undefined, gap = Math.log(4);
  for (const g of goods) {
    const s = sizeOf(g.name);
    if (!s || s.replace(/[\d.]/g, "") !== unit) continue;
    const d = Math.abs(Math.log(parseFloat(s) / n));
    if (d <= gap) { gap = d; best = { ...g, price: Math.round((g.price * n) / parseFloat(s) / 10) * 10, scaled: `${s} 상품 값을 ${want}로 맞춰 셈했어요` }; }
  }
  return best;
}

/** 같은 주소의 서버에 물어 온라인 최저가 후보를 받는다 */
export async function searchGoods(query: string): Promise<OnlineGood[]> {
  const res = await fetch("/api/goods?q=" + encodeURIComponent(query), { signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`온라인 최저가 응답 ${res.status}`);
  return ((await res.json()) as { goods: OnlineGood[] }).goods;
}
