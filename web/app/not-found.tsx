import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "없는 화면" };

export default function NotFound() {
  return (
    <section className="narrow" aria-labelledby="h-404">
      <h1 id="h-404">없는 화면이에요</h1>
      <p className="lead">주소가 바뀌었거나 잘못 적혔어요.</p>
      <div className="stack"><Link className="btn primary wide" href="/">처음 화면으로</Link></div>
    </section>
  );
}
