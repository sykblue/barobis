import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 로그인한 사람마다 화면이 달라서 cacheComponents(미리 만들어 두기)는 켜지 않는다.
  // 이 폴더를 프로젝트의 뿌리로 못 박는다. 윗 폴더에 다른 package-lock.json 이 있어도 헷갈리지 않는다
  turbopack: { root: __dirname },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          // 영수증 찍기는 기기의 카메라 앱을 여는 방식이라 브라우저의 카메라 권한이 필요 없다
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        // 읽기 모델과 읽기 엔진은 크고 잘 안 바뀐다. 하루 동안 다시 받지 않게 한다
        source: "/(models|ort)/(.*)",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
    ];
  },
};

export default nextConfig;
