import type { MetadataRoute } from "next";

// 휴대폰 홈 화면에 추가하면 앱처럼 열린다
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "바로비스, 영수증 시세 비교",
    short_name: "바로비스",
    description: "장 본 영수증을 올리면 품목마다 평균 가격과 견줘 비교 영수증 한 장으로 정리해요.",
    start_url: "/",
    display: "standalone",
    lang: "ko",
    background_color: "#f5f7fa",
    theme_color: "#ffffff",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
