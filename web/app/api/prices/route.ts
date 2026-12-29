// 농산물유통정보(KAMIS) 부류별 일일 소매 시세를 여섯 부류 모두 받아 한 번에 돌려준다.
//   /api/prices              전국 평균, 전 품목
//   /api/prices?region=1101  서울
// 인증키는 서버 환경변수 KAMIS_KEY 에만 둔다. 코드와 응답에 넣지 않는다.
import type { NextRequest } from "next/server";
import { REGIONS } from "@/lib/prices";
import type { PriceApiBody, PriceApiRow } from "@/lib/types";

/** KAMIS 가 주는 한 줄에서 쓰는 칸 */
type KamisRow = { item_name: string; kind_name: string; rank: string; unit: string; day1: string; dpr1: string; day2: string; dpr2: string; dpr7?: string };

const CATS: Record<string, string> = { "100": "식량작물", "200": "채소류", "300": "특용작물", "400": "과일류", "500": "축산물", "600": "수산물" };
// 같은 품목에 등급이 여럿이면 이 순서로 먼저 값이 있는 등급을 대표로 삼는다. 영수증만으로는 등급을 알 수 없어서 가운데나 흔한 등급을 고른다
const RANK = ["상품", "1등급", "中", "M과", "L과"];
const CACHE_CONTROL = "public, s-maxage=1800, stale-while-revalidate=7200";
const isNum = (v: unknown) => /^[\d,]+$/.test(String(v ?? "")) && Number(String(v).replace(/,/g, "")) > 0;
/** 같은 서버 인스턴스 안에서 30분 동안 기억한다 */
const memo = new Map<string, { at: number; body: PriceApiBody }>();

async function category(key: string, cat: string, day: string, region: string): Promise<KamisRow[]> {
  const url =
    "https://www.kamis.or.kr/service/price/xml.do?action=dailyPriceByCategoryList&p_cert_key=" + encodeURIComponent(key) +
    "&p_cert_id=test&p_returntype=json&p_product_cls_code=01&p_convert_kg_yn=N&p_item_category_code=" + cat + "&p_regday=" + day + (region ? "&p_country_code=" + region : "");
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { "user-agent": "Mozilla/5.0 (barobis)" }, cache: "no-store" });
  if (!res.ok) throw new Error("KAMIS 응답 " + res.status);
  const j = (await res.json()) as { data?: { item?: KamisRow[] } | string[] };
  const items = j.data && !Array.isArray(j.data) ? j.data.item : null; // 조사가 없는 날은 data 가 ["001"] 로 온다
  return Array.isArray(items) ? items : [];
}

/** 한국 시각의 오늘에서 n일 전 날짜 */
const kstDay = (n: number) => new Date(Date.now() + 9 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);

async function fromKamis(key: string, region: string): Promise<PriceApiBody> {
  // 주말과 공휴일에는 조사가 없다. 값이 있는 가장 가까운 날을 식량작물로 먼저 찾는다
  let day = "", first: KamisRow[] = [];
  for (const from of [0, 4]) {
    // 나흘 치를 한꺼번에 물어 가장 가까운 날을 고른다. 없으면 그 앞 나흘
    const days = [0, 1, 2, 3].map((n) => kstDay(from + n));
    const got = await Promise.all(days.map((d) => category(key, "100", d, region).catch(() => [] as KamisRow[])));
    const i = got.findIndex((rows) => rows.some((x) => isNum(x.dpr1) || isNum(x.dpr2)));
    if (i >= 0) { day = days[i]; first = got[i]; break; }
  }
  if (!day) throw new Error("최근 여드레 안에 조사된 값이 없습니다.");
  const others = ["200", "300", "400", "500", "600"];
  const rest = await Promise.all(others.map((c) => category(key, c, day, region).catch(() => [] as KamisRow[])));
  const all: [string, KamisRow[]][] = [["100", first], ...others.map((c, i) => [c, rest[i]] as [string, KamisRow[]])];
  const groups = new Map<string, PriceApiRow[]>();
  for (const [cat, rows] of all)
    for (const x of rows) {
      const today = isNum(x.dpr1), v = today ? x.dpr1 : isNum(x.dpr2) ? x.dpr2 : null;
      if (!v) continue;
      const kind = String(x.kind_name).replace(/\(\d[^)]*\)$/, "").trim(), name = x.item_name + "/" + kind;
      const m = String(today ? x.day1 : x.day2).match(/(\d{1,2})\/(\d{1,2})/); // "당일 (12/24)" 에서 날짜를 꺼낸다
      let on = day;
      if (m) {
        on = day.slice(0, 4) + "-" + m[1].padStart(2, "0") + "-" + m[2].padStart(2, "0");
        if (on > day) on = Number(day.slice(0, 4)) - 1 + on.slice(4);
      }
      const list = groups.get(name) ?? [];
      list.push({ product_cls_code: "01", category_code: cat, category_name: CATS[cat], productName: name, item_name: x.item_name, kind_name: kind, rank: x.rank, unit: x.unit, dpr1: v, lastest_day: on, normal: isNum(x.dpr7) ? x.dpr7 : "" });
      groups.set(name, list);
    }
  const price: PriceApiRow[] = [];
  for (const rows of groups.values()) {
    const order = (r: PriceApiRow) => RANK.indexOf(r.rank ?? "") + 1 || 99;
    rows.sort((a, b) => order(a) - order(b));
    // 대표 등급은 이름 그대로, 나머지는 이름 뒤에 등급을 붙인다
    rows.forEach((r, i) => { if (i) r.productName += "(" + r.rank + ")"; price.push(r); });
  }
  if (price.length < 20) throw new Error("받은 품목이 너무 적습니다.");
  return { source: "KAMIS dailyPriceByCategoryList", day, region, region_name: region ? REGIONS[region] : "전국 평균", price };
}

/** 인증키가 없는 개발 환경에서는 이미 올려 둔 시세 함수에서 대신 받아 온다 */
async function fromFallback(base: string, region: string): Promise<PriceApiBody> {
  const res = await fetch(base + (region ? "?region=" + region : ""), { signal: AbortSignal.timeout(20000), cache: "no-store" });
  if (!res.ok) throw new Error("대신 받는 주소의 응답 " + res.status);
  const j = (await res.json()) as PriceApiBody;
  if (!Array.isArray(j.price)) throw new Error("대신 받는 주소의 응답에 시세가 없습니다.");
  return { source: j.source, day: j.day, region, region_name: region ? REGIONS[region] : "전국 평균", price: j.price };
}

export async function GET(request: NextRequest) {
  const region = (request.nextUrl.searchParams.get("region") ?? "").trim();
  if (region && !REGIONS[region]) return Response.json({ error: "모르는 지역 코드입니다.", regions: REGIONS }, { status: 400 });
  const hit = memo.get(region);
  if (hit && Date.now() - hit.at < 30 * 60e3) return Response.json(hit.body, { headers: { "cache-control": CACHE_CONTROL } });
  const key = process.env.KAMIS_KEY, fallback = process.env.PRICE_FALLBACK_URL;
  if (!key && !fallback) return Response.json({ error: "KAMIS_KEY 환경변수가 없습니다." }, { status: 503 });
  try {
    const body = key ? await fromKamis(key, region) : await fromFallback(fallback as string, region);
    memo.set(region, { at: Date.now(), body });
    return Response.json(body, { headers: { "cache-control": CACHE_CONTROL } });
  } catch (e) {
    console.error("시세 받기 실패:", e instanceof Error ? e.message : "알 수 없는 오류");
    // 바깥 서버의 오류 글에 주소가 섞일 수 있어 화면에는 내보내지 않는다. 주소에는 인증키가 들어 있다
    return Response.json({ error: "시세 서버에서 응답을 받지 못했습니다." }, { status: 502 });
  }
}
