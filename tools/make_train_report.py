"""학습 기록 화면에 보여 줄 자료(prototype/train_data.js)를 만든다.

실행: python tools/make_train_report.py   (playwright 와 Edge 가 있는 파이썬으로)
  1. train/out, out_a, out_b 의 학습 기록에서 걸음마다 잰 정확도를 뽑는다.
  2. 학습에 쓰는 만든 줄의 예시 그림을 train/.venv 의 파이썬으로 그린다.
  3. 시험 그림 몇 장을 프로토타입의 읽기 도구로 읽혀 줄 그림을 자르고, 같은 줄을 두 모델로 읽은 결과를 적는다.
AI Hub 샘플의 그림은 넣지 않는다. 다시 배포할 수 없는 자료라 개수만 적는다.
"""
import functools, http.server, io, json, re, subprocess, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
TRAIN = ROOT / "train"

# 12월 26일에 export.py --compare 와 tools/test_browser_ocr.py 로 잰 값이다. 다시 재면 여기를 고친다
COMPARE = [
    {"test": "시험 그림 열두 장, 맞게 뽑은 품목", "custom": "72개 중 72개", "ppocr": "72개 중 72개"},
    {"test": "샘플 시험 줄 1,471개, 줄 정확도", "custom": "0.776", "ppocr": "0.762"},
    {"test": "만든 줄 1,000개, 줄 정확도", "custom": "0.930", "ppocr": "0.539"},
]
RUNS = [("out", "처음 학습", 0), ("out_a", "만든 줄만 더", 8000), ("out_b", "샘플을 섞어 더", 8000)]
AIHUB = {"total": 14846, "finance": 10511, "logistics": 4335, "train": 13375, "val": 1471}
PICK = [("backend/tests/out/phone-mart-dim.jpg", 9), ("backend/tests/out/mart-photo.jpg", 5), ("backend/tests/out/phone-mock1-desk.jpg", 4)]


def curves():
    out = []
    for folder, name, start in RUNS:
        text = (TRAIN / folder / "train_log.txt").read_text(encoding="utf-8", errors="replace")
        pts, step = [], 0
        for line in text.splitlines():
            m = re.search(r"걸음 (\d+)/(\d+)", line)
            if m:
                step = int(m.group(1))
            m = re.search(r"시험\(만든 줄[^)]*\): 줄 ([\d.]+) 글자 ([\d.]+)", line)
            if m:
                pts.append({"step": start + step, "line": float(m.group(1)), "char": float(m.group(2))})
        sec = re.search(r"끝\. 가장 좋은 값 [\d.]+, (\d+)초", text)
        out.append({"name": name, "start": start, "points": pts, "seconds": int(sec.group(1)) if sec else None})
    return out


def synth_samples():
    code = r'''
import base64, io, json, random, sys
sys.stdout.reconfigure(encoding="utf-8")
from common import Synth, Image
ds, out = Synth(400, seed=11), []
for i in range(400):
    x, t = ds[i]
    if 60 < x.shape[2] < 330 and any("가" <= c <= "힣" for c in t) or (len(out) in (2, 5) and x.shape[2] < 200):
        b = io.BytesIO(); Image.fromarray(((x[0].numpy() + 1) * 127.5).astype("uint8")).save(b, "PNG")
        out.append({"text": t, "img": "data:image/png;base64," + base64.b64encode(b.getvalue()).decode()})
    if len(out) == 8: break
print(json.dumps(out, ensure_ascii=False))
'''
    r = subprocess.run([str(TRAIN / ".venv" / "Scripts" / "python.exe"), "-c", code], cwd=str(TRAIN), capture_output=True, text=True, encoding="utf-8", env={"PYTHONUTF8": "1", "SYSTEMROOT": "C:\\Windows"})
    if r.returncode:
        raise SystemExit(r.stderr[-800:])
    return json.loads(r.stdout.strip().splitlines()[-1])


JS = """async ([url, n]) => {
  const r = await BaroOCR.read(await (await fetch(url)).blob());
  const boxes = r.boxes.filter(b => /[가-힣]/.test(b.text) && b.w / b.h < 12).slice(0, 40), out = [];
  for (const b of boxes) {
    const c = document.createElement('canvas'); c.width = Math.round(b.w); c.height = Math.round(b.h);
    c.getContext('2d').drawImage(r.preview, b.x, b.y, b.w, b.h, 0, 0, c.width, c.height);
    const k = Math.min(1, 44 / c.height), s = document.createElement('canvas'); s.width = Math.round(c.width * k); s.height = Math.round(c.height * k);
    s.getContext('2d').drawImage(c, 0, 0, s.width, s.height);
    const mine = await BaroOCR.readLine(s, 'custom'), base = await BaroOCR.readLine(s, 'ppocr');
    out.push({img: s.toDataURL('image/jpeg', 0.85), custom: mine.text, ppocr: base.text});
  }
  // 두 모델이 다르게 읽은 줄을 먼저, 나머지는 위에서부터 채운다
  const diff = out.filter(o => o.custom !== o.ppocr), same = out.filter(o => o.custom === o.ppocr);
  return diff.slice(0, Math.ceil(n / 2)).concat(same).slice(0, n);
}"""


def lines():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base, out = f"http://127.0.0.1:{srv.server_port}", []
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge"); pg = b.new_page()
        pg.goto(base + "/prototype/index.html")
        for path, n in PICK:
            out += pg.evaluate(JS, [base + "/" + path, n])
        b.close()
    srv.shutdown()
    return out


def main():
    data = {"made": "2026-12-26", "compare": COMPARE, "curves": curves(), "synth": synth_samples(), "aihub": AIHUB, "lines": lines(),
            "model": {"params": "460만 개", "size": "18.6MB", "classes": 2440, "words": 283, "fonts": 5}}
    io.open(ROOT / "prototype" / "train_data.js", "w", encoding="utf-8", newline="").write("// tools/make_train_report.py 가 만든다. 직접 고치지 않는다\nwindow.BARO_TRAIN = " + json.dumps(data, ensure_ascii=False) + ";\n")
    if (ROOT / "web" / "lib" / "data").is_dir():   # Next.js 판(web)이 쓰는 같은 자료
        io.open(ROOT / "web" / "lib" / "data" / "train.json", "w", encoding="utf-8", newline="").write(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    print("만듦: prototype/train_data.js", {k: (len(v) if isinstance(v, list) else "") for k, v in data.items()}, "다르게 읽은 줄", sum(l["custom"] != l["ppocr"] for l in data["lines"]))
    for l in data["lines"]:
        print("  ", l["custom"], "|", l["ppocr"])


if __name__ == "__main__":
    main()
