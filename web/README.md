# 바로비스 web

장 본 영수증을 올리면 품목마다 농산물 소매 평균 가격과 견줘 비교 영수증 한 장으로 정리하는 서비스입니다.
`../prototype`(HTML과 JavaScript)을 Next.js와 TypeScript로 옮긴 판입니다. 화면 모양은 `../DESIGN.md`를 따릅니다.

## 실행

```
npm install        # 읽기 엔진 파일을 public/ort 로 복사하는 일도 같이 한다
npm run dev        # http://localhost:3000
```

내 PC에 `KAMIS_KEY`가 없어도 됩니다. 개발 서버는 `.env.development`의 주소에서 시세를 대신 받아 옵니다.

## 검사

| 명령 | 하는 일 |
|---|---|
| `npm run typecheck` | 타입 검사 |
| `npm run lint` | 코드 검사 |
| `npm run test` | 품목 잇기, 줄 풀기, 비교 셈 시험 (Vitest) |
| `npm run build` 뒤 `npm run e2e` | 사용자 흐름 시험. PC와 휴대폰 폭 (Playwright, 이 PC의 Edge) |

## 폴더

| 곳 | 내용 |
|---|---|
| `app/` | 주소마다의 화면과 `api/prices` 서버 경로. `tokens.css`, `app.css` |
| `components/` | 화면 부품. `providers/`는 시세, 로그인, 영수증 읽기 흐름의 상태 |
| `lib/` | 화면에 기대지 않는 코드. 품목 잇기 `match.ts`, 줄 풀기 `parse.ts`, 글자 읽기 `ocr.ts`, 비교 셈 `compare.ts` |
| `lib/data/` | 품목표와 받아 둔 시세, 학습 기록. `../tools`의 스크립트가 만든다. 손으로 고치지 않는다 |
| `public/models/` | 글자 찾기와 읽기 모델 |
| `tests/`, `e2e/` | 시험 |

## 환경변수

| 이름 | 어디에 | 내용 |
|---|---|---|
| `KAMIS_KEY` | 서버 | 농산물유통정보 인증키. 코드와 저장소에 적지 않는다 |
| `PRICE_FALLBACK_URL` | 서버, 개발용 | 인증키가 없을 때 시세를 대신 받을 주소 |

둘 다 없으면 받아 둔 시세(`lib/data/baro-data.json`)로 비교하고, 바닥줄에 받아 둔 값이라고 적습니다.

## 저장소와 배포에 넣지 않는 것

실제 영수증 사진(`../receipts`), `.env.local`, 학습 자료(`../train`의 data, out).
