// 숫자와 날짜를 화면 글자로 바꾼다

export const num = (n: number) => Math.round(n).toLocaleString("ko-KR");
export const won = (n: number) => `${num(n)}원`;
export const sign = (p: number) => `${p > 0 ? "+" : ""}${p}%`;
/** 평균보다 비싸면 up, 싸면 down. 색 이름으로 쓴다 */
export const tone = (p: number) => (p > 0 ? "up" : p < 0 ? "down" : "");

/** 2026-12-25 → 12월 25일. 날짜만 있는 글자는 숫자를 그대로 읽어, 서버와 기기의 시간대가 달라도 같은 날이 나온다 */
export function day(v: string | Date): string {
  if (typeof v === "string") {
    const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return `${Number(m[2])}월 ${Number(m[3])}일`;
  }
  const d = typeof v === "string" ? new Date(v) : v;
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

/** 1500g 은 1.5kg 으로 적는다 */
export const qty = (a: number, u: string) =>
  u === "g" && a >= 1000 ? `${+(a / 1000).toFixed(2)}kg` : u === "ml" && a >= 1000 ? `${+(a / 1000).toFixed(2)}L` : `${a}${u}`;

/** 시세 품목 이름 "양파/양파" 는 "양파", "사과/후지" 는 "사과 후지" 로 적는다 */
export function srcName(s: string): string {
  const [a, b] = s.split("/");
  return a === b || !b ? a : `${a} ${b}`;
}

/** 파일 이름에 쓰는 오늘 날짜. 20261227 */
export function stamp(d: Date): string {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
}
