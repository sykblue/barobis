// 두 글을 견줘 서로 다른 글자를 가려낸다. 가장 긴 같은 부분(LCS)을 뺀 나머지가 다른 글자다.

export type Segment = { text: string; mark: boolean };

/** a 를 조각으로 나눠 돌려준다. b 에 없는 글자는 mark 가 true 다. 띄어쓰기 차이는 표시하지 않는다 */
export function diffSegments(a: string, b: string): Segment[] {
  const n = a.length, m = b.length;
  const d = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) d[i][j] = a[i] === b[j] ? d[i + 1][j + 1] + 1 : Math.max(d[i + 1][j], d[i][j + 1]);
  const out: Segment[] = [];
  const push = (ch: string, mark: boolean) => {
    const last = out[out.length - 1];
    if (last && last.mark === mark) last.text += ch;
    else out.push({ text: ch, mark });
  };
  let i = 0, j = 0;
  while (i < n) {
    if (j < m && a[i] === b[j]) { push(a[i], false); i++; j++; }
    else if (j < m && d[i][j + 1] >= d[i + 1][j]) j++;
    else { push(a[i], a[i] !== " "); i++; }
  }
  return out;
}
