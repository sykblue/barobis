// 화면과 서버가 같이 쓰는 자료 모양

/** 품목표의 한 줄. k 는 시세 자료에서 찾을 이름의 앞부분, alias 는 영수증에 적힐 법한 이름이다 */
export type ItemDef = {
  k: string[];
  alias: string[];
  /** 계란처럼 양에 따라 기준 품목이 달라질 때. upTo 이하면 k 를 먼저 찾는다 */
  pick?: { upTo: number; k: string };
};

/** 시세 한 줄. unit 은 "1kg", "10개" 같은 KAMIS 단위 글자다 */
export type PriceRow = { unit: string; price: number; day: string };

/** 시세 품목 이름 → 시세 */
export type PriceMap = Record<string, PriceRow>;

export type BaroData = {
  block: string[];
  items: Record<string, ItemDef>;
  snapshot: PriceMap;
  snapshotDay: string;
};

export type MatchHow = "이름에 들어 있음" | "비슷한 이름" | "가공식품으로 보임" | "여러 품목에 걸림" | "못 맞춤";

/** 시세 단위를 셈할 수 있게 푼 것. 1kg 은 { per: 1000, u: "g" } */
export type UnitBase = { per: number; u: string };

/** 품목 하나에 대해 찾은 시세. where 는 어느 지역 값인지다. 지역을 고르지 않았으면 빈 글자 */
export type PriceHit = PriceRow & UnitBase & { src: string; where: string };

/** 비교 영수증의 한 줄 */
export type ReceiptItem = {
  id: string;
  /** 영수증에 적힌 이름. 직접 적은 줄은 빈 글자 */
  raw: string;
  /** 이은 시세 품목. 못 이었으면 빈 글자 */
  match: string;
  /** 시세 단위로 바꾼 양. 못 바꿨으면 null */
  amount: number | null;
  price: number;
  qty?: number;
  /** 이름에 적혀 있던 양. "1단" 처럼 시세 단위로 못 바꾼 경우에 보여 준다 */
  seen?: string;
  how?: MatchHow | "";
  unsure?: boolean;
  /** 사용자가 한 번 열어 확인한 줄 */
  checked?: boolean;
  /** 농산물 시세에 없는 품목을 온라인 낱개 최저가와 견줄 때. 사용자가 고른 상품이다. 이때 amount 는 산 개수다 */
  online?: { name: string; price: number; pack: number; url: string; scaled?: string; per?: number };
};

/** 시세를 찾는 함수. 고른 지역의 값을 먼저 찾고 없으면 전국 평균을 쓴다 */
export type PriceFinder = (it: Pick<ReceiptItem, "match" | "raw" | "amount">) => PriceHit | null;

/** 지난 장보기 한 건. 사진과 품목 이름은 넣지 않는다 */
export type Trip = { date: string; count: number; diff: number };

/** /api/prices 응답의 시세 한 줄 */
export type PriceApiRow = {
  product_cls_code: string;
  productName: string;
  unit: string;
  dpr1: string;
  dpr2?: string;
  lastest_day: string;
  category_code?: string;
  category_name?: string;
  item_name?: string;
  kind_name?: string;
  rank?: string;
  normal?: string;
};

export type PriceApiBody = {
  source: string;
  day: string;
  region: string;
  region_name: string;
  price: PriceApiRow[];
};
