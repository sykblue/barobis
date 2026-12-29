// 영수증을 올리고 비교 영수증이 보이기까지 걸리는 시간을 잰다.
//   node scripts/measure-time.mjs                 공개 주소를 잰다
//   node scripts/measure-time.mjs http://localhost:3100
// 예시 영수증 버튼을 누른 때부터 비교 영수증이 화면에 보일 때까지다. 휴대폰 폭(390)으로 연다.
// 첫 방문은 받아 둔 것이 없는 새 브라우저로, 다시 방문은 모델을 받아 둔 같은 브라우저로 잰다.
// 재는 PC 와 인터넷 속도에 따라 달라진다. 실제 휴대폰에서 잰 값이 아니다.
import { chromium } from "@playwright/test";

const url = process.argv[2] ?? "https://barobis.vercel.app";
const RUNS = 5;
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const sec = (ms) => (ms / 1000).toFixed(1);

async function once(page) {
  await page.goto(url, { waitUntil: "networkidle" });
  const from = Date.now();
  await page.getByRole("button", { name: "예시 영수증으로 해 보기" }).click();
  await page.locator("article.receipt").waitFor({ state: "visible", timeout: 180_000 });
  return Date.now() - from;
}

const browser = await chromium.launch({ channel: "msedge" });
const view = { viewport: { width: 390, height: 844 }, locale: "ko-KR" };
const first = [], again = [];
for (let i = 0; i < RUNS; i++) {
  const context = await browser.newContext(view);
  const page = await context.newPage();
  first.push(await once(page));   // 모델을 내려받는 시간이 들어간다
  again.push(await once(page));   // 같은 브라우저에서 한 번 더. 모델은 받아 둔 것을 쓴다
  await context.close();
}
await browser.close();

console.log(`주소 ${url}, ${RUNS}회씩`);
console.log(`첫 방문   가운데 값 ${sec(median(first))}초  (${first.map(sec).join(", ")})`);
console.log(`다시 방문 가운데 값 ${sec(median(again))}초  (${again.map(sec).join(", ")})`);
