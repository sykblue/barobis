"""백엔드 matcher.py 로 같은 이름 시험을 돌린다. 실행: backend\\.venv\\Scripts\\python tools\\test_match.py"""
import io, os, sys, tempfile
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
os.environ["BAROVIS_DB"] = str(Path(tempfile.mkdtemp()) / "t.sqlite3")   # 배운 내용 없이 시험한다
sys.path.insert(0, str(ROOT / "backend"))
import matcher
rows = [l.split("\t") for l in io.open(ROOT / "data" / "name_tests.tsv", encoding="utf-8").read().splitlines() if l and not l.startswith("#")]
bad = [(r[0], matcher.match(r[0]), r[1] if len(r) > 1 else "") for r in rows]
bad = [b for b in bad if b[1][0] != b[2]]
print(f"이름 {len(rows)}개 중 {len(rows) - len(bad)}개 맞음")
for n, got, want in bad:
    print(f"  {n}  →  {got[0] or '(없음)'} [{got[1]}]   맞는 답: {want or '(없음)'}")
