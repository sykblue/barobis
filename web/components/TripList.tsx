// 지난 장보기 목록. 줄마다 상자를 두르지 않고 선으로만 나눈다
import { day, sign, tone } from "@/lib/format";
import type { Trip } from "@/lib/types";

// 계정의 기록을 불러오는 동안에는 기록 줄의 자리를 회색 줄로 보여 준다
const SKELETON: [number, number][] = [[112, 76], [104, 84], [120, 70]];

export function TripList({ trips, loading = false }: { trips: Trip[]; loading?: boolean }) {
  if (loading)
    return (
      <ul className="list" aria-busy="true">
        {SKELETON.map(([a, b]) => (
          <li key={a} className="sk-row" aria-hidden="true">
            <span><i className="sk" style={{ width: a, height: 16 }} /><i className="sk" style={{ width: b, marginTop: 8 }} /></span>
            <i className="sk" style={{ width: 44, height: 16 }} />
          </li>
        ))}
      </ul>
    );
  return (
    <ul className="list">
      {trips.length ? (
        trips.map((h, i) => (
          <li key={`${h.date}-${i}`}>
            <span><b>{day(h.date)} 장보기</b><small>품목 {h.count}개 비교</small></span>
            <span className={`d ${tone(h.diff)}`}>{sign(h.diff)}</span>
          </li>
        ))
      ) : (
        <li className="empty">아직 기록이 없어요.</li>
      )}
    </ul>
  );
}
