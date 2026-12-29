"""시험용 그림 만들기. 실제 영수증이 아니라, 대형마트 형식을 흉내 내고 사진처럼 망가뜨린 것이다."""
import sys, numpy as np, cv2
from pathlib import Path
HERE = Path(__file__).resolve().parent; OUT = HERE / "out"

def photo_like(img, angle, seed):
    rng = np.random.default_rng(seed); h, w = img.shape[:2]
    pad = cv2.copyMakeBorder(img, 60, 60, 60, 60, cv2.BORDER_CONSTANT, value=(70, 80, 90))      # 책상 위에 놓인 모습
    H, W = pad.shape[:2]
    pad = cv2.warpAffine(pad, cv2.getRotationMatrix2D((W / 2, H / 2), angle, 1), (W, H), borderValue=(70, 80, 90))
    shade = np.linspace(1.0, 0.55, W, dtype=np.float32)[None, :, None] * np.linspace(1.0, 0.8, H, dtype=np.float32)[:, None, None]  # 한쪽 그림자
    out = pad.astype(np.float32) * shade
    out = out * 0.75 + 255 * 0.12                                                              # 감열지처럼 흐리게
    out = cv2.GaussianBlur(out, (0, 0), 1.1) + rng.normal(0, 6, out.shape)
    out = cv2.resize(np.clip(out, 0, 255).astype(np.uint8), None, fx=0.8, fy=0.8, interpolation=cv2.INTER_AREA)
    return out

if __name__ == "__main__":
    src = cv2.imdecode(np.fromfile(sys.argv[1], np.uint8), cv2.IMREAD_COLOR)
    for name, ang, seed in (("mart-clean", 0, 0), ("mart-photo", 4.0, 1), ("mart-photo-hard", -7.5, 2)):
        img = src if ang == 0 else photo_like(src, ang, seed)
        cv2.imencode(".jpg" if ang else ".png", img, [cv2.IMWRITE_JPEG_QUALITY, 72])[1].tofile(str(OUT / (name + (".jpg" if ang else ".png"))))
    for n in (1, 2):
        m = cv2.imdecode(np.fromfile(str(HERE.parent.parent / "prototype" / "samples" / f"mock-receipt-{n}.png"), np.uint8), cv2.IMREAD_COLOR)
        cv2.imencode(".jpg", photo_like(m, 5.0 if n == 1 else -3.0, n + 5), [cv2.IMWRITE_JPEG_QUALITY, 72])[1].tofile(str(OUT / f"mock-{n}-photo.jpg"))
