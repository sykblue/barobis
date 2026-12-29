"""시험용 그림을 서버 없이 읽혀 보고 정답과 비교한다. 실행: .venv\\Scripts\\python tests\\run_samples.py"""
import sys, numpy as np, cv2
from pathlib import Path
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE.parent))
import app, matcher
matcher.DB = HERE / "out" / "test.sqlite3"; matcher.DB.unlink(missing_ok=True)   # 시험은 배운 내용 없이 한다
MART = {"깐마": (3980, "마늘"), "대파": (5360, "대파"), "사과": (9900, "사과"), "양파": (4200, "양파"), "우유": (2980, "우유"), "애호박": (1980, "애호박"), "종량제": (490, "")}
MOCK1 = {"깐마늘": (3980, "마늘"), "대파": (2680, "대파"), "양파": (4200, "양파"), "사과": (9900, "사과"), "새우깡": (1500, "")}
MOCK2 = {"배추": (4480, "배추"), "감자": (3300, "감자"), "당근": (2150, "당근"), "바나나": (3980, "바나나"), "우유": (2980, "우유")}
P = HERE.parent.parent / "prototype" / "samples"
CASES = [(P / "mock-receipt-1.png", MOCK1), (P / "mock-receipt-2.png", MOCK2), (HERE / "out/mock-1-photo.jpg", MOCK1), (HERE / "out/mock-2-photo.jpg", MOCK2),
         (HERE / "out/mart-clean.png", MART), (HERE / "out/mart-photo.jpg", MART), (HERE / "out/mart-photo-hard.jpg", MART)]
verbose = "-v" in sys.argv
for path, truth in CASES:
    img = cv2.imdecode(np.fromfile(str(path), np.uint8), cv2.IMREAD_COLOR)
    clean, out = app.read_receipt(img)
    cv2.imencode(".jpg", clean)[1].tofile(str(HERE / "out" / ("pre-" + path.stem + ".jpg")))
    ok_price = ok_match = 0; extra = []
    for it in out["items"]:
        key = next((k for k in truth if k in it["raw"].replace(" ", "")), None)
        if key is None: extra.append(it["raw"]); continue
        ok_price += it["price"] == truth[key][0]; ok_match += it["match"] == truth[key][1]
    print(f"{path.name:24} 품목 {len(out['items']) - len(extra)}/{len(truth)}  가격 맞음 {ok_price}  품목 맞춤 {ok_match}  잘못 잡은 줄 {extra}  {out['ms']}")
    if verbose:
        for s in out["steps"]: print("    ", s["name"], "|", s["detail"])
        for it in out["items"]: print("       ", it)
        for l in out["lines"]: print("      ·", l["text"], l["score"])
