"""품목표(data/items.json)와 시세 자료로 화면과 백엔드가 쓰는 파일을 만든다.

실행: python tools/build_data.py            지금 시세를 받아 온다
      python tools/build_data.py 파일.json   받아 둔 시세 파일을 쓴다

만드는 파일
  prototype/data.js      화면이 쓰는 품목표와, 시세를 못 불러올 때 쓰는 저장해 둔 값
  backend/items.json     백엔드가 쓰는 품목과 별칭
  backend/block.json     백엔드가 쓰는 걸러 낼 낱말
"""
import io, json, re, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = "https://portfolio-2026-guide.vercel.app/api/kamis-all"   # 전 품목, 전국 평균. 인증키는 그쪽 서버에만 있다
UNIT = re.compile(r"^(\d+(?:\.\d+)?)\s*(kg|g|L|ml|개|포기|구|마리|손|장)$", re.I)


def base(unit):
    """KAMIS 단위를 (기준 양, 화면 단위)로 바꾼다. 1kg 은 (1000, g), 10개 는 (10, 개)."""
    m = UNIT.match(unit.strip())
    if not m:
        return None
    n, u = float(m.group(1)), m.group(2).lower()
    return {"kg": (n * 1000, "g"), "l": (n * 1000, "ml")}.get(u, (n, u))


def main():
    src = json.loads(io.open(ROOT / "data" / "items.json", encoding="utf-8").read())
    if len(sys.argv) > 1:
        raw = json.loads(io.open(sys.argv[1], encoding="utf-8").read())
    else:
        raw = json.loads(urllib.request.urlopen(urllib.request.Request(SRC, headers={"user-agent": "barobis-build"}), timeout=20).read().decode("utf-8"))
    retail = [x for x in raw["price"] if x["product_cls_code"] == "01"]
    need = sorted({k for it in src["items"].values() for k in it["k"]} | {it["pick"]["k"] for it in src["items"].values() if "pick" in it})
    snap, missing = {}, []
    for x in retail:
        if any(x["productName"].startswith(k) for k in need) and x["productName"] not in snap and base(x["unit"]):
            price = next((int(v.replace(",", "")) for v in (x.get("dpr1"), x.get("dpr2")) if re.fullmatch(r"[\d,]+", str(v))), None)
            if price:
                snap[x["productName"]] = {"unit": x["unit"], "price": price, "day": x["lastest_day"]}
    for name, it in src["items"].items():
        if not any(p.startswith(k) for k in it["k"] for p in snap):
            missing.append(name)
    data = {"block": src["block"], "items": {n: {"k": it["k"], "alias": it["alias"], **({"pick": it["pick"]} if "pick" in it else {})} for n, it in src["items"].items()}, "snapshot": snap,
            "snapshotDay": max(v["day"] for v in snap.values())}
    io.open(ROOT / "prototype" / "data.js", "w", encoding="utf-8", newline="").write(
        "// tools/build_data.py 가 만든 파일. 손으로 고치지 않는다. 품목표는 data/items.json 에 있다.\n"
        "// snapshot 은 농산물유통정보(KAMIS) 일일 소매 평균을 받아 둔 값이고, 시세를 새로 못 불러올 때만 쓴다.\nwindow.BARO_DATA=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n")
    # Next.js 판(web)이 쓰는 같은 자료. 화면 코드가 JSON 으로 바로 읽는다
    if (ROOT / "web" / "lib" / "data").is_dir():
        io.open(ROOT / "web" / "lib" / "data" / "baro-data.json", "w", encoding="utf-8", newline="").write(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    io.open(ROOT / "backend" / "items.json", "w", encoding="utf-8", newline="").write(json.dumps({n: it["alias"] for n, it in src["items"].items()}, ensure_ascii=False, indent=1) + "\n")
    io.open(ROOT / "backend" / "block.json", "w", encoding="utf-8", newline="").write(json.dumps(src["block"], ensure_ascii=False) + "\n")
    print(f"품목 {len(src['items'])}개, 시세를 찾은 KAMIS 품목 {len(snap)}개, 기준일 {data['snapshotDay']}")
    if missing:
        print("시세를 못 찾은 품목:", ", ".join(missing))


if __name__ == "__main__":
    main()
