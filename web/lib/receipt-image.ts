// 비교 영수증을 그림 파일로 그린다. 화면을 찍는 도구를 쓰지 않고 직접 그려 글자가 또렷하다.
import { calc, ready, totalText } from "./compare";
import { day, num, sign, won } from "./format";
import type { PriceFinder, ReceiptItem } from "./types";

export async function receiptImage(items: ReceiptItem[], find: PriceFinder, priceDay: string): Promise<Blob> {
  const c = calc(items, find);
  const css = getComputedStyle(document.documentElement), col = (name: string) => css.getPropertyValue(name).trim();
  const ink = col("--color-ink"), sub = col("--color-sub");
  const font = (weight: number, size: number) => `${weight} ${size}px "Pretendard Variable", Pretendard, "Noto Sans KR", sans-serif`;
  const skipped = items.filter((it) => !ready(it, find) && (it.raw || it.match));
  const online = c.used.filter((x) => !x.p).length;
  const title = "바로비스 비교 영수증", head = `${day(new Date())} 장보기, 품목 ${c.used.length}개 비교`, foot = `평균 가격 출처는 농산물유통정보 일일 소매 평균, 기준일 ${day(priceDay)}`;
  const foot2 = online ? `${online}개 품목은 온라인 낱개 최저가와 견줬어요. 배송비는 빠져 있어요` : "";
  // 글꼴은 쓰는 글자만 나눠 받는다. 그릴 글자를 미리 알려 받아 둔다
  const all = [title, head, foot, foot2, "품목내 가격평균차이비교 안 함내가 낸 값평균이었다면평균보다", totalText(c), ...items.map((it) => it.raw + it.match)].join("");
  await Promise.all([400, 600, 700].map((w) => document.fonts.load(font(w, 14), all))).catch(() => undefined);

  const W = 440, PAD = 28, k = 2, H = 150 + (c.used.length + skipped.length) * 30 + 190 + (foot2 ? 20 : 0);
  const cv = document.createElement("canvas");
  cv.width = W * k;
  cv.height = H * k;
  const g = cv.getContext("2d");
  if (!g) throw new Error("그림을 그릴 수 없는 브라우저");
  g.scale(k, k);
  g.fillStyle = col("--color-surface");
  g.fillRect(0, 0, W, H);
  g.textBaseline = "middle";

  let y = 44;
  const text = (s: string, x: number, weight: number, size: number, color: string, align: CanvasTextAlign = "left") => {
    g.font = font(weight, size);
    g.fillStyle = color;
    g.textAlign = align;
    g.fillText(s, x, y);
  };
  const cut = () => {
    g.save();
    g.strokeStyle = col("--color-dash");
    g.lineWidth = 1.5;
    g.setLineDash([5, 4]);
    g.beginPath();
    g.moveTo(PAD, y);
    g.lineTo(W - PAD, y);
    g.stroke();
    g.restore();
  };
  const tint = (p: number) => (p > 0 ? col("--color-up") : p < 0 ? col("--color-down") : ink);
  const X = [PAD, W - PAD - 130, W - PAD - 62, W - PAD];

  text(title, W / 2, 700, 19, ink, "center"); y += 26;
  text(head, W / 2, 400, 13, sub, "center"); y += 26; cut(); y += 22;
  text("품목", X[0], 400, 12, sub); text("내 가격", X[1], 400, 12, sub, "right"); text("평균", X[2], 400, 12, sub, "right"); text("차이", X[3], 400, 12, sub, "right"); y += 28;
  for (const x of c.used) {
    text(x.label.length > 16 ? x.label.slice(0, 15) + "…" : x.label, X[0], 600, 14, ink);
    text(num(x.it.price), X[1], 400, 14, ink, "right");
    text(num(x.avg), X[2], 400, 14, ink, "right");
    text(sign(x.pct), X[3], 700, 14, tint(x.pct), "right");
    y += 30;
  }
  for (const it of skipped) { text(it.raw || it.match, X[0], 400, 14, sub); text("비교 안 함", X[3], 400, 12, sub, "right"); y += 30; }
  y -= 6; cut(); y += 26;
  text("내가 낸 값", X[0], 400, 14, ink); text(won(c.paid), X[3], 400, 14, ink, "right"); y += 28;
  text("평균이었다면", X[0], 400, 14, ink); text(won(c.avg), X[3], 400, 14, ink, "right"); y += 24; cut(); y += 30;
  text("평균보다", X[0], 700, 19, ink); text(totalText(c), X[3], 700, 19, tint(c.pct), "right"); y += 28; cut(); y += 24;
  text(foot, W / 2, 400, 12, sub, "center");
  if (foot2) { y += 20; text(foot2, W / 2, 400, 12, sub, "center"); }

  return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error("그림을 만들지 못했다"))), "image/png"));
}
