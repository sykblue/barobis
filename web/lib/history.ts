// 이 기기에만 두는 값: 지난 장보기 기록과 고른 지역.
// 기록에는 사진과 품목 이름을 넣지 않고 날짜, 품목 수, 평균과의 차이만 남긴다.
import { REGIONS } from "./prices";
import { createLocalStore } from "./store";
import type { Trip } from "./types";

const EMPTY: Trip[] = [];
const MAX = 50;

const isTrip = (h: unknown): h is Trip =>
  !!h && typeof h === "object" && typeof (h as Trip).date === "string" && Number.isFinite((h as Trip).count) && Number.isFinite((h as Trip).diff);

export const historyStore = createLocalStore<Trip[]>("barobis.history.v1", EMPTY, (raw) => (Array.isArray(raw) ? raw.filter(isTrip).slice(0, MAX) : EMPTY));

/** 새 기록을 맨 앞에 넣는다. 저장에 성공했는지 돌려준다 */
export const addTrip = (trip: Trip) => historyStore.set([trip, ...historyStore.get()].slice(0, MAX));
export const clearTrips = () => historyStore.set(EMPTY);

export const regionStore = createLocalStore<string>("barobis.region.v1", "", (raw) => (typeof raw === "string" && REGIONS[raw] ? raw : ""));
