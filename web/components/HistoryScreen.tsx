"use client";
import Link from "next/link";
import { TripList } from "./TripList";
import { useAuth } from "./providers/auth";

export function HistoryScreen() {
  const { user, localTrips, remoteTrips, remoteLoading, remoteFailed, clearLocal } = useAuth();
  return (
    <section className="narrow" aria-labelledby="h-history">
      <h1 id="h-history">지난 장보기</h1>
      <p className="lead">장보기마다 평균과의 차이를 모아 봐요.</p>
      <TripList trips={user ? remoteTrips : localTrips} loading={!!user && remoteLoading} />
      {user && remoteFailed && <p className="msg" aria-live="polite">계정의 기록을 불러오지 못했어요.</p>}
      <p className="hint">
        {user
          ? "계정에 저장한 기록이에요. 날짜, 품목 수, 평균과의 차이만 저장해요."
          : "기록은 이 기기의 브라우저에만 저장돼요. 날짜, 품목 수, 평균과의 차이만 남기고 사진과 품목 이름은 남기지 않아요. 로그인하면 다른 기기에서도 볼 수 있어요."}
      </p>
      <div className="stack">
        <Link className="btn primary wide" href="/">새 영수증 비교하기</Link>
        {!user && localTrips.length > 0 && <button className="link" type="button" onClick={clearLocal}>기록 모두 지우기</button>}
      </div>
    </section>
  );
}
