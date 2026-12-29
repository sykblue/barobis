"""실제 영수증 사진에서 글자 줄을 잘라 학습 자료로 만든다. 읽은 글자를 초안으로 적어 주므로 사람은 틀린 곳만 고치면 된다.

실행(읽기 서버의 파이썬으로): ..\\backend\\.venv\\Scripts\\python cut_lines.py
  receipts 폴더의 사진마다 줄 그림을 data\\real\\ 에 저장하고 data\\real\\labels.tsv 에 한 줄씩 적는다.
  labels.tsv 는 "그림 이름<탭>글자<탭>확인" 이다. 그림을 보고 글자를 고친 뒤 확인 칸을 1로 바꾼 줄만 학습에 쓴다.
  카드 번호처럼 남기고 싶지 않은 줄은 그림과 그 줄을 지운다.

줄 그림에는 카드 번호와 매장 정보가 들어 있을 수 있다. data 폴더는 저장소와 배포에 올리지 않는다.
"""
import sys
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT / "backend"))
EXT = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


def main():
    import app
    from preprocess import preprocess
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "receipts"
    out = HERE / "data" / "real"; out.mkdir(parents=True, exist_ok=True)
    tsv = out / "labels.tsv"
    done = {line.split("\t")[0] for line in tsv.read_text(encoding="utf-8").splitlines()} if tsv.exists() else set()
    photos = sorted(p for p in src.iterdir() if p.suffix.lower() in EXT)
    if not photos:
        print(f"{src} 에 영수증 사진이 없습니다."); return
    new = 0
    with tsv.open("a", encoding="utf-8", newline="\n") as f:
        for p in photos:
            if any(d.startswith(p.stem + "_") for d in done):
                continue                                                    # 이미 자른 사진은 건너뛴다
            img = cv2.imdecode(np.fromfile(str(p), np.uint8), cv2.IMREAD_COLOR)
            if img is None:
                print("열 수 없음:", p.name); continue
            clean, _ = preprocess(img)
            res = app.engine()(clean)
            for i, (box, txt) in enumerate(zip(res.boxes if res.txts else [], res.txts or [])):
                xs, ys = [q[0] for q in box], [q[1] for q in box]
                x0, x1, y0, y1 = int(max(0, min(xs))), int(max(xs)), int(max(0, min(ys))), int(max(ys))
                if x1 - x0 < 8 or y1 - y0 < 8:
                    continue
                name = f"{p.stem}_{i:03d}.png"
                cv2.imencode(".png", clean[y0:y1, x0:x1])[1].tofile(str(out / name))
                f.write(f"{name}\t{txt.strip()}\t0\n"); new += 1
    print(f"줄 그림 {new}개를 {out} 에 저장했습니다. labels.tsv 를 열어 글자를 고치고 확인 칸을 1로 바꿔 주세요.")


if __name__ == "__main__":
    main()
