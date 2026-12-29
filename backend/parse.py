"""글자 상자를 줄로 묶고, 줄에서 품목과 가격을 뽑는다."""
import re

# 품목이 아닌 줄. 합계와 결제 쪽 낱말이다
# 영수증은 글자 사이를 벌려 찍는 일이 많아(면 세 물 품) 글자 사이의 빈칸을 허용한다
def _sp(words): return "|".join(r"\s*".join(w) for w in words.split("|"))
SKIP = re.compile(_sp("합계|총액|총구매|부가세|과세|면세|물품|결제|카드|현금|받은|받을|거스름|사업자|대표|전화|영수증|감사|매장|일시|승인|포인트|적립|할인|쿠폰|주소|교환|환불|상품명|단가|수량|금액|계산원|바코드|가맹점|거래|단말기|판매금액|봉사료") + "|TEL|POS", re.I)
STOP = re.compile(_sp("합계|총액|결제금액|결제대상|받을금액|총구매|면세물품|과세물품|부가세|판매금액"))  # 이 줄부터는 품목이 끝난 것으로 본다
MINUS = re.compile(r"-\s*\d{1,3}(?:[,.]\s?\d{3})*\s*원?\s*$")  # 끝이 빼기 금액인 줄은 할인이다. 품목이 아니다
PRICE = r"\d{1,3}(?:[,.]\s?\d{3})+|\d{3,6}"
HANGUL = re.compile(r"[가-힣]")


def group_lines(boxes, txts, scores):
    """글자 상자를 같은 높이끼리 한 줄로 묶는다. 영수증은 이름과 가격이 따로 잡히기 때문이다."""
    cells = []
    for box, txt, sc in zip(boxes, txts, scores):
        ys = [p[1] for p in box]; xs = [p[0] for p in box]
        cells.append({"x": min(xs), "y": (min(ys) + max(ys)) / 2, "h": max(ys) - min(ys), "t": txt.strip(), "s": float(sc)})
    cells.sort(key=lambda c: c["y"])
    lines = []
    for c in cells:
        if lines and abs(c["y"] - lines[-1]["y"]) < 0.6 * max(c["h"], lines[-1]["h"]):
            ln = lines[-1]; ln["cells"].append(c)
            ln["y"] = sum(x["y"] for x in ln["cells"]) / len(ln["cells"]); ln["h"] = max(ln["h"], c["h"])
        else:
            lines.append({"y": c["y"], "h": c["h"], "cells": [c]})
    out = []
    for ln in lines:
        cs = sorted(ln["cells"], key=lambda c: c["x"])
        out.append({"text": "  ".join(c["t"] for c in cs), "score": round(min(c["s"] for c in cs), 2)})
    return out


def _num(s):
    return int(re.sub(r"\D", "", s))


def _numbers_at_end(text):
    """줄 끝에 붙은 숫자들을 뒤에서부터 모은다. 예: 2,680  2  5,360"""
    nums, rest = [], text.rstrip(" 원")
    while True:
        m = re.search(r"(?:^|\s)(" + PRICE + r"|\d{1,2})\s*$", rest)
        if not m:
            break
        nums.insert(0, _num(m.group(1))); rest = rest[:m.start()].rstrip(" 원")
    return rest.strip(), nums


def _clean_name(name):
    name = re.sub(r"^\s*(?:\d{1,3}\s*\*\s*|\d{1,3}[.)]?\s+|\d{3}(?=[가-힣A-Za-z(])|0\d(?=[가-힣(])|[*#▶·\-]+\s*)", "", name)  # 앞의 순번과 기호. 001국산 처럼 붙어 읽힌 것도 뗀다
    name = re.sub(r"\b\d{8,14}\b", "", name)                          # 바코드 숫자
    return name.strip(" .-_:|*")


def _price_qty(nums):
    """끝의 숫자들에서 금액과 수량을 고른다. 단가 × 수량 = 금액이면 그 셋으로 본다."""
    big = [n for n in nums if n >= 100]
    if not big:
        return None, 1
    if len(nums) >= 3 and nums[-3] * nums[-2] == nums[-1] and 0 < nums[-2] < 100:
        return nums[-1], nums[-2]
    return big[-1], 1


def parse_items(lines):
    """줄 목록에서 품목을 뽑는다. 이름과 가격이 한 줄인 영수증과, 이름 아랫줄에 숫자가 오는 영수증을 둘 다 본다."""
    items, pending = [], None
    for ln in lines:
        text = ln["text"].strip()
        if not text:
            continue
        if STOP.search(text) and items:
            break
        if SKIP.search(text):
            pending = None
            continue
        if MINUS.search(text):   # 할인 줄은 품목이 아니다. 바로 앞 품목에서 그만큼 빼서 실제로 낸 값으로 맞추고, 기다리던 이름은 그대로 둔다
            d = int(re.sub(r"\D", "", re.search(r"-\s*([\d,.\s]+)원?\s*$", text).group(1)) or 0)
            if items and pending is None and 0 < d < items[-1]["price"]:
                items[-1]["price"] -= d
                items[-1]["discount"] = items[-1].get("discount", 0) + d
            continue
        if re.search(r"[:：]", re.sub(r"\d{1,2}:\d{2}", "", text)):   # 이름표: 값 꼴의 줄은 품목이 아니다. 시각의 쌍점은 빼고 본다
            pending = None
            continue
        name, nums = _numbers_at_end(text)
        name = _clean_name(name)
        price, qty = _price_qty(nums)
        has_name = bool(HANGUL.search(name))
        if has_name and price and 100 <= price <= 500000:
            items.append({"raw": name, "price": price, "qty": qty, "score": ln["score"]})
            pending = None
        elif (has_name or (ln["score"] < 0.6 and re.search(r"[A-Za-z가-힣]", name))) and not price:
            pending = {"raw": name, "score": ln["score"]}        # 이름만 있는 줄. 다음 줄의 숫자를 기다린다
        elif not has_name and price and pending and 100 <= price <= 500000:
            items.append({"raw": pending["raw"], "price": price, "qty": qty, "score": min(pending["score"], ln["score"])})
            pending = None
        elif not has_name and price and 100 <= price <= 500000 and len(nums) >= 1 and not re.search(r"[:/\-]", name):
            # 가격은 읽었는데 이름을 못 읽은 줄. 버리지 않고 이름을 비워 둔 채 넘겨 사용자가 채우게 한다
            items.append({"raw": "", "price": price, "qty": qty, "score": 0.0})
            pending = None
        else:
            pending = None
    return items
