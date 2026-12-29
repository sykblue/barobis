// 읽기 모델 기록. 기록 문서라서 합니다체로 쓴다. 표와 글은 서버에서 그리고, 그림과 다시 읽기만 브라우저에서 돈다
import type { Metadata } from "next";
import { CurveChart } from "@/components/CurveChart";
import { LineCompare } from "@/components/LineCompare";
import { TRAIN as TR } from "@/lib/train";

export const metadata: Metadata = { title: "읽기 모델 기록" };

const n = (v: number) => `${v.toLocaleString("ko-KR")}개`;

export default function ModelPage() {
  const first = TR.curves[0], last = first.points[first.points.length - 1], sec = first.seconds ?? 0;
  const counts: [string, number][] = [["줄 그림 전체", TR.aihub.total], ["금융 서류, 손글씨", TR.aihub.finance], ["물류 서류, 영문 인쇄", TR.aihub.logistics], ["학습에 쓴 줄", TR.aihub.train], ["시험용으로 뗀 줄", TR.aihub.val]];
  return (
    <section className="train" aria-labelledby="h-train">
      <h1 id="h-train">학습 기록</h1>
      <p className="lead">영수증 글자를 읽는 모델을 직접 학습해 본 기록입니다. 지금 이 사이트는 공개된 PP-OCR 한글 모델로 읽고, 직접 학습한 모델은 아직 쓰지 않습니다.</p>

      <h2>두 모델을 같은 시험으로 견준 결과</h2>
      <div className="scroll">
        <table className="tbl">
          <thead><tr><th>시험</th><th className="num">직접 학습, 샘플 섞음</th><th className="num">PP-OCR 한글</th></tr></thead>
          <tbody>{TR.compare.map((c) => <tr key={c.test}><td>{c.test}</td><td className="num">{c.custom}</td><td className="num">{c.ppocr}</td></tr>)}</tbody>
        </table>
      </div>
      <p className="hint">세 시험 모두 실제 영수증이 아닙니다. 만든 줄은 직접 학습한 모델이 배운 것과 같은 방식으로 만든 그림이라, 그 모델에 유리한 시험입니다.</p>

      <h2>같은 줄을 두 모델이 읽은 결과</h2>
      <p>시험 그림에서 잘라 낸 줄입니다. 두 모델이 다르게 읽은 글자에 밑줄을 그었습니다. 어느 쪽이 맞는지는 왼쪽 그림과 견줘 보면 됩니다.</p>
      <LineCompare lines={TR.lines} />

      <h2>학습하는 동안 정확도가 오른 모습</h2>
      <p>
        만든 줄 2,000개로 1,000걸음마다 잰 줄 정확도입니다. 처음 학습은 {last.step.toLocaleString("ko-KR")}걸음에 {Math.floor(sec / 60)}분 {sec % 60}초가 걸렸고 {first.points[0].line.toFixed(3)}에서 {last.line.toFixed(3)}까지 올랐습니다. 그 뒤 같은 모델에서 두 갈래로 6,000걸음씩 더 학습했습니다.
      </p>
      <CurveChart runs={TR.curves} />
      <details className="raw">
        <summary>그림의 값을 표로 보기</summary>
        <div className="scroll">
          <table className="tbl">
            <thead><tr><th>학습</th><th className="num">걸음</th><th className="num">줄 정확도</th><th className="num">글자 정확도</th></tr></thead>
            <tbody>
              {TR.curves.flatMap((r) => r.points.map((p) => (
                <tr key={`${r.name}-${p.step}`}><td>{r.name}</td><td className="num">{p.step.toLocaleString("ko-KR")}</td><td className="num">{p.line.toFixed(3)}</td><td className="num">{p.char.toFixed(3)}</td></tr>
              )))}
            </tbody>
          </table>
        </div>
      </details>

      <h2>학습에 쓴 자료</h2>
      <div className="two">
        <div>
          <h3>글꼴로 그린 줄</h3>
          <div className="samples">{TR.synth.map((x, i) => <img key={i} src={x.img} alt={x.text} />)}</div>
          <p className="hint">낱말 {TR.model.words}개를 글꼴 {TR.model.fonts}가지로 그리고 흐림, 바랜 인쇄, 잡음을 입혔습니다. 부를 때마다 새로 만들어, 같은 그림을 두 번 보지 않습니다.</p>
        </div>
        <div>
          <h3>공개 OCR 샘플에서 자른 줄</h3>
          <ul className="count">{counts.map(([k, v]) => <li key={k}><span>{k}</span><b>{n(v)}</b></li>)}</ul>
          <p className="hint">영수증이 아닙니다. 은행, 보험, 증권 서류에 손으로 쓴 글씨와 영문 무역 서류입니다. 내려받은 그림은 다시 배포할 수 없어 싣지 않고 개수만 적습니다.</p>
        </div>
      </div>

      <h2>아직 모르는 것</h2>
      <p>실제 영수증 사진으로는 한 장도 재지 못했습니다. 사진이 모이면 두 모델을 견줘 더 나은 쪽을 씁니다.</p>
    </section>
  );
}
