"""사진 전처리: 글자를 읽기 전에 사진을 읽기 좋게 다듬는다.

순서는 크기 맞추기, 그림자 걷어내기, 기울기 바로잡기, 대비 올리기다.
각 단계에서 무엇을 했는지 steps에 적어 돌려준다. 화면에서 그대로 보여 주기 위해서다.
"""
import cv2
import numpy as np

TARGET_WIDTH = 1400  # 글자 높이가 너무 작으면 못 읽는다. 좁은 사진은 이 폭까지 키운다
MAX_SIDE = 2600      # 너무 큰 사진은 느려지기만 하므로 줄인다


def _resize(img, steps):
    h, w = img.shape[:2]
    scale = 1.0
    if w < TARGET_WIDTH:
        scale = min(3.0, TARGET_WIDTH / w)
    if max(h, w) * scale > MAX_SIDE:
        scale = MAX_SIDE / max(h, w)
    if abs(scale - 1) > 0.05:
        img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC if scale > 1 else cv2.INTER_AREA)
    steps.append({"name": "크기 맞추기", "detail": f"{w}×{h} → {img.shape[1]}×{img.shape[0]}"})
    return img


def _remove_shadow(gray, steps):
    # 사진을 크게 흐려서 배경 밝기만 남기고, 원본을 그 값으로 나눈다. 한쪽이 어두운 사진이 고르게 밝아진다
    k = max(31, (min(gray.shape) // 12) | 1)
    bg = cv2.medianBlur(cv2.dilate(gray, np.ones((7, 7), np.uint8)), k)
    out = cv2.divide(gray, bg, scale=255)
    before, after = float(gray.std()), float(out.std())
    steps.append({"name": "그림자 걷어내기", "detail": f"밝기 편차 {before:.0f} → {after:.0f}"})
    return out


def _deskew(gray, steps):
    # 글자 줄은 가로로 길다. 가로에 가까운 선들의 기울기 가운데값을 사진의 기울기로 본다
    edges = cv2.Canny(gray, 60, 180)
    edges = cv2.dilate(edges, cv2.getStructuringElement(cv2.MORPH_RECT, (25, 1)))
    lines = cv2.HoughLinesP(edges, 1, np.pi / 360, threshold=120, minLineLength=gray.shape[1] // 5, maxLineGap=20)
    angle = 0.0
    if lines is not None:
        angs = [np.degrees(np.arctan2(y2 - y1, x2 - x1)) for x1, y1, x2, y2 in np.asarray(lines).reshape(-1, 4)]
        angs = [a for a in angs if abs(a) < 20]
        if len(angs) >= 5:
            angle = float(np.median(angs))
    if 0.4 < abs(angle) < 20:
        h, w = gray.shape
        m = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
        gray = cv2.warpAffine(gray, m, (w, h), flags=cv2.INTER_CUBIC, borderValue=255)
        steps.append({"name": "기울기 바로잡기", "detail": f"{angle:+.1f}도 돌림"})
    else:
        steps.append({"name": "기울기 바로잡기", "detail": "기울지 않아 그대로 둠"})
    return gray


def _contrast(gray, steps):
    out = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(gray)
    steps.append({"name": "대비 올리기", "detail": "흐린 글자를 진하게"})
    return out


def preprocess(img_bgr):
    """BGR 사진을 받아 다듬은 사진과 단계 기록을 돌려준다."""
    steps = []
    img = _resize(img_bgr, steps)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    gray = _remove_shadow(gray, steps)
    gray = _deskew(gray, steps)
    gray = _contrast(gray, steps)
    return cv2.cvtColor(gray, cv2.COLOR_GRAY2BGR), steps
