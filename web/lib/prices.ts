// 시세를 받아 화면이 쓰는 모양으로 바꾼다
import { unitBase } from "./match";
import type { PriceApiBody, PriceMap } from "./types";

/** KAMIS 지역 코드. 서버와 화면이 같이 쓴다 */
export const REGIONS: Record<string, string> = {
  "1101": "서울", "2100": "부산", "2200": "대구", "2300": "인천", "2401": "광주", "2501": "대전", "2601": "울산", "2701": "세종",
  "3111": "수원", "3112": "성남", "3138": "고양", "3145": "용인", "3211": "춘천", "3214": "강릉", "3311": "청주", "3411": "천안",
  "3511": "전주", "3613": "순천", "3711": "포항", "3714": "안동", "3814": "창원", "3911": "제주",
};

/** 시세 응답을 이름 → { unit, price, day } 로 바꾼다. 소매 값이고 단위를 셈할 수 있는 줄만 남긴다 */
export function toPrices(body: Pick<PriceApiBody, "price">): PriceMap {
  const got: PriceMap = {};
  for (const x of body.price) {
    if (x.product_cls_code !== "01" || got[x.productName]) continue;
    const v = [x.dpr1, x.dpr2].find((p) => /^[\d,]+$/.test(String(p)));
    if (v && unitBase(x.unit)) got[x.productName] = { unit: x.unit, price: Number(v.replace(/,/g, "")), day: x.lastest_day };
  }
  return got;
}

/** 시세 가운데 가장 늦은 날. 기준일로 적는다 */
export const latestDay = (prices: PriceMap) => Object.values(prices).map((p) => p.day).sort().pop() ?? "";

/** 같은 주소의 서버에서 시세를 받는다. region 이 빈 글자면 전국 평균이다 */
export async function loadPrices(region: string): Promise<PriceMap> {
  const res = await fetch("/api/prices" + (region ? `?region=${encodeURIComponent(region)}` : ""), { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`시세 응답 ${res.status}`);
  const got = toPrices((await res.json()) as PriceApiBody);
  if (Object.keys(got).length < 20) throw new Error("시세 품목이 너무 적다");
  return got;
}
