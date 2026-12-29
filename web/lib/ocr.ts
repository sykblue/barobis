// 영수증 사진을 브라우저 안에서 다듬고 글자를 읽는다. 사진은 기기 밖으로 나가지 않는다.
// 순서: 영수증 찾기, 크기 맞추기, 그림자 걷어내기, 기울기 바로잡기, 대비 올리기, 글자 찾기, 글자 읽기
// 글자 찾기와 읽기는 PP-OCR 모델을 onnxruntime-web 으로 돌린다.
// 이 파일은 브라우저에서만 돈다. 화면에서는 await import("@/lib/ocr") 로 필요할 때 불러온다.
import type * as Ort from "onnxruntime-web";
import { groupLines, parseItems, type ParsedItem, type TextLine } from "./parse";

declare global {
  interface Window {
    ort?: typeof Ort;
  }
}

export type Step = { name: string; detail: string };
type Box = { x: number; y: number; w: number; h: number; cx?: number; cy?: number; angle?: number };
type FoundBox = Required<Box>;
export type ReadBox = FoundBox & { text: string; score: number };
type Models = { ort: typeof Ort; det: Ort.InferenceSession; rec: Ort.InferenceSession; chars: string[] };
type RecModel = Pick<Models, "ort" | "rec" | "chars">;
type Picture = ImageBitmap | HTMLCanvasElement;
export type OnProgress = (message: string, ratio: number) => void;
export type ReadResult = {
  items: ParsedItem[];
  lines: TextLine[];
  boxes: ReadBox[];
  dropped: ReadBox[];
  steps: Step[];
  preview: HTMLCanvasElement;
  ms: Record<string, number>;
};
export type LineModel = "ppocr" | "custom";

/** 읽기 엔진 파일을 두는 곳. npm install 때 scripts/copy-ort.mjs 가 public/ort 로 복사한다 */
const ORT = "/ort/";
const PPOCR = { rec: "/models/rec_ko.onnx", dict: "/models/ko_dict.txt" };
const CUSTOM = { rec: "/models/rec_custom.onnx", dict: "/models/custom_dict.txt" };
const DET = "/models/det.onnx";
const CACHE = "barobis-models-v1";
const TARGET_WIDTH = 1400, MAX_SIDE = 2600; // 좁은 사진은 키우고 너무 큰 사진은 줄인다
const DET_WIDTH = 960, DET_MAX = 1920; // 글자 찾기는 줄인 그림으로 한다. 읽기는 원래 크기에서 잘라 쓴다
let ready: Promise<Models> | null = null;

function script(src: string): Promise<void> {
  return new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => ok();
    s.onerror = () => no(new Error("읽기 도구를 불러오지 못했습니다"));
    document.head.appendChild(s);
  });
}

async function engine(): Promise<typeof Ort> {
  if (!window.ort) await script(ORT + "ort.wasm.min.js");
  const ort = window.ort;
  if (!ort) throw new Error("읽기 도구를 불러오지 못했습니다");
  ort.env.wasm.wasmPaths = ORT;
  return ort;
}

/** 모델은 한 번 받으면 브라우저에 넣어 두고 다시 받지 않는다 */
async function fetchCached(url: string, onBytes: (n: number) => void): Promise<ArrayBuffer> {
  let cache: Cache | null = null;
  try {
    cache = await caches.open(CACHE);
    const hit = await cache.match(url);
    if (hit) { const b = await hit.arrayBuffer(); onBytes(b.byteLength); return b; }
  } catch { cache = null; }
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error("모델 파일을 받지 못했습니다");
  const reader = res.body.getReader(), parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    n += value.length;
    onBytes(value.length);
  }
  const buf = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { buf.set(p, o); o += p.length; }
  if (cache) try { await cache.put(url, new Response(buf.slice(), { headers: { "Content-Type": "application/octet-stream" } })); } catch { /* 저장 공간이 없으면 다음에 다시 받는다 */ }
  return buf.buffer;
}

/** 사전 파일을 글자 목록으로. 0번은 빈칸 표시, 마지막은 띄어쓰기다 */
const toChars = (dict: ArrayBuffer) => [""].concat(new TextDecoder().decode(dict).split("\n"), [" "]);
const SESSION: Ort.InferenceSession.SessionOptions = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };

function load(onProgress?: (ratio: number) => void): Promise<Models> {
  if (ready) return ready;
  ready = (async () => {
    const ort = await engine();
    ort.env.wasm.numThreads = window.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
    // 주소 끝에 ?model=custom 을 붙이면 직접 학습한 읽기 모델로 바꿔 읽는다. 견줘 보는 용도다
    const files = new URLSearchParams(location.search).get("model") === "custom" ? CUSTOM : PPOCR;
    const TOTAL = 23.5e6;
    let got = 0;
    const tick = (n: number) => { got += n; onProgress?.(Math.min(1, got / TOTAL)); };
    const [det, rec, dict] = await Promise.all([fetchCached(DET, tick), fetchCached(files.rec, tick), fetchCached(files.dict, tick)]);
    return { ort, det: await ort.InferenceSession.create(det, SESSION), rec: await ort.InferenceSession.create(rec, SESSION), chars: toChars(dict) };
  })();
  ready.catch(() => { ready = null; });
  return ready;
}

const canvas = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
const ctx2d = (c: HTMLCanvasElement) => c.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;

// ----- 전처리 -----
function toGray(c: HTMLCanvasElement): Uint8ClampedArray {
  const d = ctx2d(c).getImageData(0, 0, c.width, c.height).data, g = new Uint8ClampedArray(c.width * c.height);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
  return g;
}

// 손에 들고 찍은 사진은 영수증이 사진의 일부만 차지하고, 배경의 선 때문에 기울기를 잘못 잰다.
// 종이는 밝고 색이 없는(흰색이나 회색) 큰 덩어리라는 점을 써서 종이만 잘라 내고, 종이 밖은 흰색으로 지운다. 종이가 사진을 거의 채우면 그대로 둔다.
// 밝기만 보면 그림자 진 쪽 종이가 잘려 나가고, 손은 밝아도 살색이라 색으로 가려낼 수 있다
function cropPaper(bmp: Picture, steps: Step[]): Picture {
  const k = 240 / Math.max(bmp.width, bmp.height), w = Math.max(8, Math.round(bmp.width * k)), h = Math.max(8, Math.round(bmp.height * k)), n = w * h;
  const sc = canvas(w, h);
  ctx2d(sc).drawImage(bmp, 0, 0, w, h);
  const rgb = ctx2d(sc).getImageData(0, 0, w, h).data, g = toGray(sc), hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) hist[g[i]]++;
  let acc = 0, p95 = 255;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= n * 0.05) { p95 = v; break; } }
  const th = Math.max(80, p95 * 0.55);
  // 색이 있는 곳(손, 나무 책상)은 종이가 아니다
  for (let i = 0; i < n; i++) { const r = rgb[i * 4], gg = rgb[i * 4 + 1], b = rgb[i * 4 + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b); if (mx - mn > mx * 0.2) g[i] = 0; }
  const lab = new Int32Array(n), stack = new Int32Array(n);
  let best = 0, bestArea = 0, id = 0;
  for (let s = 0; s < n; s++) {
    if (g[s] < th || lab[s]) continue;
    let top = 0, area = 0;
    id++;
    stack[top++] = s;
    lab[s] = id;
    while (top) {
      const i = stack[--top], x = i % w;
      area++;
      if (x > 0 && !lab[i - 1] && g[i - 1] >= th) { lab[i - 1] = id; stack[top++] = i - 1; }
      if (x < w - 1 && !lab[i + 1] && g[i + 1] >= th) { lab[i + 1] = id; stack[top++] = i + 1; }
      if (i >= w && !lab[i - w] && g[i - w] >= th) { lab[i - w] = id; stack[top++] = i - w; }
      if (i < n - w && !lab[i + w] && g[i + w] >= th) { lab[i + w] = id; stack[top++] = i + w; }
    }
    if (area > bestArea) { bestArea = area; best = id; }
  }
  const keep = (detail: string) => { steps.push({ name: "영수증 찾기", detail }); return bmp; };
  if (bestArea < n * 0.06) return keep("종이를 찾지 못해 사진 전체를 읽음");
  // 줄마다 종이의 왼쪽 끝과 오른쪽 끝을 잡는다. 종이 안의 글자는 어두워도 그 사이에 있으니 함께 남는다
  const L = new Int32Array(h).fill(-1), R = new Int32Array(h).fill(-1);
  let x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (lab[y * w + x] === best) {
        if (L[y] < 0) L[y] = x;
        R[y] = x;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  if (bw * bh > n * 0.85) return keep("영수증이 사진을 거의 채워 그대로 둠");
  if (bw < w * 0.15 || bh < h * 0.15) return keep("종이를 찾지 못해 사진 전체를 읽음");
  const s = 1 / k, cw = Math.round(bw * s), ch = Math.round(bh * s), c = canvas(cw, ch), x = ctx2d(c);
  x.fillStyle = "#fff";
  x.fillRect(0, 0, cw, ch);
  x.beginPath();
  for (let y = y0; y <= y1; y++) if (L[y] >= 0) x.lineTo((L[y] - x0) * s, (y - y0 + 0.5) * s);
  for (let y = y1; y >= y0; y--) if (R[y] >= 0) x.lineTo((R[y] + 1 - x0) * s, (y - y0 + 0.5) * s);
  x.closePath();
  x.clip();
  x.imageSmoothingQuality = "high";
  x.drawImage(bmp, x0 * s, y0 * s, cw, ch, 0, 0, cw, ch);
  steps.push({ name: "영수증 찾기", detail: `사진의 ${Math.round(((bw * bh) / n) * 100)}%인 종이 부분만 잘라 냄` });
  return c;
}

function resize(bmp: Picture, steps: Step[]): HTMLCanvasElement {
  const w = bmp.width, h = bmp.height;
  let k = 1;
  if (w < TARGET_WIDTH) k = Math.min(3, TARGET_WIDTH / w);
  if (Math.max(w, h) * k > MAX_SIDE) k = MAX_SIDE / Math.max(w, h);
  if (Math.abs(k - 1) <= 0.05) k = 1;
  const c = canvas(Math.round(w * k), Math.round(h * k)), x = ctx2d(c);
  x.fillStyle = "#fff";
  x.fillRect(0, 0, c.width, c.height);
  x.imageSmoothingQuality = "high";
  x.drawImage(bmp, 0, 0, c.width, c.height);
  steps.push({ name: "크기 맞추기", detail: `${w}×${h} → ${c.width}×${c.height}` });
  return c;
}

const std = (g: Uint8ClampedArray) => {
  let s = 0, q = 0, n = 0;
  const st = Math.max(1, g.length >> 16);
  for (let i = 0; i < g.length; i += st) { s += g[i]; q += g[i] * g[i]; n++; }
  return Math.sqrt(Math.max(0, q / n - (s / n) ** 2));
};

function boxBlur(a: Float32Array, w: number, h: number, r: number): Float32Array {
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) { s += a[y * w + k]; n++; } t[y * w + x] = s / n; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) { s += t[k * w + x]; n++; } o[y * w + x] = s / n; }
  return o;
}

/** 칸마다 가장 밝은 값을 모아 종이 바탕의 밝기를 어림하고, 원본을 그 값으로 나눈다. 한쪽이 어두운 사진이 고르게 밝아진다 */
function removeShadow(g: Uint8ClampedArray, w: number, h: number, steps: Step[]): Uint8ClampedArray {
  const B = 16, sw = Math.ceil(w / B), sh = Math.ceil(h / B);
  let bg: Float32Array = new Float32Array(sw * sh);
  for (let y = 0; y < h; y++) { const r = ((y / B) | 0) * sw; for (let x = 0; x < w; x++) { const v = g[y * w + x], i = r + ((x / B) | 0); if (v > bg[i]) bg[i] = v; } }
  const R = Math.max(2, Math.round(Math.min(sw, sh) / 12));
  // 글자가 꽉 찬 칸은 어둡게 잡히므로 주변에서 밝은 쪽 값으로 메운 뒤 흐린다
  const mx = new Float32Array(sw * sh);
  for (let y = 0; y < sh; y++)
    for (let x = 0; x < sw; x++) {
      let m = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < sh && xx >= 0 && xx < sw && bg[yy * sw + xx] > m) m = bg[yy * sw + xx]; }
      mx[y * sw + x] = m;
    }
  bg = boxBlur(mx, sw, sh, R);
  const before = std(g), out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(sh - 1.001, Math.max(0, (y + 0.5) / B - 0.5)), y0 = fy | 0, ty = fy - y0, y1 = Math.min(sh - 1, y0 + 1);
    for (let x = 0; x < w; x++) {
      const fx = Math.min(sw - 1.001, Math.max(0, (x + 0.5) / B - 0.5)), x0 = fx | 0, tx = fx - x0, x1 = Math.min(sw - 1, x0 + 1);
      const b = (bg[y0 * sw + x0] * (1 - tx) + bg[y0 * sw + x1] * tx) * (1 - ty) + (bg[y1 * sw + x0] * (1 - tx) + bg[y1 * sw + x1] * tx) * ty;
      out[y * w + x] = (g[y * w + x] * 255) / Math.max(1, b);
    }
  }
  steps.push({ name: "그림자 걷어내기", detail: `밝기 편차 ${Math.round(before)} → ${Math.round(std(out))}` });
  return out;
}

/** 글자 줄은 가로로 길다. 사진을 조금씩 돌려 보며 줄과 줄 사이가 가장 또렷하게 갈리는 각도를 찾는다 */
function skewAngle(g: Uint8ClampedArray, w: number, h: number): number {
  const k = Math.max(1, Math.round(w / 420)), sw = Math.floor(w / k), sh = Math.floor(h / k), pts: number[] = [];
  // 글자 획은 가늘다. 어두운 점 가운데 위나 아래 가까이에 밝은 바탕이 있는 점만 센다. 넓게 어두운 배경(선반, 그림자)은 빠진다
  const at = (x: number, y: number) => g[Math.min(h - 1, Math.max(0, y * k)) * w + x * k], gap = Math.max(2, Math.round(sh / 150));
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) if (at(x, y) < 150 && (at(x, y - gap) > 185 || at(x, y + gap) > 185)) pts.push(x - sw / 2, y - sh / 2);
  if (pts.length < 400) return 0;
  const bins = new Float64Array(sh * 2 + sw);
  const score = (deg: number) => {
    const a = (deg * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a);
    bins.fill(0);
    for (let i = 0; i < pts.length; i += 2) bins[Math.round(-pts[i] * s + pts[i + 1] * c + bins.length / 2)]++;
    let q = 0;
    for (let i = 0; i < bins.length; i++) q += bins[i] * bins[i];
    return q;
  };
  let best = 0, bs = score(0);
  for (let d = -15; d <= 15; d += 1) { const v = score(d); if (v > bs) { bs = v; best = d; } }
  const mid = best;
  for (let d = mid - 0.8; d <= mid + 0.8; d += 0.2) { const v = score(d); if (v > bs) { bs = v; best = d; } }
  return Math.abs(best) > 14.5 ? 0 : Math.round(best * 10) / 10; // 끝값에 걸리면 믿지 않는다
}

function grayCanvas(g: Uint8ClampedArray, w: number, h: number): HTMLCanvasElement {
  const c = canvas(w, h), im = new ImageData(w, h), d = im.data;
  for (let i = 0, j = 0; j < g.length; i += 4, j++) { d[i] = d[i + 1] = d[i + 2] = g[j]; d[i + 3] = 255; }
  ctx2d(c).putImageData(im, 0, 0);
  return c;
}

function deskew(g: Uint8ClampedArray, w: number, h: number, steps: Step[]): Uint8ClampedArray {
  const angle = skewAngle(g, w, h);
  if (Math.abs(angle) <= 0.4) { steps.push({ name: "기울기 바로잡기", detail: "기울지 않아 그대로 둠" }); return g; }
  const src = grayCanvas(g, w, h), c = canvas(w, h), x = ctx2d(c);
  x.fillStyle = "#fff";
  x.fillRect(0, 0, w, h);
  x.imageSmoothingQuality = "high";
  x.translate(w / 2, h / 2);
  x.rotate((-angle * Math.PI) / 180);
  x.drawImage(src, -w / 2, -h / 2);
  steps.push({ name: "기울기 바로잡기", detail: `${angle > 0 ? "+" : ""}${angle.toFixed(1)}도 돌림` });
  return toGray(c);
}

/** 어두운 쪽 2%와 밝은 쪽 값을 양 끝으로 당겨 흐린 글자를 진하게 한다 */
function contrast(g: Uint8ClampedArray, steps: Step[]): Uint8ClampedArray {
  const hist = new Uint32Array(256);
  for (let i = 0; i < g.length; i++) hist[g[i]]++;
  let lo = 0, hi = 255, acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= g.length * 0.02) { lo = v; break; } }
  acc = 0;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= g.length * 0.4) { hi = v; break; } }
  if (hi - lo < 40) { steps.push({ name: "대비 올리기", detail: "그대로 둠" }); return g; }
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) lut[v] = ((v - lo) * 255) / (hi - lo);
  for (let i = 0; i < g.length; i++) g[i] = lut[g[i]];
  steps.push({ name: "대비 올리기", detail: "흐린 글자를 진하게" });
  return g;
}

// ----- 글자 찾기 -----
async function detect(m: Models, clean: HTMLCanvasElement): Promise<FoundBox[]> {
  const W = clean.width, H = clean.height;
  let k = Math.min(1, DET_WIDTH / W);
  if (Math.max(W, H) * k > DET_MAX) k = DET_MAX / Math.max(W, H);
  const w = Math.max(32, Math.round((W * k) / 32) * 32), h = Math.max(32, Math.round((H * k) / 32) * 32);
  const c = canvas(w, h), x = ctx2d(c);
  x.imageSmoothingQuality = "high";
  x.drawImage(clean, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, n = w * h, t = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) { const v = d[i * 4] / 127.5 - 1; t[i] = v; t[n + i] = v; t[2 * n + i] = v; }
  const out = await m.det.run({ [m.det.inputNames[0]]: new m.ort.Tensor("float32", t, [1, 3, h, w]) });
  const p = out[m.det.outputNames[0]].data as Float32Array;
  // 글자일 확률이 0.3 넘는 점들을 덩어리로 묶는다
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (p[i] > 0.3) mask[i] = 1;
  // 한 칸 넓혀 끊긴 글자를 잇는다
  for (let y = h - 1; y > 0; y--) for (let xx = w - 1; xx > 0; xx--) { const i = y * w + xx; if (!mask[i] && (mask[i - 1] || mask[i - w] || mask[i - w - 1])) mask[i] = 2; }
  const seen = new Uint8Array(n), stack = new Int32Array(n), pix = new Int32Array(n), boxes: FoundBox[] = [], sx = W / w, sy = H / h;
  for (let s = 0; s < n; s++) {
    if (!mask[s] || seen[s]) continue;
    let top = 0, x0 = w, x1 = 0, y0 = h, y1 = 0, cnt = 0, sum = 0, mx = 0, my = 0, mxx = 0, myy = 0, mxy = 0, used = 0;
    stack[top++] = s;
    seen[s] = 1;
    while (top) {
      const i = stack[--top], px = i % w, py = (i / w) | 0;
      pix[used++] = i;
      cnt++; sum += p[i]; mx += px; my += py; mxx += px * px; myy += py * py; mxy += px * py;
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (py < y0) y0 = py;
      if (py > y1) y1 = py;
      if (px > 0 && mask[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack[top++] = i - 1; }
      if (px < w - 1 && mask[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack[top++] = i + 1; }
      if (py > 0 && mask[i - w] && !seen[i - w]) { seen[i - w] = 1; stack[top++] = i - w; }
      if (py < h - 1 && mask[i + w] && !seen[i + w]) { seen[i + w] = 1; stack[top++] = i + w; }
    }
    if (Math.min(x1 - x0, y1 - y0) < 2) continue;
    // 점수는 덩어리에 든 점으로만 잰다. 덩어리를 감싼 네모로 재면 기울어진 긴 줄은 빈 곳이 많이 끼어 점수가 깎이고 줄째로 버려진다
    if (sum / cnt < 0.5) continue;
    // 덩어리가 길게 뻗은 방향을 잰다. 종이가 휘거나 기울어도 줄마다 제 기울기대로 자를 수 있다
    mx /= cnt;
    my /= cnt;
    const vxx = mxx / cnt - mx * mx, vyy = myy / cnt - my * my, vxy = mxy / cnt - mx * my;
    let ang = 0.5 * Math.atan2(2 * vxy, vxx - vyy);
    if (vxx < vyy * 4 || Math.abs(ang) > 0.35) ang = 0; // 짧은 덩어리나 20도 넘게 선 덩어리는 기울기를 믿지 않는다
    const ca = Math.cos(ang), sa = Math.sin(ang);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (let q = 0; q < used; q++) {
      const i = pix[q], dx = (i % w) - mx, dy = ((i / w) | 0) - my, u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (v < v0) v0 = v;
      if (v > v1) v1 = v;
    }
    const bw = u1 - u0 + 1, bh = v1 - v0 + 1;
    const pad = (bw * bh * 1.6) / (2 * (bw + bh)); // 덩어리는 글자보다 작게 잡히므로 둘레만큼 넓힌다
    if (Math.min(bw, bh) + 2 * pad < 5) continue;
    const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2, cx = (mx + uc * ca - vc * sa + 0.5) * sx, cy = (my + uc * sa + vc * ca + 0.5) * sy, bW = (bw + 2 * pad) * sx, bH = (bh + 2 * pad) * sy;
    boxes.push({ x: cx - bW / 2, y: cy - bH / 2, w: bW, h: bH, cx, cy, angle: ang });
  }
  return boxes.sort((a, b) => a.y - b.y || a.x - b.x);
}

// ----- 글자 읽기 -----
async function recognize(m: RecModel, clean: HTMLCanvasElement, box: Box): Promise<{ text: string; score: number }> {
  const H = 48, w = Math.min(1600, Math.max(8, Math.ceil((H * box.w) / box.h))), W = Math.max(320, w);
  const c = canvas(w, H), x = ctx2d(c), k = H / box.h;
  x.fillStyle = "#fff";
  x.fillRect(0, 0, w, H);
  x.imageSmoothingQuality = "high";
  // 줄의 기울기만큼 돌려서 자른다
  x.translate(w / 2, H / 2);
  x.rotate(-(box.angle ?? 0));
  x.scale(k, k);
  x.drawImage(clean, -(box.cx ?? box.x + box.w / 2), -(box.cy ?? box.y + box.h / 2));
  const d = x.getImageData(0, 0, w, H).data, n = W * H, t = new Float32Array(3 * n); // 남는 폭은 0으로 둔다
  for (let y = 0; y < H; y++) for (let xx = 0; xx < w; xx++) { const v = d[(y * w + xx) * 4] / 127.5 - 1, i = y * W + xx; t[i] = v; t[n + i] = v; t[2 * n + i] = v; }
  const out = (await m.rec.run({ [m.rec.inputNames[0]]: new m.ort.Tensor("float32", t, [1, 3, H, W]) }))[m.rec.outputNames[0]];
  const T = out.dims[1], C = out.dims[2], p = out.data as Float32Array;
  let text = "", last = 0, sum = 0, cnt = 0;
  for (let i = 0; i < T; i++) {
    let b = 0, bv = p[i * C];
    for (let j = 1; j < C; j++) { const v = p[i * C + j]; if (v > bv) { bv = v; b = j; } }
    if (b !== 0 && b !== last) { text += m.chars[b] ?? ""; sum += bv; cnt++; }
    last = b;
  }
  return { text, score: cnt ? sum / cnt : 0 };
}

/** 사진 하나를 읽어 글자 상자, 줄, 품목을 돌려준다. on(안내 문구, 0~1) 으로 진행을 알린다 */
export async function readReceipt(blob: Blob, on: OnProgress = () => {}): Promise<ReadResult> {
  const t0 = performance.now();
  on("읽기 도구를 준비하고 있어요. 처음 한 번은 23MB를 받아요.", 0.02);
  const m = await load((r) => on(`읽기 도구를 받고 있어요. ${Math.round(r * 100)}%`, 0.02 + r * 0.28));
  const t1 = performance.now();
  on("사진을 다듬고 있어요.", 0.32);
  const bmp = await createImageBitmap(blob), steps: Step[] = [];
  const sized = resize(cropPaper(bmp, steps), steps);
  bmp.close();
  const w = sized.width, h = sized.height;
  let g = toGray(sized);
  g = removeShadow(g, w, h, steps);
  g = deskew(g, w, h, steps);
  g = contrast(g, steps);
  const clean = grayCanvas(g, w, h);
  const t2 = performance.now();
  on("글자가 있는 곳을 찾고 있어요.", 0.4);
  const found = await detect(m, clean), boxes: ReadBox[] = [], dropped: ReadBox[] = [];
  for (let i = 0; i < found.length; i++) {
    const r = await recognize(m, clean, found[i]);
    if (r.text.trim() && r.score >= 0.3) boxes.push({ ...found[i], ...r });
    else dropped.push({ ...found[i], ...r });
    on(`글자를 읽고 있어요. ${i + 1}/${found.length}`, 0.5 + (0.5 * (i + 1)) / found.length);
  }
  // 종이가 휘면 기울기가 자리마다 다르다. 상자마다 가까운 긴 줄 셋의 기울기 가운데 값을 그 자리의 기울기로 보고, 그만큼 되돌린 높이로 줄을 묶는다. 안 그러면 같은 줄의 이름과 가격이 다른 줄로 갈린다
  const longs = boxes.filter((b) => b.w > b.h * 4);
  const tiltAt = (b: ReadBox) => {
    if (longs.length < 3) return 0;
    const near = longs.slice().sort((p, q) => Math.abs(p.cy - b.cy) - Math.abs(q.cy - b.cy)).slice(0, 3).map((q) => q.angle).sort((p, q) => p - q);
    return near[1];
  };
  let worst = 0;
  const flat = boxes.map((b) => {
    const tl = tiltAt(b);
    if (Math.abs(tl) > Math.abs(worst)) worst = tl;
    return { ...b, y: b.cy - (b.cx - w / 2) * Math.tan(tl) - b.h / 2 };
  });
  if (Math.abs(worst) > 0.005) steps.push({ name: "줄 맞추기", detail: `남은 기울기를 줄마다 바로잡음, 가장 큰 곳 ${((worst * 180) / Math.PI).toFixed(1)}도` });
  const lines = groupLines(flat), items = parseItems(lines);
  steps.push({ name: "글자 읽기", detail: `글자 상자 ${boxes.length}개, 줄 ${lines.length}개` });
  const t3 = performance.now();
  return { items, lines, boxes, dropped, steps, preview: clean, ms: { 준비: Math.round(t1 - t0), 전처리: Math.round(t2 - t1), "글자 읽기": Math.round(t3 - t2) } };
}

// 줄 그림 하나를 고른 읽기 모델로 읽는다. custom 은 직접 학습한 모델이다. 학습 기록 화면에서 두 모델을 견줄 때 쓴다
const LINE: Record<LineModel, { rec: string; dict: string }> = { ppocr: PPOCR, custom: CUSTOM };
const lineModels: Partial<Record<LineModel, Promise<RecModel>>> = {};

function lineModel(which: LineModel): Promise<RecModel> {
  let made = lineModels[which];
  if (!made) {
    made = (async () => {
      const ort = await engine();
      ort.env.wasm.numThreads = 1;
      const [rec, dict] = await Promise.all([fetchCached(LINE[which].rec, () => {}), fetchCached(LINE[which].dict, () => {})]);
      return { ort, rec: await ort.InferenceSession.create(rec, SESSION), chars: toChars(dict) };
    })();
    lineModels[which] = made;
    made.catch(() => { delete lineModels[which]; });
  }
  return made;
}

export async function readLine(img: HTMLImageElement, which: LineModel): Promise<{ text: string; score: number; ms: number }> {
  const m = await lineModel(which), w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const c = canvas(w, h);
  ctx2d(c).drawImage(img, 0, 0);
  const t0 = performance.now(), r = await recognize(m, c, { x: 0, y: 0, w, h });
  return { text: r.text, score: r.score, ms: Math.round(performance.now() - t0) };
}
