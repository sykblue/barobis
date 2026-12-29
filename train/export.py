"""학습한 모델을 브라우저에서 쓸 수 있는 ONNX 파일로 내보내고, 지금 쓰는 PP-OCR 한글 모델과 같은 줄로 견준다.

실행: .venv\\Scripts\\python export.py            (out\\best.pt → out\\rec_custom.onnx, out\\custom_dict.txt)
      .venv\\Scripts\\python export.py --compare  (두 모델의 정확도를 나란히 적는다)
"""
import argparse

import numpy as np
import onnxruntime as ort
import torch

from common import CHARS, HERE, ROOT, MIN_W, H, Reader, Real, Synth, edit_distance


class WithSoftmax(torch.nn.Module):
    """ocr.js 는 칸마다 글자별 확률을 받는다. PP-OCR 모델과 같은 모양으로 맞춘다."""
    def __init__(self, m):
        super().__init__(); self.m = m

    def forward(self, x):
        return self.m(x).softmax(2)


def export():
    out = OUT; ck = torch.load(out / "best.pt", map_location="cpu")
    model = Reader(); model.load_state_dict(ck["model"]); model.eval()
    torch.onnx.export(WithSoftmax(model), torch.zeros(1, 3, H, MIN_W), str(out / "rec_custom.onnx"), input_names=["x"], output_names=["probs"],
                      dynamic_axes={"x": {0: "n", 3: "w"}, "probs": {0: "n", 1: "t"}}, opset_version=17, dynamo=False)
    (out / "custom_dict.txt").write_text("\n".join(CHARS), encoding="utf-8", newline="")     # ocr.js 가 맨 앞에 빈칸 표시, 맨 뒤에 띄어쓰기를 붙인다
    print(f"내보냄: out\\rec_custom.onnx ({(out / 'rec_custom.onnx').stat().st_size / 1e6:.1f}MB), out\\custom_dict.txt (학습 {ck['step']}걸음, 시험 값 {ck['best']:.3f})")


def read(sess, chars, x):
    """ocr.js 의 글자 읽기와 같은 순서: 폭을 320까지 0으로 채우고, 칸마다 가장 높은 글자를 골라 CTC 로 푼다."""
    w = x.shape[2]; W = max(MIN_W, (w + 3) // 4 * 4)
    inp = np.zeros((1, 3, H, W), np.float32); inp[0, :, :, :w] = x
    ids = sess.run(None, {sess.get_inputs()[0].name: inp})[0][0].argmax(1)
    text, last = "", 0
    for i in ids:
        if i != 0 and i != last:
            text += chars[i]
        last = i
    return text


def compare():
    out = OUT
    mine = ort.InferenceSession(str(out / "rec_custom.onnx")); mine_chars = [""] + (out / "custom_dict.txt").read_text(encoding="utf-8").split("\n") + [" "]
    base = ort.InferenceSession(str(ROOT / "prototype" / "models" / "rec_ko.onnx")); base_chars = [""] + (ROOT / "prototype" / "models" / "ko_dict.txt").read_text(encoding="utf-8").split("\n") + [" "]
    sets = [("만든 줄 1,000개", Synth(1000, seed=2))]
    for folder, label in (("real", "실제 영수증 줄"), ("aihub", "AI Hub 샘플 줄")):
        ds = Real("val", folder)
        if len(ds):
            sets.append((f"{label} {len(ds)}개", ds))
    print(f"{'시험 묶음':16} {'모델':14} 줄 정확도  글자 정확도")
    for name, ds in sets:
        for label, sess, chars in (("직접 학습", mine, mine_chars), ("PP-OCR 한글", base, base_chars)):
            ok = chars_n = wrong = 0
            for i in range(len(ds)):
                x, t = ds[i]; got = read(sess, chars, x.numpy())
                ok += got == t; chars_n += len(t); wrong += edit_distance(got, t)
            print(f"{name:16} {label:14} {ok / len(ds):.3f}     {1 - wrong / chars_n:.3f}")
    print("만든 줄은 직접 학습한 모델이 배운 것과 같은 방식으로 만든 그림이라 그 모델에 유리하다. 실제 줄의 숫자만 믿을 수 있다.")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--compare", action="store_true"); ap.add_argument("--dir", default="out", help="모델이 있는 폴더"); a = ap.parse_args()
    OUT = HERE / a.dir
    if not (OUT / "rec_custom.onnx").exists() or not a.compare:
        export()
    if a.compare:
        compare()
