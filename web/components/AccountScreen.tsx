"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { TripList } from "./TripList";
import { useAuth } from "./providers/auth";

export function AccountScreen() {
  const router = useRouter();
  const { ready, user, localTrips, remoteTrips, remoteLoading, remoteFailed, moveToAccount, signOut } = useAuth();
  const [moving, setMoving] = useState(false);
  const [message, setMessage] = useState("");

  // 로그인했는지 확인하는 동안에는 기록 자리만 회색 줄로 보여 준다. 메일의 링크로 막 들어온 경우가 여기에 해당한다
  if (!ready)
    return (
      <section className="narrow" aria-labelledby="h-account">
        <h1 id="h-account">내 계정</h1>
        <p className="lead" aria-live="polite">로그인했는지 확인하고 있어요.</p>
        <TripList trips={[]} loading />
      </section>
    );

  if (!user)
    return (
      <section className="narrow" aria-labelledby="h-account">
        <h1 id="h-account">내 계정</h1>
        <p className="lead">로그인하면 지난 장보기를 다른 기기에서도 볼 수 있어요.</p>
        <div className="stack">
          <Link className="btn primary wide" href="/login">로그인하러 가기</Link>
          <Link className="link" href="/">로그인하지 않고 계속 쓰기</Link>
        </div>
      </section>
    );

  const move = async () => {
    setMoving(true);
    setMessage("");
    const ok = await moveToAccount();
    setMoving(false);
    if (!ok) setMessage("옮기지 못했어요. 기기의 기록은 그대로 있어요.");
  };
  const logout = async () => { await signOut(); router.push("/"); };

  return (
    <section className="narrow" aria-labelledby="h-account">
      <h1 id="h-account">내 계정</h1>
      <p className="lead">{user.email} 으로 로그인되어 있어요.</p>
      {localTrips.length > 0 && (
        <div className="box">
          <b>이 기기에만 저장한 기록이 {localTrips.length}개 있어요</b>
          <p className="hint">계정으로 옮기면 다른 기기에서도 볼 수 있어요.</p>
          <div className="stack"><button className="btn wide" type="button" disabled={moving} onClick={move}>계정으로 옮기기</button></div>
        </div>
      )}
      <p className="msg" aria-live="polite">{message || (remoteFailed ? "계정의 기록을 불러오지 못했어요." : "")}</p>
      <TripList trips={remoteTrips} loading={remoteLoading} />
      <div className="stack"><button className="link" type="button" onClick={logout}>로그아웃</button></div>
    </section>
  );
}
