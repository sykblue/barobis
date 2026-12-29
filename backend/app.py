"""바로비스 백엔드. 영수증 사진을 받아 전처리하고, 글자를 읽고, 품목과 가격을 뽑아 돌려준다.

사진은 저장하지 않는다. 남기는 것은 사용자가 고친 품목 이름뿐이다.
실행: .venv\\Scripts\\python app.py  (http://127.0.0.1:8000)
"""
import base64, time

import cv2
import numpy as np
from flask import Flask, jsonify, request
from rapidocr import LangRec, ModelType, OCRVersion, RapidOCR

import matcher
from parse import group_lines, parse_items
from preprocess import preprocess

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 12 * 1024 * 1024  # 사진은 12MB까지
# 내 PC에서 여는 프로토타입에서만 부를 수 있게 한다. null 은 파일을 직접 열었을 때다
ALLOWED = {"http://127.0.0.1:5500", "http://localhost:5500", "null"}
_engine = None


def engine():
    global _engine
    if _engine is None:
        _engine = RapidOCR(params={"Rec.lang_type": LangRec.KOREAN, "Rec.ocr_version": OCRVersion.PPOCRV5,
                                   "Rec.model_type": ModelType.MOBILE, "Global.text_score": 0.3,
                                   # 글자 방향 판별은 끈다. 짧은 줄을 거꾸로 뒤집어 읽는 일이 있었고, 영수증 사진은 대부분 바로 선 채로 찍는다
                                   "Global.use_cls": False, "Global.log_level": "warning"})
    return _engine


@app.after_request
def cors(resp):
    origin = request.headers.get("Origin")
    if origin in ALLOWED:
        resp.headers["Access-Control-Allow-Origin"] = origin
        resp.headers["Access-Control-Allow-Headers"] = "Content-Type"
        resp.headers["Vary"] = "Origin"
    return resp


@app.get("/api/health")
def health():
    return jsonify(ok=True, engine="PP-OCRv5 한글", learned=len(matcher.learned()))


def read_receipt(img_bgr):
    t0 = time.time()
    clean, steps = preprocess(img_bgr)
    t1 = time.time()
    res = engine()(clean)
    t2 = time.time()
    lines = group_lines(res.boxes, res.txts, res.scores) if res.txts else []
    items = parse_items(lines)
    for it in items:
        it["match"], it["how"] = matcher.match(it["raw"])
        it["unsure"] = it["score"] < 0.6   # 글자가 흐려 다시 봐야 하는 줄
    steps.append({"name": "글자 읽기", "detail": f"글자 상자 {len(res.txts or [])}개, 줄 {len(lines)}개"})
    steps.append({"name": "품목 뽑기", "detail": f"품목 {len(items)}개, 그중 시세 품목 {sum(1 for i in items if i['match'])}개"})
    return clean, {"items": items, "lines": lines, "steps": steps,
                   "ms": {"전처리": round((t1 - t0) * 1000), "글자 읽기": round((t2 - t1) * 1000)}}


@app.post("/api/ocr")
def ocr():
    f = request.files.get("image")
    if not f:
        return jsonify(error="사진이 없습니다"), 400
    img = cv2.imdecode(np.frombuffer(f.read(), np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        return jsonify(error="사진으로 읽을 수 없는 파일입니다"), 400
    clean, out = read_receipt(img)
    # 전처리한 모습을 화면에 보여 주기 위한 작은 미리보기. 원본과 이 그림 모두 저장하지 않는다
    small = cv2.resize(clean, None, fx=420 / clean.shape[1], fy=420 / clean.shape[1], interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", small, [cv2.IMWRITE_JPEG_QUALITY, 70])
    out["preview"] = "data:image/jpeg;base64," + base64.b64encode(buf).decode() if ok else None
    return jsonify(out)


@app.post("/api/learn")
def learn():
    pairs = (request.get_json(silent=True) or {}).get("pairs", [])
    if not isinstance(pairs, list) or len(pairs) > 100:
        return jsonify(error="pairs 는 100개 이하의 목록이어야 합니다"), 400
    return jsonify(saved=matcher.learn([p for p in pairs if isinstance(p, dict)]), learned=len(matcher.learned()))


@app.get("/api/learned")
def learned():
    return jsonify(items=matcher.learned())


if __name__ == "__main__":
    engine()  # 모델을 미리 올려 첫 요청이 느리지 않게 한다
    app.run(host="127.0.0.1", port=8000)
