"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "./providers/auth";

export function Header() {
  const path = usePathname();
  const { user } = useAuth();
  const auth = user ? { href: "/account", label: "내 계정" } : { href: "/login", label: "로그인" };
  const current = (href: string) => (path === href ? "page" : undefined);
  return (
    <header className="top">
      <div className="top-in">
        <Link className="logo" href="/" aria-label="바로비스 처음 화면으로">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z" />
            <path d="M9.5 8h5M9.5 12h5" />
          </svg>
          바로비스
        </Link>
        <nav aria-label="메뉴">
          <Link href="/history" aria-current={current("/history")}>지난 장보기</Link>
          <Link href={auth.href} aria-current={current(auth.href)}>{auth.label}</Link>
        </nav>
      </div>
    </header>
  );
}
