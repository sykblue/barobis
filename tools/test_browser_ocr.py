"""브라우저 안 읽기 도구(prototype/ocr.js)로 시험용 그림을 읽혀 정답과 비교한다. 만든 그림이라 실제 영수증 정확도는 아니다.

실행: python tools/test_browser_ocr.py [-v] [--custom]   (playwright 와 Edge 가 있어야 한다)
"""
import functools, http.server, json, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
MART = {"깐마": (3980, "마늘"), "대파": (5360, "대파"), "사과": (9900, "사과"), "양파": (4200, "양파"), "우유": (2980, "우유"), "애호박": (1980, "애호박"), "종량제": (490, "")}
MOCK1 = {"깐마늘": (3980, "마늘"), "대파": (2680, "대파"), "양파": (4200, "양파"), "사과": (9900, "사과"), "새우깡": (1500, "")}
MOCK2 = {"배추": (4480, "배추"), "감자": (3300, "감자"), "당근": (2150, "당근"), "바나나": (3980, "바나나"), "우유": (2980, "우유")}
CASES = [("prototype/samples/mock-receipt-1.png", MOCK1), ("prototype/samples/mock-receipt-2.png", MOCK2), ("backend/tests/out/mock-1-photo.jpg", MOCK1), ("backend/tests/out/mock-2-photo.jpg", MOCK2),
         ("backend/tests/out/mart-clean.png", MART), ("backend/tests/out/mart-photo.jpg", MART), ("backend/tests/out/mart-photo-hard.jpg", MART),
         # 책상 위에 놓고 휴대폰으로 찍은 것처럼 만든 그림: 배경, 기울기, 비스듬한 각도, 그림자, 흐림
         ("backend/tests/out/phone-mart-desk.jpg", MART), ("backend/tests/out/phone-mart-tilt.jpg", MART), ("backend/tests/out/phone-mart-dim.jpg", MART),
         ("backend/tests/out/phone-mock1-desk.jpg", MOCK1), ("backend/tests/out/phone-mock2-small.jpg", MOCK2)]
JS = """async (url) => {
  const r = await BaroOCR.read(await (await fetch(url)).blob());
  const M = BaroMatch.make(window.BARO_DATA);
  return {items: r.items.map(it => ({...it, match: M.match(it.raw).item})), lines: r.lines, steps: r.steps, ms: r.ms};
}"""

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{srv.server_port}"
verbose = "-v" in sys.argv
tot = [0, 0, 0, 0]
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge"); pg = b.new_page()
    pg.on("pageerror", lambda e: print("오류", e))
    pg.goto(base + "/prototype/index.html" + ("?model=custom" if "--custom" in sys.argv else ""))   # --custom: 직접 학습한 읽기 모델로 시험
    only = [a for a in sys.argv[1:] if not a.startswith("-")]
    for path, truth in CASES:
        if only and not any(o in path for o in only): continue
        out = pg.evaluate(JS, base + "/" + path)
        ok_price = ok_match = found = 0; extra = []
        for it in out["items"]:
            key = next((k for k in truth if k in it["raw"].replace(" ", "")), None)
            if key is None: extra.append(it["raw"]); continue
            found += 1; ok_price += it["price"] == truth[key][0]; ok_match += (it["match"] or "") == truth[key][1]
        tot[0] += len(truth); tot[1] += found; tot[2] += ok_price; tot[3] += ok_match
        print(f"{Path(path).name:24} 품목 {found}/{len(truth)}  가격 맞음 {ok_price}  품목 맞춤 {ok_match}  잘못 잡은 줄 {extra}  {out['ms']}")
        if verbose:
            for s in out["steps"]: print("    ", s["name"], "|", s["detail"])
            for l in out["lines"]: print("      ·", l["text"], l["score"])
    b.close()
srv.shutdown()
print(f"합계: 품목 {tot[1]}/{tot[0]}, 가격 맞음 {tot[2]}, 품목 맞춤 {tot[3]}")
