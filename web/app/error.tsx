"use client";
// 화면을 그리다 오류가 나면 흰 화면 대신 이 화면을 보여 준다
import Link from "next/link";
import { useEffect } from "react";

export default function ErrorScreen({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <section className="narrow" aria-labelledby="h-error">
      <h1 id="h-error">화면을 보여 주지 못했어요</h1>
      <p className="lead">잠시 뒤 다시 해 주세요. 읽고 있던 영수증은 다시 올려야 할 수 있어요.</p>
      <div className="stack">
        <button className="btn primary wide" type="button" onClick={reset}>다시 해 보기</button>
        <Link className="link" href="/">처음 화면으로</Link>
      </div>
    </section>
  );
}
