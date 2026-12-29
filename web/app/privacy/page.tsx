import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "개인정보 안내" };

export default function PrivacyPage() {
  return (
    <section className="narrow doc" aria-labelledby="h-privacy">
      <h1 id="h-privacy">개인정보 안내</h1>
      <p className="lead">바로비스가 무엇을 저장하고 무엇을 저장하지 않는지 적었어요.</p>

      <h2>영수증 사진</h2>
      <p>사진은 이 기기의 브라우저 안에서만 읽어요. 서버로 보내지 않고 어디에도 저장하지 않아요. 창을 닫으면 읽은 내용도 사라져요.</p>

      <h2>이 기기에 저장하는 것</h2>
      <ul>
        <li>저장하기를 누른 장보기의 날짜, 품목 수, 평균과의 차이</li>
        <li>고른 비교 지역</li>
        <li>글자를 읽는 모델 파일. 다음에 다시 받지 않으려고 브라우저에 넣어 둬요</li>
      </ul>
      <p>품목 이름과 가격은 저장하지 않아요. 기기의 기록은 지난 장보기 화면에서 한꺼번에 지울 수 있어요.</p>

      <h2>로그인하면 계정에 저장하는 것</h2>
      <ul>
        <li>로그인에 쓴 이메일 주소</li>
        <li>저장하기를 누른 장보기의 날짜, 품목 수, 평균과의 차이</li>
      </ul>
      <p>비밀번호는 받지 않아요. 계정의 기록은 본인만 읽고 쓸 수 있게 막아 두었어요. 계정의 기록을 화면에서 지우는 기능은 아직 없어요.</p>

      <h2>밖으로 나가는 요청</h2>
      <ul>
        <li>평균 가격을 받으려고 농산물유통정보에 요청해요. 이때 고른 지역만 전하고 영수증 내용은 보내지 않아요</li>
        <li>농산물 시세에 없는 품목은 온라인 최저가를 찾으려고 그 품목 이름만 우리 서버를 거쳐 가격 비교 사이트 에누리로 보내요. 가격과 사진, 누가 찾았는지는 보내지 않아요</li>
        <li>로그인과 계정 기록 저장은 Supabase를 써요</li>
      </ul>

      <h2>만들고 있는 서비스예요</h2>
      <p>2027년 1월 완성을 목표로 만들고 있어요. 저장하는 내용이 달라지면 이 화면을 먼저 고쳐요.</p>
      <div className="stack"><Link className="btn wide" href="/">처음 화면으로</Link></div>
    </section>
  );
}
