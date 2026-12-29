"use client";
// 로그인. 메일로 온 링크를 누르면 로그인된다. 비밀번호는 받지 않는다
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth } from "./providers/auth";

export function LoginScreen() {
  const router = useRouter();
  const { user, sendLink } = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState("");

  // 이미 로그인한 사람은 내 계정으로 보낸다
  useEffect(() => { if (user) router.replace("/account"); }, [user, router]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) { setMessage("이메일 주소를 확인해 주세요."); input.current?.focus(); return; }
    setBusy(true);
    setMessage("");
    const failed = await sendLink(address);
    setBusy(false);
    if (failed) setMessage(failed);
    else setSentTo(address);
  };

  if (sentTo)
    return (
      <section className="narrow" aria-labelledby="h-sent">
        <h1 id="h-sent">메일을 보냈어요</h1>
        <p className="lead">{sentTo} 으로 온 링크를 누르면 로그인돼요. 메일이 안 보이면 스팸함을 확인해 주세요.</p>
        <div className="stack">
          <Link className="btn primary wide" href="/">처음 화면으로</Link>
          <button className="btn wide" type="button" onClick={() => setSentTo("")}>다른 주소로 다시 보내기</button>
        </div>
      </section>
    );

  return (
    <section className="narrow" aria-labelledby="h-login">
      <h1 id="h-login">로그인</h1>
      <p className="lead">로그인하면 지난 장보기를 다른 기기에서도 볼 수 있어요. 비밀번호는 없고, 메일로 온 링크를 누르면 로그인돼요.</p>
      <form onSubmit={submit} noValidate>
        <label className="one">
          이메일 주소
          <input ref={input} type="email" autoComplete="email" inputMode="email" placeholder="name@example.com" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <p className="msg" aria-live="polite">{message}</p>
        <div className="stack">
          <button className="btn primary wide" type="submit" disabled={busy}>로그인 링크 받기</button>
          <Link className="link" href="/">로그인하지 않고 계속 쓰기</Link>
        </div>
      </form>
      <p className="hint">로그인하지 않아도 비교는 끝까지 할 수 있고, 기록은 이 기기에만 저장돼요. 계정에는 날짜, 품목 수, 평균과의 차이만 저장해요.</p>
    </section>
  );
}
