"""영수증 글자 읽기 모델을 학습할 때 같이 쓰는 것들: 글자표, 모델, 학습 그림 만들기."""
import json, random
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
H = 48          # 줄 그림의 높이. 브라우저 읽기 도구(prototype/ocr.js)가 넣어 주는 높이와 같다
MIN_W = 320     # 짧은 줄은 이 폭까지 0으로 채운다. ocr.js 와 같다
FONTS = [p for p in (Path("C:/Windows/Fonts") / n for n in ("malgun.ttf", "malgunbd.ttf", "gulim.ttc", "batang.ttc", "NGULIM.TTF")) if p.exists()]


# ----- 글자표 -----
def build_charset():
    """자주 쓰는 한글 2,350자와 숫자, 영문, 기호. 0번은 빈칸 표시(CTC blank)로 비워 두고 마지막은 띄어쓰기다."""
    hangul = []
    for hi in range(0xB0, 0xC9):
        for lo in range(0xA1, 0xFF):
            try:
                hangul.append(bytes([hi, lo]).decode("euc-kr"))
            except UnicodeDecodeError:
                pass
    other = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ.,:;-+*/%()[]#&@!?~_=<>'\"₩"
    return hangul + list(other)


CHARS = build_charset()                      # 모델의 1번부터 len(CHARS)번
C2I = {c: i + 1 for i, c in enumerate(CHARS)}
SPACE = len(CHARS) + 1
NUM_CLASSES = len(CHARS) + 2                 # 빈칸 표시 + 글자 + 띄어쓰기


def encode(text):
    return [SPACE if c == " " else C2I[c] for c in text if c == " " or c in C2I]


def decode(ids):
    """CTC 풀기: 이어서 나온 같은 번호는 하나로, 빈칸 표시는 버린다."""
    out, last = [], 0
    for i in ids:
        if i != 0 and i != last:
            out.append(" " if i == SPACE else CHARS[i - 1])
        last = i
    return "".join(out)


# ----- 모델: 그림에서 특징을 뽑고(CNN), 왼쪽에서 오른쪽으로 읽고(GRU), 칸마다 글자를 고른다 -----
class Reader(nn.Module):
    def __init__(self, classes=NUM_CLASSES, width=64, hidden=192):
        super().__init__()

        def block(i, o, stride):
            return nn.Sequential(nn.Conv2d(i, o, 3, stride, 1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True),
                                 nn.Conv2d(o, o, 3, 1, 1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True))
        w = width
        self.cnn = nn.Sequential(block(3, w, (2, 2)), block(w, w * 2, (2, 2)), block(w * 2, w * 4, (2, 1)), block(w * 4, w * 4, (2, 1)))   # 높이 48 → 3, 폭 → 1/4
        self.squeeze = nn.Conv2d(w * 4, w * 4, (3, 1), bias=False)                                                                        # 높이 3 → 1
        self.rnn = nn.GRU(w * 4, hidden, num_layers=2, bidirectional=True, batch_first=True, dropout=0.1)
        self.head = nn.Linear(hidden * 2, classes)

    def forward(self, x):                       # x: [장수, 3, 48, 폭]
        f = self.squeeze(self.cnn(x)).squeeze(2)    # [장수, 채널, 칸]
        y, _ = self.rnn(f.transpose(1, 2))
        return self.head(y)                     # [장수, 칸, 글자 수]. 학습할 때는 이 값을, 내보낼 때는 softmax 를 붙여 쓴다


def to_tensor(img):
    """회색 그림(PIL, 높이 48)을 모델 입력으로. ocr.js 와 같이 -1~1 로 맞추고 세 채널에 같은 값을 넣는다."""
    a = np.asarray(img.convert("L"), dtype=np.float32) / 127.5 - 1
    return torch.from_numpy(np.repeat(a[None], 3, 0))


def fit_height(img):
    w = max(8, min(1600, int(np.ceil(H * img.width / img.height))))
    return img.convert("L").resize((w, H), Image.BILINEAR)


def collate(batch):
    """폭이 다른 줄 그림을 한 묶음으로. 남는 폭은 0으로 채운다."""
    W = max(MIN_W, max(x.shape[2] for x, _ in batch))
    W = (W + 3) // 4 * 4
    xs = torch.zeros(len(batch), 3, H, W)
    for i, (x, _) in enumerate(batch):
        xs[i, :, :, :x.shape[2]] = x
    ys = [torch.tensor(encode(t), dtype=torch.long) for _, t in batch]
    return xs, torch.cat(ys), torch.tensor([len(y) for y in ys]), [t for _, t in batch]


# ----- 만든 학습 그림: 영수증에 나올 법한 줄을 글꼴로 그리고, 사진처럼 흐리고 바랜 모습을 입힌다 -----
def load_words():
    data = json.loads((ROOT / "data" / "items.json").read_text(encoding="utf-8"))
    words = set()
    for name, it in data["items"].items():
        words.add(name); words.update(it["alias"])
    tsv = ROOT / "data" / "name_tests.tsv"
    if tsv.exists():
        words.update(line.split("\t")[0].strip() for line in tsv.read_text(encoding="utf-8").splitlines() if not line.startswith("#"))
    extra = HERE / "words.txt"                  # 한 줄에 하나씩 더 넣고 싶은 낱말
    if extra.exists():
        words.update(w.strip() for w in extra.read_text(encoding="utf-8").splitlines() if w.strip())
    return sorted(w for w in words if w and all(c == " " or c in C2I for c in w))


PRE = ["", "", "", "국산)", "국내산 ", "햇", "흙", "친환경 ", "무농약 ", "GAP ", "유기농 ", "행사)", "특가 ", "*", "001 ", "02 "]
UNIT = ["", "", "300g", "500g", "1kg", "1.5kg", "2kg", "100g", "1단", "1봉", "1개", "2입", "5입(봉)", "1망", "1통", "1팩", "1L", "900ml", "10구", "(망)", "(봉)"]
FIXED = ["합계", "부가세", "과세물품", "면세물품", "결제금액", "받을금액", "받은금액", "거스름돈", "신용카드", "현금", "카드번호", "승인번호", "상품명", "단가", "수량", "금액",
         "영수증", "감사합니다", "사업자번호", "대표", "전화", "주소", "계산원", "포인트", "적립", "할인", "쿠폰", "교환 환불", "총 구매액", "판매일", "매장"]


def price(rng):
    n = rng.choice([rng.randrange(100, 1000, 10), rng.randrange(1000, 10000, 10), rng.randrange(10000, 100000, 100)])
    return f"{n:,}" if rng.random() < 0.85 else str(n)


def random_text(rng, words):
    r = rng.random()
    if r < 0.40:                                # 품목 이름
        return (rng.choice(PRE) + rng.choice(words) + (" " if rng.random() < 0.3 else "") + rng.choice(UNIT)).strip()
    if r < 0.55:                                # 이름과 가격이 한 상자로 잡힌 줄
        return (rng.choice(PRE) + rng.choice(words) + rng.choice(UNIT)).strip() + "  " + price(rng)
    if r < 0.75:                                # 가격, 수량
        return rng.choice([price(rng), price(rng) + "원", str(rng.randrange(1, 10)), f"{price(rng)} {rng.randrange(1, 5)} {price(rng)}"])
    if r < 0.85:                                # 합계 쪽 낱말
        return rng.choice(FIXED) + rng.choice(["", "", ":", " " + price(rng)])
    if r < 0.93:                                # 낱말로 외우지 않고 글자를 배우도록 아무 한글이나 섞는다
        return "".join(rng.choice(CHARS[:2350]) for _ in range(rng.randrange(2, 8)))
    return rng.choice(["2026-12-%02d %02d:%02d" % (rng.randrange(1, 29), rng.randrange(24), rng.randrange(60)), "%04d-%02d**-****-%04d" % (rng.randrange(10000), rng.randrange(100), rng.randrange(10000)),
                       "TEL 02-%03d-%04d" % (rng.randrange(1000), rng.randrange(10000)), "".join(rng.choice("0123456789") for _ in range(rng.randrange(8, 14)))])


def render(text, rng):
    """한 줄을 그린다. 글자 상자가 잘리는 모양, 흐림, 바랜 인쇄, 잡음을 흉내 낸다."""
    size = rng.randrange(26, 44)
    font = ImageFont.truetype(str(rng.choice(FONTS)), size)
    box = font.getbbox(text)
    pad_x, pad_y = rng.randrange(2, 16), rng.randrange(1, 12)
    w, h = box[2] - box[0] + pad_x * 2, box[3] - box[1] + pad_y * 2
    paper, ink = rng.randrange(215, 256), rng.randrange(0, 110)
    img = Image.new("L", (max(8, w), max(8, h)), paper)
    ImageDraw.Draw(img).text((pad_x - box[0], pad_y - box[1]), text, font=font, fill=ink)
    if rng.random() < 0.5:
        img = img.rotate(rng.uniform(-2.0, 2.0), resample=Image.BICUBIC, fillcolor=paper)
    if rng.random() < 0.5:                      # 작게 찍힌 글자를 키운 것처럼
        k = rng.uniform(0.35, 0.8)
        img = img.resize((max(4, int(img.width * k)), max(4, int(img.height * k))), Image.BILINEAR)
    if rng.random() < 0.6:
        img = img.filter(ImageFilter.GaussianBlur(rng.uniform(0.3, 1.4)))
    img = fit_height(img)
    a = np.asarray(img, dtype=np.float32)
    if rng.random() < 0.35:                     # 열 인쇄가 군데군데 빠진 모양
        mask = np.random.default_rng(rng.randrange(1 << 30)).random(a.shape) < rng.uniform(0.02, 0.12)
        a = np.where(mask, np.maximum(a, paper - 10), a)
    if rng.random() < 0.5:                      # 한쪽이 어두운 종이
        a = a * np.linspace(rng.uniform(0.75, 1), rng.uniform(0.75, 1), a.shape[1], dtype=np.float32)[None]
    a = a + np.random.default_rng(rng.randrange(1 << 30)).normal(0, rng.uniform(0, 9), a.shape)
    return Image.fromarray(a.clip(0, 255).astype(np.uint8))


class Synth(torch.utils.data.Dataset):
    """부를 때마다 새 줄을 만들어 준다. seed 를 주면 늘 같은 줄이 나와 시험용으로 쓸 수 있다."""
    def __init__(self, n, seed=None):
        self.n, self.seed, self.words = n, seed, load_words()

    def __len__(self):
        return self.n

    def __getitem__(self, i):
        rng = random.Random(self.seed * 1000003 + i) if self.seed is not None else random.Random()
        while True:
            text = random_text(rng, self.words)
            if encode(text):
                return to_tensor(render(text, rng)), text


class Real(torch.utils.data.Dataset):
    """실제 사진에서 잘라 낸 줄. data/real(영수증) 이나 data/aihub(AI Hub 샘플) 의 labels.tsv 에서 확인한(ok=1) 줄만 쓴다."""
    def __init__(self, part, folder="real"):
        self.rows, self.dir = [], HERE / "data" / folder
        tsv = self.dir / "labels.tsv"
        if tsv.exists():
            for line in tsv.read_text(encoding="utf-8").splitlines():
                f = line.split("\t")
                if len(f) >= 3 and f[2].strip() == "1" and encode(f[1]):
                    is_val = sum(f[0].encode()) % 10 == 0      # 파일 이름으로 열 줄에 하나를 시험용으로 뗀다
                    if is_val == (part == "val"):
                        self.rows.append((f[0], f[1]))

    def __len__(self):
        return len(self.rows)

    def __getitem__(self, i):
        name, text = self.rows[i]
        return to_tensor(fit_height(Image.open(self.dir / name))), text


def edit_distance(a, b):
    d = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        prev, d[0] = d[0], i
        for j, cb in enumerate(b, 1):
            prev, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, prev + (ca != cb))
    return d[-1]
