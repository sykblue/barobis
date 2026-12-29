"use client";
import type { ReactNode } from "react";
import { AuthProvider } from "./providers/auth";
import { PricesProvider } from "./providers/prices";
import { ReceiptProvider } from "./providers/receipt";

/** 화면 전체가 같이 쓰는 상태. 시세, 로그인, 읽고 있는 영수증 */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <PricesProvider>
      <AuthProvider>
        <ReceiptProvider>{children}</ReceiptProvider>
      </AuthProvider>
    </PricesProvider>
  );
}
