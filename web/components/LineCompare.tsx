"use client";
// 같은 줄 그림을 두 읽기 모델이 읽은 결과. 버튼을 누르면 이 브라우저에서 두 모델로 다시 읽는다
import { useRef, useState } from "react";
import { diffSegments } from "@/lib/diff";
import type { LineSample } from "@/lib/train";

function Read({ mine, other, ms }: { mine: string; other: string; ms?: number }) {
  return (
    <>
      {mine ? diffSegments(mine, other).map((s, i) => (s.mark ? <mark key={i}>{s.text}</mark> : <span key={i}>{s.text}</span>)) : "읽지 못함"}
      {ms != null && <span className="ms">{ms}ms</span>}
    </>
  );
}

export function LineCompare({ lines }: { lines: LineSample[] }) {
  const imgs = useRef<(HTMLImageElement | null)[]>([]);
  const [rows, setRows] = useState(lines);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("위 표는 미리 읽혀 둔 결과입니다. 버튼을 누르면 두 모델을 받아 이 기기에서 직접 읽습니다. 처음 한 번은 32MB를 받습니다.");

  const rerun = async () => {
    setBusy(true);
    try {
      setNote("두 모델을 받는 중입니다.");
      const { readLine } = await import("@/lib/ocr");
      const next = lines.map((r) => ({ ...r }));
      for (let i = 0; i < next.length; i++) {
        const img = imgs.current[i];
        if (!img) continue;
        const a = await readLine(img, "custom"), b = await readLine(img, "ppocr");
        next[i] = { ...next[i], custom: a.text, ppocr: b.text, cms: a.ms, pms: b.ms };
        setNote(`읽는 중입니다. ${i + 1}/${next.length}`);
      }
      setRows(next);
      const avg = (k: "cms" | "pms") => Math.round(next.reduce((s, r) => s + (r[k] ?? 0), 0) / next.length);
      setNote(`이 기기에서 방금 읽은 결과입니다. 줄 하나에 직접 학습한 모델 평균 ${avg("cms")}ms, PP-OCR 평균 ${avg("pms")}ms가 걸렸습니다.`);
    } catch (e) {
      console.error(e);
      setNote("모델을 불러오지 못했습니다. 위 표는 미리 읽혀 둔 결과 그대로입니다.");
    }
    setBusy(false);
  };

  return (
    <>
      <div className="scroll">
        <table className="tbl t-lines">
          <thead><tr><th>줄 그림</th><th>직접 학습</th><th>PP-OCR 한글</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td><img ref={(el) => { imgs.current[i] = el; }} src={r.img} alt="영수증에서 자른 글자 줄" /></td>
                <td data-m="직접 학습"><Read mine={r.custom} other={r.ppocr} ms={r.cms} /></td>
                <td data-m="PP-OCR 한글"><Read mine={r.ppocr} other={r.custom} ms={r.pms} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="btn" type="button" disabled={busy} onClick={rerun}>이 브라우저에서 지금 다시 읽기</button>
      <p className="hint" aria-live="polite">{note}</p>
    </>
  );
}
