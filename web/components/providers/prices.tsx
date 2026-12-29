"use client";
// 시세를 맡는다. 처음에는 받아 둔 값으로 그리고, 서버에서 새 시세를 받으면 바꾼다.
// 지역을 고르면 그 지역의 소매 평균과 견준다. 그 지역에 값이 없는 품목은 전국 평균으로 견준다.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { makeFinder } from "@/lib/compare";
import { DATA, matcher } from "@/lib/data";
import { regionStore } from "@/lib/history";
import { latestDay, loadPrices, REGIONS } from "@/lib/prices";
import type { PriceFinder, PriceMap } from "@/lib/types";

type PricesValue = {
  /** 품목의 시세를 찾는다 */
  find: PriceFinder;
  /** 시세 기준일 */
  priceDay: string;
  /** 서버에서 새로 받은 값이면 true, 받아 둔 값이면 false */
  live: boolean;
  /** 고른 지역 코드. 전국 평균이면 빈 글자 */
  region: string;
  setRegion: (code: string) => void;
  /** 고른 지역의 시세를 받는 중 */
  regionBusy: boolean;
  /** 고른 지역의 시세를 받지 못함 */
  regionFailed: boolean;
  /** 지역 시세로 견주고 있을 때 그 지역 이름. 아니면 빈 글자 */
  regionName: string;
};

const Ctx = createContext<PricesValue | null>(null);

export function PricesProvider({ children }: { children: ReactNode }) {
  const region = useSyncExternalStore(regionStore.subscribe, regionStore.get, regionStore.getServer);
  const [national, setNational] = useState<{ prices: PriceMap; day: string; live: boolean }>({ prices: DATA.snapshot, day: DATA.snapshotDay, live: false });
  // 어느 지역의 응답인지 같이 적어 둔다. 지금 고른 지역과 다르면 아직 받는 중이다
  const [regional, setRegional] = useState<{ code: string; prices: PriceMap | null } | null>(null);

  useEffect(() => {
    let alive = true;
    loadPrices("")
      .then((prices) => { if (alive) setNational({ prices, day: latestDay(prices) || DATA.snapshotDay, live: true }); })
      .catch(() => { /* 못 받으면 받아 둔 값을 그대로 쓴다 */ });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!region) return;
    let alive = true;
    loadPrices(region)
      .then((prices) => { if (alive) setRegional({ code: region, prices }); })
      .catch(() => { if (alive) setRegional({ code: region, prices: null }); });
    return () => { alive = false; };
  }, [region]);

  const loaded = region !== "" && regional?.code === region;
  const regionPrices = loaded ? regional.prices : null;
  const regionName = regionPrices ? REGIONS[region] : "";
  const find = useMemo(() => makeFinder(matcher, national.prices, regionPrices, regionName), [national.prices, regionPrices, regionName]);
  const setRegion = useCallback((code: string) => { regionStore.set(REGIONS[code] ? code : ""); }, []);

  const value = useMemo<PricesValue>(
    () => ({ find, priceDay: national.day, live: national.live, region, setRegion, regionBusy: region !== "" && !loaded, regionFailed: loaded && !regionPrices, regionName }),
    [find, national.day, national.live, region, setRegion, loaded, regionPrices, regionName],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePrices(): PricesValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePrices 는 PricesProvider 안에서만 쓴다");
  return v;
}
