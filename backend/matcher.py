"""영수증에 적힌 이름을 시세 품목에 맞춘다. 사용자가 고친 내용을 저장해 두고 다음부터 먼저 쓴다."""
import json, os, re, sqlite3, time
from difflib import SequenceMatcher
from pathlib import Path

HERE = Path(__file__).resolve().parent
ITEMS = json.loads((HERE / "items.json").read_text(encoding="utf-8"))
BLOCK = json.loads((HERE / "block.json").read_text(encoding="utf-8"))   # 가공식품과 생활용품을 걸러 내는 낱말
# 배운 내용은 프로젝트 폴더 밖(사용자 폴더의 .barovis)에 둔다. 폴더 안에 두면 파일이 바뀔 때마다
# VS Code 라이브 서버가 화면을 새로 고쳐서, 결과 화면이 처음으로 돌아가 버린다. 시험할 때는 BAROVIS_DB 로 다른 파일을 쓴다
DB = Path(os.environ.get("BAROVIS_DB") or Path.home() / ".barovis" / "learned.sqlite3")
DB.parent.mkdir(parents=True, exist_ok=True)
UNIT = r"(?:kg|g|ml|l|개|입|통|단|포기|송이|봉|팩|묶음|망|박스|구|마리|미|과|알|줄|손|장|매)"


def core(name):
    """이름에서 양, 원산지 표시, 기호를 걷어 낸다. 깐마늘 300g 과 깐마늘300G(국산) 이 같은 이름이 되게 한다."""
    s = name.lower()
    s = re.sub(r"\(.*?\)|\[.*?\]", "", s)
    s = re.sub(r"\d+(?:\.\d+)?\s*" + UNIT, "", s)
    s = re.sub(r"국산|국내산|수입|행사|특가|gap|친환경|유기농|무농약", "", s)
    return re.sub(r"[^0-9a-z가-힣]", "", s)


def _db():
    con = sqlite3.connect(DB)
    con.execute("create table if not exists learned (core text primary key, raw text, match text, count integer, updated integer)")
    return con


def learn(pairs):
    """[{raw, match}] 를 저장한다. match 가 빈 글자면 시세 자료가 없는 품목으로 배운다."""
    saved = 0
    with _db() as con:
        for p in pairs:
            key = core(p.get("raw", "")); match = p.get("match", "")
            if len(key) < 2 or (match and match not in ITEMS):
                continue
            con.execute("insert into learned values (?,?,?,1,?) on conflict(core) do update set raw=excluded.raw, match=excluded.match, count=count+1, updated=excluded.updated",
                        (key, p["raw"][:60], match, int(time.time())))
            saved += 1
    return saved


def learned():
    with _db() as con:
        return [{"raw": r, "match": m, "count": c} for r, m, c in con.execute("select raw, match, count from learned order by updated desc")]


def _bigrams(s):
    return {s[i:i + 2] for i in range(len(s) - 1)} or {s}


def _similar(a, b):
    # 두 글자씩 끊어 겹치는 정도와, 글자 순서대로 겹치는 정도 가운데 큰 쪽을 쓴다
    x, y = _bigrams(a), _bigrams(b)
    return max(2 * len(x & y) / (len(x) + len(y)), SequenceMatcher(None, a, b).ratio())


def _blocked(key, item):
    """걸러 낼 낱말을 품목 이름을 뺀 나머지에서 찾는다. 오이맛고추의 맛 때문에 걸러지지 않게 한다."""
    rest = key
    for a in sorted(ITEMS.get(item, []), key=len, reverse=True):
        rest = rest.replace(a, " ")
    names = ITEMS.get(item, [])
    # 마늘쫑, 흑마늘처럼 품목 이름을 품은 낱말은 이름 전체에서 찾는다
    return any(b in rest or (b in key and any(b != n and n in b for n in names)) for b in BLOCK)


def by_name(key):
    """이름에 들어 있는 별칭 가운데 가장 긴 것을 고른다. 양배추가 배추로, 바나나우유가 바나나로 가지 않게 한다."""
    best, size = set(), 0
    for item, aliases in ITEMS.items():
        for a in aliases:
            # 한 글자 이름(무, 배, 쌀, 귤)은 이름 전체가 같을 때만 맞춘다
            if (key != a) if len(a) == 1 else (a not in key):
                continue
            if len(a) > size:
                best, size = {item}, len(a)
            elif len(a) == size:
                best.add(item)
    if len(best) != 1:
        return "", bool(best)
    item = next(iter(best))
    return ("", True) if _blocked(key, item) else (item, False)


def match(name):
    """(품목, 어떻게 맞췄는지) 를 돌려준다. 순서는 배운 이름, 이름에 들어 있는 낱말, 비슷한 이름이다."""
    key = core(name)
    if not key:
        return "", "못 맞춤"
    with _db() as con:
        rows = con.execute("select core, match from learned").fetchall()
    by_alias, stop = by_name(key)
    for c, m in rows:
        if c == key:
            # 배운 내용이 규칙과 같으면 굳이 배운 이름이라고 알리지 않는다. 사용자가 고쳐 준 경우에만 알린다
            return m, ("이름에 들어 있음" if m and m == by_alias else "배운 이름" if m or by_alias else "못 맞춤")
    if by_alias:
        return by_alias, "이름에 들어 있음"
    if stop or _blocked(key, ""):
        return "", "못 맞춤"          # 가공식품으로 보이거나 여러 품목에 걸린 이름은 비슷한 이름으로도 맞추지 않는다
    # 글자 읽기가 한두 글자 틀린 경우. 두 글자씩 끊어 얼마나 겹치는지 본다
    best, score = "", 0.0
    for c, m in rows:
        s = _similar(key, c) if len(c) >= 3 and len(key) >= 3 else 0
        if s > score:
            best, score = m, s
    for item, aliases in ITEMS.items():
        for a in aliases:
            if len(a) >= 3 and len(key) >= 3:
                s = _similar(key, a)
                if s > score:
                    best, score = item, s
    if score >= 0.65:
        return best, "비슷한 이름"
    return "", "못 맞춤"
