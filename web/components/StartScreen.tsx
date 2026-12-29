"use client";
// 첫 화면. 영수증 사진을 고르면 읽기를 시작하고 /receipt 로 넘어간다
import { useRouter } from "next/navigation";
import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { MOCK_RECEIPTS, SAMPLE } from "@/lib/data";
import { isPhoto } from "@/lib/heic";
import { Receipt } from "./Receipt";
import { useReceipt } from "./providers/receipt";

export function StartScreen() {
  const router = useRouter();
  const { start, startManual } = useReceipt();
  const file = useRef<HTMLInputElement>(null), camera = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const read = (src: File | string) => { start(src); router.push("/receipt"); };
  const picked = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) read(f);
  };
  const hover = (on: boolean) => (e: DragEvent) => { e.preventDefault(); setOver(on); };
  const dropped = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = [...e.dataTransfer.files].find(isPhoto);
    if (f) read(f);
  };
  const manual = () => { startManual(); router.push("/receipt"); };

  return (
    <section aria-labelledby="h-start">
      <div className="hero">
        <div>
          <h1 id="h-start">영수증을 내면<br />비교 영수증을 끊어 드려요</h1>
          <p className="lead">품목마다 전국 소매 평균 가격과 견줘 한 장으로 정리해요.</p>
          <button className={over ? "drop over" : "drop"} type="button" onClick={() => file.current?.click()}
            onDragEnter={hover(true)} onDragOver={hover(true)} onDragLeave={hover(false)} onDrop={dropped}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 16V5M7.5 9.5 12 5l4.5 4.5M5 19h14" />
            </svg>
            <b>영수증 사진을 여기에 끌어다 놓으세요</b>
            <span>눌러서 고를 수도 있어요</span>
          </button>
          <div className="cta">
            <button className="btn primary only-m" type="button" onClick={() => camera.current?.click()}>영수증 찍기</button>
            <button className="btn only-m" type="button" onClick={() => file.current?.click()}>사진에서 고르기</button>
            <button className="btn primary only-pc" type="button" onClick={() => file.current?.click()}>사진 올리기</button>
          </div>
          <input ref={file} type="file" accept="image/*,.heic,.heif" hidden onChange={picked} aria-label="영수증 사진 고르기" />
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={picked} aria-label="영수증 찍기" />
          <div className="links">
            <button className="link" type="button" onClick={() => read(MOCK_RECEIPTS[0])}>예시 영수증으로 해 보기</button>
            <button className="link" type="button" onClick={() => read(MOCK_RECEIPTS[1])}>다른 예시 영수증</button>
            <button className="link" type="button" onClick={manual}>사진 없이 직접 적기</button>
          </div>
          <p className="hint">사진은 이 기기 안에서만 읽고 저장하지 않아요.</p>
        </div>
        <div>
          <p className="sample-cap">이런 영수증이 나와요. 아래는 예시예요</p>
          <div className="paper"><Receipt items={SAMPLE} sub="예시 장보기" label="비교 영수증 예시" /></div>
        </div>
      </div>
    </section>
  );
}
