// 품목표와 받아 둔 시세. baro-data.json 은 tools/build_data.py 가 만든다. 손으로 고치지 않는다.
// snapshot 은 농산물유통정보(KAMIS) 일일 소매 평균을 받아 둔 값이고, 시세를 새로 못 불러올 때만 쓴다.
import raw from "./data/baro-data.json";
import { createMatcher } from "./match";
import type { BaroData, ReceiptItem } from "./types";

export const DATA = raw as BaroData;
export const matcher = createMatcher(DATA);

/** 고치는 칸의 품목 고르기에 쓰는 이름. 가나다순 */
export const ITEM_NAMES = Object.keys(DATA.items).sort((a, b) => a.localeCompare(b, "ko"));

/** 첫 화면의 예시 영수증. 낸 값은 예시이고 평균은 실제 시세로 계산한다 */
export const SAMPLE: ReceiptItem[] = [
  { id: "s1", raw: "양파 1.5kg", match: "양파", amount: 1500, price: 4200 },
  { id: "s2", raw: "깐마늘 300g", match: "마늘", amount: 300, price: 3980 },
  { id: "s3", raw: "사과 5개", match: "사과", amount: 5, price: 9900 },
  { id: "s4", raw: "대파 1단", match: "대파", amount: null, price: 2480 },
];

/** 예시 영수증 그림. 실제 매장의 영수증이 아니라 직접 그린 것이다 */
export const MOCK_RECEIPTS = ["/samples/mock-receipt-1.png", "/samples/mock-receipt-2.png"];
