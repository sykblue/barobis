import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./tokens.css";
import "./app.css";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { Providers } from "@/components/Providers";

export const metadata: Metadata = {
  title: { default: "바로비스, 영수증 시세 비교", template: "%s, 바로비스" },
  description: "장 본 영수증을 올리면 품목마다 농산물 소매 평균 가격과 견줘 비교 영수증 한 장으로 정리해요. 사진은 기기 안에서만 읽어요.",
  applicationName: "바로비스",
  // 아직 만들고 있는 서비스라 검색에 걸리지 않게 둔다
  robots: { index: false, follow: false },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <Providers>
          <Header />
          <main>{children}</main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
