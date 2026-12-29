// 사용자가 실제로 밟는 길을 브라우저로 따라가 본다.
// 영수증 읽기는 직접 그린 예시 영수증으로 한다. 실제 영수증 사진은 저장소에 넣지 않는다.
import { expect, test, type Page } from "@playwright/test";

/** 가로로 넘치는 곳이 없어야 한다 */
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // 시험이 끝날 때 화면 오류가 하나도 없어야 한다
  (page as Page & { __errors?: string[] }).__errors = errors;
});
test.afterEach(async ({ page }) => {
  expect((page as Page & { __errors?: string[] }).__errors ?? []).toEqual([]);
});

test.beforeEach(async ({ page }) => {
  // 시험에서는 바깥 가격 비교 사이트를 부르지 않는다. 따로 정하지 않으면 찾은 상품이 없는 것으로 둔다
  await page.route("**/api/goods?*", (route) => route.fulfill({ json: { query: "", source: "", goods: [] } }));
});

test("첫 화면에 예시 비교 영수증이 실제 시세로 나온다", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("비교 영수증을 끊어 드려요");
  const sample = page.getByLabel("비교 영수증 예시");
  await expect(sample.locator("li")).toHaveCount(4);
  await expect(sample.locator("li.off")).toHaveCount(1); // 대파 1단은 양을 g 으로 바꿀 수 없어 비교에서 빠진다
  await expect(sample.locator(".r-total")).toContainText("평균보다");
  await expect(page.locator(".foot")).toContainText("기준일은");
  await noOverflow(page);
});

test("예시 영수증을 읽고, 줄을 고치고, 저장하면 지난 장보기에 남는다", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "예시 영수증으로 해 보기" }).click();
  await expect(page).toHaveURL(/\/receipt$/);
  await expect(page.getByRole("heading", { name: "영수증을 읽고 있어요" })).toBeVisible();

  const receipt = page.locator("article.receipt");
  await expect(receipt).toBeVisible({ timeout: 90_000 });
  await expect(receipt.locator("li")).toHaveCount(5);
  await expect(receipt.locator("li.off")).toHaveCount(2); // 대파 1단(양을 모름)과 새우깡(가공식품)
  await expect(receipt.getByRole("button", { name: /새우깡/ })).toContainText("시세 자료가 없어 비교하지 않아요");
  await expect(receipt.locator(".r-sub")).toContainText("품목 3개 비교");
  await noOverflow(page);

  // 대파 줄을 눌러 양을 적으면 비교에 들어온다
  await receipt.getByRole("button", { name: /대파/ }).click();
  const editor = receipt.locator(".r-edit");
  await expect(editor).toContainText("영수증에 적힌 양은 1단예요");
  await editor.getByLabel(/^양/).fill("800");
  await expect(receipt.locator(".r-sub")).toContainText("품목 4개 비교");
  await editor.getByRole("button", { name: "다 고쳤어요" }).click();
  await expect(editor).toHaveCount(0);

  await page.getByRole("button", { name: "저장하기" }).click();
  await expect(page.locator(".saved")).toContainText("이 기기에 저장했어요");
  await expect(page.getByRole("button", { name: "저장하기" })).toBeDisabled();

  await page.getByRole("link", { name: "지난 장보기" }).click();
  await expect(page).toHaveURL(/\/history$/);
  await expect(page.locator(".list li")).toHaveCount(1);
  await expect(page.locator(".list li")).toContainText("품목 4개 비교");

  // 다른 화면에 다녀와도 읽은 영수증이 남아 있다
  await page.goBack();
  await expect(page.locator("article.receipt .r-sub")).toContainText("품목 4개 비교");

  await page.goto("/history");
  await page.getByRole("button", { name: "기록 모두 지우기" }).click();
  await expect(page.locator(".list")).toContainText("아직 기록이 없어요");
});

test("사진 없이 직접 적어도 비교가 된다", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "사진 없이 직접 적기" }).click();
  const receipt = page.locator("article.receipt");
  await expect(receipt.locator(".r-total")).toContainText("아직 비교할 수 있는 품목이 없어요");
  const editor = receipt.locator(".r-edit");
  await editor.getByLabel("비교할 품목").selectOption("양파");
  await editor.getByLabel(/^양/).fill("1500");
  await editor.getByLabel(/^가격/).fill("4200");
  await expect(receipt.locator(".r-total")).toContainText(/더 냈어요|덜 냈어요|평균과 같아요/);
  await expect(receipt.locator(".r-row b").first()).toHaveText("양파 1.5kg");

  // 줄을 빼면 다시 빈 영수증이 된다
  await editor.getByRole("button", { name: "이 줄 빼기" }).click();
  await expect(receipt.locator("li")).toHaveCount(0);
  await noOverflow(page);
});

test("농산물 시세에 없는 품목은 온라인 낱개 최저가로 채워 견준다", async ({ page }) => {
  let asked = "";
  await page.route("**/api/goods?*", async (route) => {
    asked = new URL(route.request().url()).searchParams.get("q") ?? "";
    await route.fulfill({ json: { query: asked, source: "에누리 가격비교", goods: [
      { name: "가나제과 새우깡 90g", price: 1200, pack: 1, url: "https://price.enuri.com/catalog/1" },
      { name: "가나제과 새우깡 400g", price: 4100, pack: 4, url: "https://price.enuri.com/catalog/2" },
    ] } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "예시 영수증으로 해 보기" }).click();
  const receipt = page.locator("article.receipt");
  // 누르지 않아도 시세처럼 채워진다
  await expect(receipt.locator(".r-sub")).toContainText("품목 4개 비교", { timeout: 90_000 });
  expect(asked).toBe("새우깡");
  const row = receipt.getByRole("button", { name: /새우깡/ }).first();
  await expect(row).toContainText("+25%"); // 1,500원에 샀고 최저가는 1,200원
  await expect(receipt.locator(".r-foot")).toContainText("1개 품목은 온라인 낱개 최저가와 견줬어요");
  await noOverflow(page);

  await row.click();
  const editor = receipt.locator(".r-edit");
  await expect(editor).toContainText("온라인 낱개 최저가 기준은 가나제과 새우깡 90g 1,200원이에요");
  // 두 개 샀다고 고치면 최저가도 두 배로 견준다
  await editor.getByLabel("개수").fill("2");
  await expect(row).toContainText("-37%");

  // 다른 상품으로 바꿀 수 있다
  await editor.getByRole("button", { name: "다른 상품 찾기" }).click();
  await editor.getByRole("button", { name: "온라인 최저가 찾기" }).click();
  await editor.getByRole("button", { name: /새우깡 400g/ }).click();
  await expect(editor).toContainText("가나제과 새우깡 400g 4,100원");
});

test("비교할 지역을 바꾸면 그 지역 시세로 견준다", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "사진 없이 직접 적기" }).click();
  const receipt = page.locator("article.receipt");
  await receipt.locator(".r-edit").getByLabel("비교할 품목").selectOption("양파");
  await receipt.locator(".r-edit").getByLabel(/^가격/).fill("3000");
  await receipt.locator(".r-edit").getByLabel(/^양/).fill("1000");
  await page.getByLabel("비교할 지역").selectOption({ label: "서울" });
  // 시세 서버가 답하면 서울 기준으로, 답하지 못하면 전국 평균으로 견줬다고 알린다. 어느 쪽이든 말없이 넘어가지 않는다
  await expect(page.locator(".r-foot, .region .hint").filter({ hasText: /서울 기준|서울 시세를 받지 못해/ })).toHaveCount(1, { timeout: 30_000 });
  // 고른 지역은 새로 열어도 남아 있다
  await page.reload();
  await page.goto("/");
  await page.getByRole("button", { name: "사진 없이 직접 적기" }).click();
  await expect(page.getByLabel("비교할 지역")).toHaveValue("1101");
});

test("로그인하지 않은 사람에게 계정 화면은 로그인을 권한다", async ({ page }) => {
  await page.goto("/account");
  await expect(page.getByRole("link", { name: "로그인하러 가기" })).toBeVisible();
  await page.getByRole("link", { name: "로그인하러 가기" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole("button", { name: "로그인 링크 받기" }).click();
  await expect(page.locator(".msg")).toHaveText("이메일 주소를 확인해 주세요.");
  await noOverflow(page);
});

test("올린 영수증 없이 결과 주소로 들어오면 안내를 보여 준다", async ({ page }) => {
  await page.goto("/receipt");
  await expect(page.getByRole("heading", { name: "아직 올린 영수증이 없어요" })).toBeVisible();
});

test("없는 주소는 없는 화면이라고 알린다", async ({ page }) => {
  const res = await page.goto("/없는-주소");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "없는 화면이에요" })).toBeVisible();
});

test("글로 된 화면들이 열리고 넘치지 않는다", async ({ page }) => {
  for (const [path, title] of [["/model", "학습 기록"], ["/privacy", "개인정보 안내"], ["/history", "지난 장보기"], ["/login", "로그인"]]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await noOverflow(page);
  }
  await page.goto("/model");
  await expect(page.locator(".t-lines tbody tr")).toHaveCount(18);
  await expect(page.locator(".chart svg polyline")).toHaveCount(3);
});

test("시세 서버는 모르는 지역 코드를 거절한다", async ({ request }) => {
  const res = await request.get("/api/prices?region=9999");
  expect(res.status()).toBe(400);
});
