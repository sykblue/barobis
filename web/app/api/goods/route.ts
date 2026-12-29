// 가공식품의 온라인 낱개 최저가를 찾아 준다.
//   /api/goods?q=칠성사이다 250ml
// 가격 비교 사이트 에누리의 검색 화면을 읽는다. 그 사이트가 정해 둔 규칙을 지킨다.
//   robots.txt 가 /search 를 허용하고 /api 는 막는다. 화면만 읽고 그쪽 API 는 부르지 않는다.
//   요청 사이를 1초 넘게 띄운다(Crawl-delay: 1). 같은 검색어는 여섯 시간 동안 다시 묻지 않는다.
//   사용자가 버튼을 눌렀을 때만 부른다. 영수증을 읽을 때 자동으로 부르지 않는다.
import type { NextRequest } from "next/server";
import { meatQuery, parseEnuri, per100g, pickRelevant, sizeOf, toQuery, withoutSize, type OnlineGood } from "@/lib/goods";

const KEEP_MS = 6 * 3600e3, GAP_MS = 1200, MAX_KEYS = 500;
const memo = new Map<string, { at: number; goods: OnlineGood[] }>();
/** 앞 요청이 끝나고 간격이 지난 뒤에 다음 요청을 보낸다. 한 줄로 세운다 */
let line: Promise<unknown> = Promise.resolve();
let lastAt = 0;

function inLine<T>(job: () => Promise<T>): Promise<T> {
  const run = line.then(async () => {
    const wait = lastAt + GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    try { return await job(); } finally { lastAt = Date.now(); }
  });
  line = run.catch(() => undefined);
  return run;
}

async function search(query: string): Promise<OnlineGood[]> {
  const res = await fetch("https://price.enuri.com/search?keyword=" + encodeURIComponent(query), {
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
    headers: { "user-agent": "Mozilla/5.0 (compatible; barobis/0.1; receipt price compare)", "accept-language": "ko" },
  });
  if (!res.ok) throw new Error("가격 비교 사이트 응답 " + res.status);
  return pickRelevant(query, parseEnuri(await res.text())).slice(0, 8);
}

/** 이름과 용량으로 찾고, 맞는 상품이 없으면 용량을 빼고 한 번 더 찾는다. 두 번째도 줄을 서서 간격을 지킨다 */
async function searchWithRetry(query: string): Promise<OnlineGood[]> {
  // 고기는 원산지와 부위로 줄여 찾고, 영수증에 무게가 없으면 100g당 값으로 바꿔 돌려준다
  const meat = meatQuery(query);
  if (meat) {
    const found = await inLine(() => search(meat));
    return sizeOf(query) ? found : per100g(found);
  }
  const first = await inLine(() => search(query));
  const shorter = withoutSize(query);
  if (first.length || shorter === query || shorter.length < 2) return first;
  return pickRelevant(query, await inLine(() => search(shorter)));
}

export async function GET(request: NextRequest) {
  const query = toQuery(request.nextUrl.searchParams.get("q") ?? "");
  if (query.length < 2) return Response.json({ error: "찾을 이름을 두 글자 이상 적어 주세요." }, { status: 400 });
  const hit = memo.get(query);
  if (hit && Date.now() - hit.at < KEEP_MS) return Response.json({ query, goods: hit.goods, source: "에누리 가격비교" });
  try {
    const goods = await searchWithRetry(query);
    if (memo.size >= MAX_KEYS) memo.delete(memo.keys().next().value as string);
    memo.set(query, { at: Date.now(), goods });
    return Response.json({ query, goods, source: "에누리 가격비교" }, { headers: { "cache-control": "public, s-maxage=21600" } });
  } catch (e) {
    console.error("온라인 최저가 찾기 실패:", e instanceof Error ? e.message : "알 수 없는 오류");
    return Response.json({ error: "온라인 최저가를 받지 못했습니다." }, { status: 502 });
  }
}
