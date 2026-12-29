// KAMIS 부류별 일일 소매 시세를 여섯 부류 모두 받아 한 번에 돌려주는 함수. 지역을 주면 그 지역 값, 안 주면 전국 평균이다.
//   /api/kamis-all              전국 평균, 전 품목
//   /api/kamis-all?region=1101  서울
// /api/kamis(주요 품목 144줄, 전국 평균만)보다 품목이 많고 지역을 고를 수 있다. 응답의 price 줄은 /api/kamis 와 같은 칸 이름을 쓴다.
// 인증키는 Vercel 환경변수 KAMIS_KEY 에만 둔다(코드·응답에 넣지 않는다).
// 이 파일은 가이드 사이트(포트폴리오_가이드)에 올라간다. 도구/포트폴리오_가이드_만드는_스크립트.py 가 복사한다.
const REGIONS = {
  "1101": "서울", "2100": "부산", "2200": "대구", "2300": "인천", "2401": "광주", "2501": "대전", "2601": "울산", "2701": "세종",
  "3111": "수원", "3112": "성남", "3138": "고양", "3145": "용인", "3211": "춘천", "3214": "강릉", "3311": "청주", "3411": "천안",
  "3511": "전주", "3613": "순천", "3711": "포항", "3714": "안동", "3814": "창원", "3911": "제주",
};
const CATS = { "100": "식량작물", "200": "채소류", "300": "특용작물", "400": "과일류", "500": "축산물", "600": "수산물" };
// 같은 품목에 등급이 여럿이면 이 순서로 먼저 값이 있는 등급을 대표로 삼는다. 영수증만으로는 등급을 알 수 없어서 가운데나 흔한 등급을 고른다
const RANK = ["상품", "1등급", "中", "M과", "L과"];
const isNum = (v) => /^[\d,]+$/.test(String(v == null ? "" : v)) && Number(String(v).replace(/,/g, "")) > 0;
const memo = {};   // 같은 인스턴스 안에서 30분 동안 기억한다

async function category(key, cat, day, region) {
  const url = "https://www.kamis.or.kr/service/price/xml.do?action=dailyPriceByCategoryList&p_cert_key=" + encodeURIComponent(key) +
    "&p_cert_id=test&p_returntype=json&p_product_cls_code=01&p_convert_kg_yn=N&p_item_category_code=" + cat + "&p_regday=" + day + (region ? "&p_country_code=" + region : "");
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { "user-agent": "Mozilla/5.0 (barobis)" } });
    if (!r.ok) throw new Error("KAMIS 응답 " + r.status);
    const j = await r.json();
    const items = j && j.data && !Array.isArray(j.data) ? j.data.item : null;   // 조사가 없는 날은 data 가 ["001"] 로 온다
    return Array.isArray(items) ? items : [];
  } finally { clearTimeout(timer); }
}

// 한국 시각의 오늘에서 n일 전 날짜
function kstDay(n) {
  const d = new Date(Date.now() + 9 * 3600e3 - n * 86400e3);
  return d.toISOString().slice(0, 10);
}

module.exports = async function handler(req, res) {
  const key = process.env.KAMIS_KEY;
  if (!key) return res.status(503).json({ error: "KAMIS_KEY 환경변수가 없습니다." });
  const region = String((req.query && req.query.region) || "").trim();
  if (region && !REGIONS[region]) return res.status(400).json({ error: "모르는 지역 코드입니다.", regions: REGIONS });
  const hit = memo[region];
  if (hit && Date.now() - hit.at < 30 * 60e3) { res.setHeader("cache-control", "public, s-maxage=1800, stale-while-revalidate=7200"); return res.status(200).json(hit.body); }
  try {
    // 주말과 공휴일에는 조사가 없다. 값이 있는 가장 가까운 날을 식량작물로 먼저 찾는다
    let day = "", first = [];
    for (const from of [0, 4]) {   // 나흘 치를 한꺼번에 물어 가장 가까운 날을 고른다. 없으면 그 앞 나흘
      const days = [0, 1, 2, 3].map((n) => kstDay(from + n)), got = await Promise.all(days.map((d) => category(key, "100", d, region).catch(() => [])));
      const i = got.findIndex((rows) => rows.some((x) => isNum(x.dpr1) || isNum(x.dpr2)));
      if (i >= 0) { day = days[i]; first = got[i]; break; }
    }
    if (!day) throw new Error("최근 여드레 안에 조사된 값이 없습니다.");
    const rest = await Promise.all(["200", "300", "400", "500", "600"].map((c) => category(key, c, day, region).catch(() => [])));
    const all = [["100", first]].concat(["200", "300", "400", "500", "600"].map((c, i) => [c, rest[i]]));
    const groups = new Map();
    for (const [cat, rows] of all) for (const x of rows) {
      const today = isNum(x.dpr1), v = today ? x.dpr1 : isNum(x.dpr2) ? x.dpr2 : null;
      if (!v) continue;
      const kind = String(x.kind_name).replace(/\(\d[^)]*\)$/, "").trim(), name = x.item_name + "/" + kind;
      const m = String(today ? x.day1 : x.day2).match(/(\d{1,2})\/(\d{1,2})/);   // "당일 (12/24)" 에서 날짜를 꺼낸다
      let on = day;
      if (m) { on = day.slice(0, 4) + "-" + m[1].padStart(2, "0") + "-" + m[2].padStart(2, "0"); if (on > day) on = (Number(day.slice(0, 4)) - 1) + on.slice(4); }
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push({ product_cls_code: "01", category_code: cat, category_name: CATS[cat], productName: name, item_name: x.item_name, kind_name: kind, rank: x.rank, unit: x.unit, dpr1: v, lastest_day: on, normal: isNum(x.dpr7) ? x.dpr7 : "" });
    }
    const price = [];
    for (const rows of groups.values()) {
      rows.sort((a, b) => (RANK.indexOf(a.rank) + 1 || 99) - (RANK.indexOf(b.rank) + 1 || 99));
      rows.forEach((r, i) => { if (i) r.productName += "(" + r.rank + ")"; price.push(r); });   // 대표 등급은 이름 그대로, 나머지는 이름 뒤에 등급을 붙인다
    }
    if (price.length < 20) throw new Error("받은 품목이 너무 적습니다.");
    const body = { source: "KAMIS dailyPriceByCategoryList", day, region, region_name: region ? REGIONS[region] : "전국 평균", regions: REGIONS, price };
    memo[region] = { at: Date.now(), body };
    res.setHeader("cache-control", "public, s-maxage=1800, stale-while-revalidate=7200");
    return res.status(200).json(body);
  } catch (e) {
    return res.status(502).json({ error: "시세 서버에서 응답을 받지 못했습니다.", detail: String((e && e.message) || e) });
  }
};
