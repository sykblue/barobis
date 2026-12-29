"use client";
import Link from "next/link";
import { day } from "@/lib/format";
import { usePrices } from "./providers/prices";

export function Footer() {
  const { priceDay, live } = usePrices();
  return (
    <footer className="foot">
      <div className="foot-in">
        <div>
          <p>평균 가격은 농산물유통정보 일일 소매 평균이에요. 기준일은 {day(priceDay)}이에요{live ? "" : ", 받아 둔 값이에요"}.</p>
          <p>2027년 1월 완성을 목표로 만들고 있는 서비스예요.</p>
        </div>
        <nav aria-label="더 보기">
          <Link href="/model">읽기 모델 기록</Link>
          <Link href="/privacy">개인정보 안내</Link>
          <a href="https://portfolio-2026-mu-eight-37.vercel.app/">만든 사람</a>
        </nav>
      </div>
    </footer>
  );
}
