"""실제 영수증 사진으로 읽기 정확도를 잰다. 백엔드의 읽기 코드를 서버 없이 그대로 쓴다.
--browser 를 붙이면 공개 주소에서 쓰는 브라우저 안 읽기 도구(prototype/ocr.js)로 잰다. playwright 와 Edge 가 있는 파이썬으로 실행한다.

1. 영수증 사진을 receipts 폴더에 넣는다.
2. backend\\.venv\\Scripts\\python tools\\measure_receipts.py --draft
     사진마다 읽은 결과를 receipts\\answers.json 에 초안으로 적는다.
3. answers.json 을 열어 사진과 대조해 틀린 이름, 가격, 품목을 고치고 빠진 줄을 넣은 뒤 "checked" 를 true 로 바꾼다.
     item 은 시세 품목 이름이고, 시세 자료가 없는 품목은 빈 글자로 둔다.
4. backend\\.venv\\Scripts\\python tools\\measure_receipts.py
     checked 가 true 인 사진만 재서 화면과 receipts\\result.md 에 적는다.

사진은 저장하거나 밖으로 보내지 않는다. receipts 폴더는 저장소에 올리지 않는다.
"""
import argparse, io, json, os, sys, tempfile, time
from difflib import SequenceMatcher
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
os.environ["BAROVIS_DB"] = str(Path(tempfile.mkdtemp()) / "measure.sqlite3")   # 배운 내용 없이 잰다
sys.path.insert(0, str(ROOT / "backend"))
EXT = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
BROWSER = "--browser" in sys.argv
if BROWSER:
    EXT |= {".heic", ".heif"}   # 아이폰 사진은 브라우저 쪽 읽기 도구만 연다


_page = None


def read_browser(path):
    """프로토타입 화면을 띄워 그 안의 읽기 도구로 읽는다. 사진은 내 PC 안에서만 오간다."""
    global _page
    import base64, functools, http.server, threading
    if _page is None:
        from playwright.sync_api import sync_playwright

        class Quiet(http.server.SimpleHTTPRequestHandler):
            def log_message(self, *a): pass
        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT / "prototype")))
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        _page = sync_playwright().start().chromium.launch(channel="msedge").new_page()
        _page.goto(f"http://127.0.0.1:{srv.server_port}/index.html")
    b64 = base64.b64encode(Path(path).read_bytes()).decode()
    return _page.evaluate("""async (b64) => {
      let blob = await (await fetch('data:application/octet-stream;base64,' + b64)).blob();
      if (await isHeic(blob)) blob = await toJpeg(blob);
      const r = await BaroOCR.read(blob);
      const M = BaroMatch.make(window.BARO_DATA);
      return r.items.map(it => ({raw: it.raw, price: it.price, match: M.match(it.raw).item || ''}));
    }""", b64)


def read(path):
    if BROWSER:
        return read_browser(path)
    import cv2, numpy as np, app
    img = cv2.imdecode(np.fromfile(str(path), np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("그림 파일을 열 수 없습니다")
    return app.read_receipt(img)[1]["items"]


def same(a, b):
    a, b = a.replace(" ", ""), b.replace(" ", "")
    return SequenceMatcher(None, a, b).ratio() if a and b else 0.0


def pair(truth, got):
    """정답 줄마다 읽은 줄 하나를 짝짓는다. 가격이 같고 이름이 비슷한 줄을 먼저, 그다음 이름이 비슷한 줄을 고른다."""
    left, out = list(range(len(got))), []
    for t in truth:
        best, score = None, 0.0
        for i in left:
            s = same(t["name"], got[i]["raw"]) + (1.0 if got[i]["price"] == t["price"] else 0.0)
            if s > score:
                best, score = i, s
        if best is not None and (score >= 1.3 or same(t["name"], got[best]["raw"]) >= 0.5):
            left.remove(best); out.append((t, got[best]))
        else:
            out.append((t, None))
    return out, [got[i] for i in left]


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--draft", action="store_true"); ap.add_argument("--browser", action="store_true"); ap.add_argument("--dir", default=str(ROOT / "receipts"))
    a = ap.parse_args(); folder = Path(a.dir); ans_path = folder / "answers.json"
    answers = json.loads(io.open(ans_path, encoding="utf-8").read()) if ans_path.exists() else {}
    photos = sorted(p for p in folder.iterdir() if p.suffix.lower() in EXT)
    if not photos:
        print(f"{folder} 에 영수증 사진이 없습니다."); return
    if a.draft:
        new = 0
        for p in photos:
            if p.name in answers:
                continue
            answers[p.name] = {"checked": False, "items": [{"name": it["raw"], "price": it["price"], "item": it["match"]} for it in read(p)]}; new += 1
        io.open(ans_path, "w", encoding="utf-8", newline="").write(json.dumps(answers, ensure_ascii=False, indent=1) + "\n")
        print(f"초안 {new}장을 {ans_path} 에 적었습니다. 사진과 대조해 고친 뒤 checked 를 true 로 바꿔 주세요."); return
    rows, tot = [], {"줄": 0, "찾음": 0, "가격": 0, "이름": 0, "품목": 0, "잘못": 0}
    for p in photos:
        ans = answers.get(p.name)
        if not ans or not ans.get("checked"):
            continue
        pairs, extra = pair(ans["items"], read(p))
        n = len(ans["items"]); found = [(t, g) for t, g in pairs if g]
        r = {"줄": n, "찾음": len(found), "가격": sum(g["price"] == t["price"] for t, g in found), "이름": sum(same(t["name"], g["raw"]) == 1.0 for t, g in found),
             "품목": sum(g["match"] == t["item"] for t, g in found), "잘못": len(extra)}
        for k in tot: tot[k] += r[k]
        rows.append((p.name, r))
    if not rows:
        print("checked 가 true 인 사진이 없습니다. 먼저 --draft 로 초안을 만들고 고쳐 주세요."); return
    pct = lambda x: f"{x / tot['줄'] * 100:.0f}%" if tot["줄"] else "-"
    lines = [f"# 실제 영수증 읽기 정확도", "", f"잰 날: {time.strftime('%Y-%m-%d')}. 영수증 {len(rows)}장, 품목 줄 {tot['줄']}개. 배운 이름 없이 쟀다.", "",
             "| 영수증 | 품목 줄 | 찾은 줄 | 가격 맞음 | 이름을 글자 그대로 읽음 | 시세 품목 맞춤 | 품목이 아닌데 잡은 줄 |", "|---|---|---|---|---|---|---|"]
    lines += [f"| {n} | {r['줄']} | {r['찾음']} | {r['가격']} | {r['이름']} | {r['품목']} | {r['잘못']} |" for n, r in rows]
    lines += [f"| 합계 | {tot['줄']} | {tot['찾음']} ({pct(tot['찾음'])}) | {tot['가격']} ({pct(tot['가격'])}) | {tot['이름']} ({pct(tot['이름'])}) | {tot['품목']} ({pct(tot['품목'])}) | {tot['잘못']} |", "",
              "비율은 정답의 품목 줄 수를 기준으로 한다. 시세 품목 맞춤은 시세 자료가 없는 품목을 없다고 본 것도 맞은 것으로 센다."]
    io.open(folder / "result.md", "w", encoding="utf-8", newline="").write("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
