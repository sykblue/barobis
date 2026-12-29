"use client";
// 비교할 지역 고르기. 영수증 아래에 한 줄로 둔다
import { REGIONS } from "@/lib/prices";
import { usePrices } from "./providers/prices";

export function RegionPicker() {
  const { region, setRegion, regionBusy, regionFailed } = usePrices();
  const name = REGIONS[region] ?? "";
  const note = regionBusy ? `${name} 시세를 받고 있어요.` : regionFailed ? `${name} 시세를 받지 못해 전국 평균과 견줬어요.` : "";
  return (
    <div className="region">
      <label htmlFor="region">비교할 지역</label>
      <select id="region" value={region} disabled={regionBusy} onChange={(e) => setRegion(e.target.value)}>
        <option value="">전국 평균</option>
        {Object.entries(REGIONS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
      </select>
      <p className="hint" aria-live="polite">{note}</p>
    </div>
  );
}
