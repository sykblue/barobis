"""한국소비자원 참가격(생필품 가격 정보) API 에서 가공식품과 생필품의 판매점 평균 가격을 받아 둔다.

참가격은 상품 하나의 가격을 판매점마다 따로 준다. 영수증을 읽을 때마다 부르면 하루 호출 한도(개발 계정 2,000건)를 넘기 때문에,
이 도구로 한 번에 받아 상품별 평균을 내어 파일로 남기고 화면은 그 파일을 읽는다. 조사는 격주라 자주 돌릴 필요가 없다.

쓰는 법
1. 공공데이터포털(data.go.kr)에서 "한국소비자원_생필품 가격 정보_GW"를 찾아 활용신청을 한다.
2. 마이페이지의 인증키(Decoding)를 환경변수 CHAM_KEY 에 넣는다. 키는 파일이나 코드에 적지 않는다.
     PowerShell:  $env:CHAM_KEY = "받은 키"
3. python tools\\fetch_goods.py --probe
     상품 목록 한 번, 가격 한 번만 불러 응답의 칸 이름을 보여 준다. 처음에는 이것부터 돌려 칸 이름이 아래 코드와 같은지 본다.
4. python tools\\fetch_goods.py
     상품 목록 전체와 최근 조사일의 가격을 받아 data\\goods.json 과 prototype\\goods.js 를 쓴다.
     --limit 50 을 붙이면 상품 50개만 받는다(호출 수를 아낄 때).

주의: 이 코드는 인증키 없이 쓴 것이라 실제 응답으로 확인하지 못했다. 칸 이름(goodId, goodName, goodPrice 등)은 공개된 설명을 따랐고,
다르면 --probe 결과를 보고 FIELD 를 고친다.
"""
import argparse, datetime, io, json, os, statistics, sys, time, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE = "http://openapi.price.go.kr/openApiImpl/ProductPriceInfoService/"
FIELD = {"id": "goodId", "name": "goodName", "price": "goodPrice", "store": "entpId", "day": "goodInspectDay",
         "total": "goodTotalCnt", "total_unit": "goodTotalDivCode", "small": "goodSmlclsCode", "sale": "goodDcYn", "plus": "plusoneYn"}
calls = 0


def call(op, **params):
    """API 를 한 번 부르고, 되풀이되는 묶음을 사전의 목록으로 돌려준다. 키는 어디에도 찍지 않는다."""
    global calls
    key = os.environ.get("CHAM_KEY", "").strip()
    if not key:
        sys.exit("환경변수 CHAM_KEY 가 없습니다. 이 파일 맨 위의 쓰는 법을 봐 주세요.")
    q = urllib.parse.urlencode({"ServiceKey": key, **params})
    req = urllib.request.Request(BASE + op + "?" + q, headers={"User-Agent": "Mozilla/5.0"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                body = r.read()
            break
        except Exception as e:  # 잠깐 끊긴 것일 수 있어 두 번 더 해 본다
            if attempt == 2:
                raise RuntimeError(f"{op} 호출 실패: {type(e).__name__}") from None
            time.sleep(2 + attempt * 3)
    calls += 1
    root = ET.fromstring(body)
    code = root.findtext(".//resultCode")
    if code not in (None, "00", "0", "000"):
        raise RuntimeError(f"{op} 응답 코드 {code}: {root.findtext('.//resultMsg')}")
    rows = []
    for el in root.iter():
        kids = list(el)
        if kids and all(len(k) == 0 for k in kids) and el.tag not in ("response", "header", "cmmMsgHeader"):
            row = {k.tag: (k.text or "").strip() for k in kids}
            if len(row) >= 2 and "resultCode" not in row:
                rows.append(row)
    return rows


def recent_days():
    """조사는 격주 금요일이다. 오늘부터 거슬러 금요일을 여덟 번까지 돌려준다."""
    d = datetime.date.today()
    d -= datetime.timedelta(days=(d.weekday() - 4) % 7)
    return [(d - datetime.timedelta(weeks=i)).strftime("%Y%m%d") for i in range(8)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--probe", action="store_true")
    ap.add_argument("--limit", type=int, default=0)
    a = ap.parse_args()
    F = FIELD

    goods = call("getProductInfoSvc.do")
    print(f"상품 {len(goods)}개")
    if not goods:
        sys.exit("상품 목록이 비어 있습니다.")
    if a.probe:
        print("상품 한 개의 칸:", json.dumps(goods[0], ensure_ascii=False))
    units = {}
    try:
        units = {r.get("code", ""): r.get("codeName", "") for r in call("getStandardInfoSvc.do", classCode="UT")}
    except Exception as e:
        print("단위 이름을 받지 못함:", e)

    # 가격이 있는 가장 최근 조사일을 찾는다
    first, day, sample = goods[0][F["id"]], None, []
    for d in recent_days():
        sample = call("getProductPriceInfoSvc.do", goodInspectDay=d, goodId=first)
        if sample:
            day = d
            break
    if not day:
        sys.exit("최근 여덟 주 안에 조사된 가격을 찾지 못했습니다.")
    print("조사일", day)
    if a.probe:
        print("가격 한 줄의 칸:", json.dumps(sample[0], ensure_ascii=False))
        print(f"단위 코드 {len(units)}개, 호출 {calls}번")
        return

    out, todo = {}, goods[: a.limit] if a.limit else goods
    for i, g in enumerate(todo):
        gid = g[F["id"]]
        try:
            rows = sample if gid == first else call("getProductPriceInfoSvc.do", goodInspectDay=day, goodId=gid)
        except Exception as e:
            print("  건너뜀", g.get(F["name"]), e)
            continue
        # 할인 중이거나 하나 더 주는 값은 평소 가격이 아니라 평균에서 뺀다. 그런 값뿐이면 그대로 쓴다
        ps = [int(r[F["price"]]) for r in rows if r.get(F["price"], "").isdigit() and int(r[F["price"]]) > 0]
        normal = [int(r[F["price"]]) for r in rows if r.get(F["price"], "").isdigit() and int(r[F["price"]]) > 0 and r.get(F["sale"]) != "Y" and r.get(F["plus"]) != "Y"]
        use = normal if len(normal) >= 3 else ps
        if len(use) < 3:
            continue  # 판매점이 셋도 안 되면 평균이라 부르기 어렵다
        out[gid] = {"name": g.get(F["name"], ""), "amount": g.get(F["total"], ""), "unit": units.get(g.get(F["total_unit"], ""), g.get(F["total_unit"], "")),
                    "small": g.get(F["small"], ""), "price": round(statistics.mean(use)), "low": min(use), "high": max(use), "stores": len(use)}
        if (i + 1) % 50 == 0:
            print(f"  {i + 1}/{len(todo)}  호출 {calls}번")
        time.sleep(0.15)

    data = {"_설명": "한국소비자원 참가격 생필품 가격 정보. 상품별로 조사 판매점의 평균 가격을 낸 값이다. tools/fetch_goods.py 가 만든다.",
            "day": f"{day[:4]}-{day[4:6]}-{day[6:]}", "goods": out}
    io.open(ROOT / "data" / "goods.json", "w", encoding="utf-8").write(json.dumps(data, ensure_ascii=False, indent=1))
    io.open(ROOT / "prototype" / "goods.js", "w", encoding="utf-8").write("window.BARO_GOODS=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";")
    print(f"상품 {len(out)}개의 평균을 적었습니다. 조사일 {data['day']}, 호출 {calls}번")


if __name__ == "__main__":
    main()
