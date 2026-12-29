import { defineConfig, devices } from "@playwright/test";

// 사용자 흐름 시험. 빌드한 뒤(npm run build) npm run e2e 로 돌린다.
// 브라우저를 따로 내려받지 않고 이 PC 에 깔린 Edge 를 쓴다.
const PORT = 3100;

export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, channel: "msedge", locale: "ko-KR", timezoneId: "Asia/Seoul" },
  projects: [
    { name: "pc", use: { viewport: { width: 1440, height: 900 } } },
    { name: "phone", use: { ...devices["Pixel 7"], channel: "msedge", viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: `npm run start -- -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
    timeout: 60_000,
    // 시험하는 PC 에 KAMIS_KEY 가 없어도 시세가 나오게, 이미 올려 둔 시세 함수에서 대신 받는다
    env: { PRICE_FALLBACK_URL: process.env.PRICE_FALLBACK_URL ?? "https://portfolio-2026-guide.vercel.app/api/kamis-all" },
  },
});
