"""AI Hub OCR 샘플(금융, 물류 서류)의 글자 상자를 잘라 학습 자료로 바꾼다.

실행: .venv\\Scripts\\python aihub_lines.py ["영수증 샘플"]
  샘플 폴더의 01.원천데이터 그림과 02.라벨링데이터 라벨을 짝지어, 글자 상자마다 줄 그림을 data\\aihub\\ 에 저장하고 labels.tsv 에 적는다.
  라벨은 사람이 이미 확인한 것이라 확인 칸을 1로 적는다. 글자표에 없는 글자가 든 상자는 뺀다.
이 샘플은 영수증이 아니다. 금융 쪽은 서식에 손으로 쓴 글씨이고 물류 쪽은 영문 인쇄 글씨다.
"""
import json, sys
from pathlib import Path

from PIL import Image

from common import C2I, HERE


def main():
    src = HERE / (sys.argv[1] if len(sys.argv) > 1 else "영수증 샘플")
    out = HERE / "data" / "aihub"; out.mkdir(parents=True, exist_ok=True)
    pngs = {p.stem: p for p in (src / "01.원천데이터").rglob("*.png")}
    rows, skipped, kinds = [], 0, {}
    for j in sorted((src / "02.라벨링데이터").rglob("*.json")):
        if j.stem not in pngs:
            continue                                            # 라벨만 있고 그림이 없는 것
        d = json.loads(j.read_text(encoding="utf-8"))
        kind = "물류" if "물류" in str(j) else "금융"
        img = Image.open(pngs[j.stem]).convert("L")
        for n, b in enumerate(d.get("bbox", [])):
            text = str(b.get("data", "")).strip()
            x0, x1, y0, y1 = min(b["x"]), max(b["x"]), min(b["y"]), max(b["y"])
            if not text or x1 - x0 < 8 or y1 - y0 < 8 or any(c != " " and c not in C2I for c in text):
                skipped += 1; continue
            pad = max(2, (y1 - y0) // 8)                        # 글자 찾기 모델이 잡는 상자처럼 둘레를 조금 넓힌다
            name = f"{j.stem}_{n:03d}.png"
            img.crop((max(0, x0 - pad), max(0, y0 - pad), min(img.width, x1 + pad), min(img.height, y1 + pad))).save(out / name)
            rows.append(f"{name}\t{text}\t1"); kinds[kind] = kinds.get(kind, 0) + 1
    (out / "labels.tsv").write_text("\n".join(rows) + "\n", encoding="utf-8", newline="\n")
    print(f"줄 그림 {len(rows)}개를 {out} 에 저장했습니다. {kinds}, 뺀 상자 {skipped}개")


if __name__ == "__main__":
    main()
