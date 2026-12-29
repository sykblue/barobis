// 읽기 모델을 직접 학습해 본 기록. train.json 은 tools/make_train_report.py 가 만든다. 손으로 고치지 않는다.
import raw from "./data/train.json";

export type CurvePoint = { step: number; line: number; char: number };
export type CurveRun = { name: string; start?: number | null; seconds?: number; points: CurvePoint[] };
export type LineSample = { img: string; custom: string; ppocr: string; cms?: number; pms?: number };
export type TrainData = {
  made: string;
  compare: { test: string; custom: string; ppocr: string }[];
  curves: CurveRun[];
  synth: { text: string; img: string }[];
  aihub: { total: number; finance: number; logistics: number; train: number; val: number };
  lines: LineSample[];
  model: { params: string; size: string; classes: number; words: number; fonts: number };
};

export const TRAIN = raw as TrainData;
