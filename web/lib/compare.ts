// 비교 영수증의 셈. 낸 값과 평균을 견줘 줄마다, 그리고 전체의 차이를 낸다
import { qty, sign, won } from "./format";
import type { Matcher } from "./match";
import type { PriceFinder, PriceHit, PriceMap, ReceiptItem } from "./types";

/** 비교에 들어간 줄. p 가 null 이면 농산물 평균이 아니라 온라인 낱개 최저가와 견준 줄이다 */
export type UsedRow = { it: ReceiptItem; p: PriceHit | null; label: string; avg: number; pct: number };
export type Calc = { used: UsedRow[]; paid: number; avg: number; pct: number };

/**
 * 시세를 찾는 함수를 만든다. 고른 지역의 값을 먼저 찾고, 없으면 전국 평균을 쓴다.
 * regional 이 null 이면 지역을 고르지 않았거나 그 지역 시세를 받지 못한 것이다.
 */
export function makeFinder(matcher: Matcher, national: PriceMap, regional: PriceMap | null, regionName: string): PriceFinder {
  return (it) => {
    if (!it.match) return null;
    const r = regional && matcher.priceOf(it.match, regional, it.amount, it.raw);
    if (r) return { ...r, where: regionName };
    const n = matcher.priceOf(it.match, national, it.amount, it.raw);
    return n && { ...n, where: regional ? "전국" : "" };
  };
}

/** 이름에 적힌 양을 시세 단위로 바꿔 넣는다. 못 바꾸면 양을 비워 두고 사용자가 적게 한다 */
export function fillAmount(it: ReceiptItem, matcher: Matcher, find: PriceFinder): ReceiptItem {
  const p = find({ match: it.match, raw: it.raw, amount: null });
  const a = p ? matcher.amountOf(it.raw, p.u) : { amount: 1, seen: "" };
  return { ...it, amount: a.amount === null ? null : a.amount * (it.qty || 1), seen: a.seen };
}

/** 비교할 수 있는 줄인가. 품목, 시세, 가격, 양이 모두 있어야 한다 */
export const ready = (it: ReceiptItem, find: PriceFinder) =>
  it.price > 0 && it.amount != null && it.amount > 0 && !!(it.match ? find(it) : it.online);

/** 비교하지 못한 까닭 */
export function why(it: ReceiptItem, find: PriceFinder): string {
  const p = find(it);
  if (!it.match && it.online) return it.price <= 0 ? "가격을 적어 주세요" : it.online.per ? `무게를 g 단위로 적어 주세요. 온라인 최저가는 ${it.online.per}g당 ${won(it.online.price)}` : "개수를 적어 주세요";
  if (!it.match) return it.raw ? "시세 자료가 없어 비교하지 않아요" : "품목을 골라 주세요";
  if (!p) return "오늘 시세 자료가 없어요";
  if (!(it.amount != null && it.amount > 0)) return `양을 ${p.u} 단위로 적어 주세요`;
  return "가격을 적어 주세요";
}

export function calc(list: ReceiptItem[], find: PriceFinder): Calc {
  const used: UsedRow[] = [];
  for (const it of list) {
    if (!ready(it, find)) continue;
    const amount = it.amount as number;
    const p = it.match ? find(it) : null;
    // 농산물은 양에 맞춘 평균, 가공식품은 온라인 낱개 최저가에 산 개수를 곱한 값과 견준다
    const avg = p ? (p.price * amount) / p.per : ((it.online?.price ?? 0) * amount) / (it.online?.per || 1);
    const label = p ? `${it.match} ${qty(amount, p.u)}` : `${it.raw || it.online?.name || ""}${it.online?.per ? ` ${amount}g` : amount > 1 ? ` ${amount}개` : ""}`;
    used.push({ it, p, label, avg, pct: Math.round(((it.price - avg) / avg) * 100) });
  }
  const paid = used.reduce((s, x) => s + x.it.price, 0), avg = used.reduce((s, x) => s + x.avg, 0);
  return { used, paid, avg, pct: used.length ? Math.round(((paid - avg) / avg) * 100) : 0 };
}

export const totalText = (c: Calc) =>
  c.pct === 0 && Math.round(c.paid - c.avg) === 0
    ? "평균과 같아요"
    : `${won(Math.abs(c.paid - c.avg))} ${c.paid >= c.avg ? "더 냈어요" : "덜 냈어요"} ${sign(c.pct)}`;
