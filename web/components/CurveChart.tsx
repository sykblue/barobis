"use client";
// 학습 걸음에 따른 줄 정확도 그림. 그림을 놓을 폭에 맞춰 그린다. 줄여서 넣으면 글자가 작아져 못 읽는다.
import { useEffect, useRef, useState } from "react";
import type { CurveRun } from "@/lib/train";

const COLORS = ["var(--color-sub)", "var(--color-down)", "var(--color-accent)"];

export function CurveChart({ runs }: { runs: CurveRun[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(724);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 좁은 화면에서는 선 이름을 그림 아래에 적는다
  const W = Math.max(300, Math.min(700, width - 24)), narrow = W < 520, H = narrow ? 240 : 300, L = 36, R = narrow ? 34 : 122, T = 14, B = 34;
  const xmax = Math.max(...runs.flatMap((r) => r.points.map((p) => p.step))), ymin = 0.6;
  const X = (s: number) => L + ((W - L - R) * s) / xmax;
  const Y = (v: number) => T + (H - T - B) * (1 - (Math.max(ymin, v) - ymin) / (1 - ymin));
  const lastOf = (r: CurveRun) => r.points[r.points.length - 1];
  // 끝 이름표가 겹치지 않게 벌린다
  const ends = runs.map((r, i) => ({ i, y: Y(lastOf(r).line) })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 15) ends[k].y = ends[k - 1].y + 15;
  const ticks: number[] = [];
  for (let k = 0; k <= xmax; k += narrow ? 4000 : 2000) ticks.push(k);

  return (
    <div className="chart" ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="학습 걸음에 따른 줄 정확도. 값은 아래 표에 있습니다">
        {[0.6, 0.7, 0.8, 0.9, 1].map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} style={{ stroke: "var(--color-line)" }} />
            <text x={L - 8} y={Y(v) + 4} textAnchor="end">{v.toFixed(1)}</text>
          </g>
        ))}
        {ticks.map((k) => <text key={k} x={X(k)} y={H - 12} textAnchor="middle">{k.toLocaleString("ko-KR")}</text>)}
        <text x={W - R} y={H - 12} textAnchor="start" dx={narrow ? 6 : 30}>걸음</text>
        {runs.map((r, i) => {
          // 이어서 한 학습은 처음 학습이 끝난 자리에서 선을 시작한다
          const pts = (r.start ? [{ step: r.start, line: lastOf(runs[0]).line, char: 0 }] : []).concat(r.points);
          return (
            <g key={r.name}>
              <polyline fill="none" strokeWidth="2.5" strokeLinejoin="round" style={{ stroke: COLORS[i] }} points={pts.map((p) => `${X(p.step)},${Y(p.line)}`).join(" ")} />
              {pts.map((p) => (
                <circle key={p.step} cx={X(p.step)} cy={Y(p.line)} r="3" style={{ fill: COLORS[i] }}>
                  <title>{`${r.name}, ${p.step.toLocaleString("ko-KR")}걸음, 줄 정확도 ${p.line.toFixed(3)}`}</title>
                </circle>
              ))}
              {!narrow && <text className="lab" x={W - R + 8} y={(ends.find((e) => e.i === i)?.y ?? 0) + 4} style={{ fill: COLORS[i] }}>{r.name} {lastOf(r).line.toFixed(3)}</text>}
            </g>
          );
        })}
      </svg>
      {narrow && (
        <ul className="legend">
          {runs.map((r, i) => <li key={r.name}><i style={{ background: COLORS[i] }} />{r.name} <b>{lastOf(r).line.toFixed(3)}</b></li>)}
        </ul>
      )}
    </div>
  );
}
