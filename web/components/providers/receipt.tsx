"use client";
// 영수증 한 장을 읽어 비교 영수증으로 만드는 흐름을 맡는다.
// 첫 화면에서 사진을 고르면 여기서 읽기를 시작하고, /receipt 화면은 이 상태를 그리기만 한다.
// 다른 화면에 다녀와도 읽은 결과가 남아 있다. 창을 닫으면 사라진다. 사진과 품목은 어디에도 저장하지 않는다.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { fillAmount } from "@/lib/compare";
import { matcher } from "@/lib/data";
import { isHeic, toJpeg } from "@/lib/heic";
import type { Step } from "@/lib/ocr";
import type { ReceiptItem } from "@/lib/types";
import { usePrices } from "./prices";

export type Phase = "idle" | "reading" | "failed" | "result";

export type Flow = {
  phase: Phase;
  /** 읽는 동안 보여 주는 안내 문구 */
  status: string;
  /** 0~1 */
  progress: number;
  /** 읽는 동안 보여 주는 사진 */
  preview: string;
  /** 사진을 다듬은 단계. 아직 없으면 null 이고 그 자리에 회색 줄을 보여 준다 */
  steps: Step[] | null;
  /** 읽은 품목 가운데 화면에 내보인 것. 한 줄씩 늘어난다 */
  shown: { raw: string; price: number }[];
  error: { title: string; hint: string } | null;
  items: ReceiptItem[];
  /** 읽은 글자 그대로 */
  rawText: string;
  /** 결과 화면에 보여 주는 낸 영수증 사진 */
  photo: string;
  /** 고치는 칸이 열린 줄. 없으면 -1 */
  editing: number;
  /** 저장하기를 눌렀는지. 줄을 고치면 다시 저장할 수 있다 */
  saved: boolean;
  message: string;
};

const IDLE: Flow = { phase: "idle", status: "", progress: 0, preview: "", steps: null, shown: [], error: null, items: [], rawText: "", photo: "", editing: -1, saved: false, message: "" };

type ReceiptValue = {
  flow: Flow;
  /** 사진 파일이나 예시 그림의 주소를 받아 읽기를 시작한다 */
  start: (src: File | string) => void;
  /** 사진 없이 빈 줄 하나로 시작한다 */
  startManual: () => void;
  setItems: Dispatch<SetStateAction<ReceiptItem[]>>;
  patch: (part: Partial<Flow>) => void;
};

const Ctx = createContext<ReceiptValue | null>(null);
let seq = 0;
export const newItem = (part: Partial<ReceiptItem> = {}): ReceiptItem => ({ id: `i${++seq}`, raw: "", match: "", amount: 1, price: 0, ...part });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function ReceiptProvider({ children }: { children: ReactNode }) {
  const { find } = usePrices();
  const [flow, setFlow] = useState<Flow>(IDLE);
  // 읽는 도중에 새 사진을 올리면 앞의 읽기는 버린다. 몇 번째 읽기인지로 가려낸다
  const run = useRef(0);
  const findRef = useRef(find);
  const blobUrl = useRef("");
  useEffect(() => { findRef.current = find; }, [find]);

  const patch = useCallback((part: Partial<Flow>) => setFlow((f) => ({ ...f, ...part })), []);
  const setItems = useCallback<Dispatch<SetStateAction<ReceiptItem[]>>>(
    (next) => setFlow((f) => ({ ...f, items: typeof next === "function" ? next(f.items) : next, saved: false, message: "" })),
    [],
  );

  const start = useCallback((src: File | string) => {
    const mine = ++run.current;
    const live = () => run.current === mine;
    const put = (part: Partial<Flow>) => { if (live()) setFlow((f) => ({ ...f, ...part })); };
    const fail = (status: string, title: string, hint: string) => put({ phase: "failed", status, progress: 1, steps: [], error: { title, hint } });
    if (blobUrl.current) { URL.revokeObjectURL(blobUrl.current); blobUrl.current = ""; }
    setFlow({ ...IDLE, phase: "reading", status: "읽을 준비를 하고 있어요." });

    void (async () => {
      let blob: Blob;
      try {
        blob = typeof src === "string" ? await (await fetch(src)).blob() : src;
      } catch (e) {
        console.error(e);
        fail("사진을 열지 못했어요.", "사진을 불러오지 못했어요", "인터넷 연결을 확인하고 다시 해 주세요.");
        return;
      }
      if (typeof src !== "string" && (await isHeic(src))) {
        put({ status: "아이폰 사진을 읽을 수 있는 형식으로 바꾸고 있어요." });
        try {
          blob = await toJpeg(src);
        } catch (e) {
          console.error(e);
          fail("사진을 열지 못했어요.", "사진 형식을 바꾸지 못했어요", "아이폰 사진 형식인 HEIC를 이 기기에서 바꾸지 못했어요. 인터넷 연결을 확인하고 다시 올리거나, 사진을 JPG로 저장해서 올려 주세요.");
          return;
        }
      }
      if (!live()) return;
      blobUrl.current = URL.createObjectURL(blob);
      put({ preview: blobUrl.current, status: "읽을 준비를 하고 있어요. 처음에는 조금 걸려요." });

      let items: ReceiptItem[] = [], rawText = "", photo = blobUrl.current, steps: Step[] = [];
      try {
        // 사진을 다듬고 글자를 읽는 일을 모두 브라우저 안에서 한다. 읽기 코드는 이때 처음 불러온다
        const { readReceipt } = await import("@/lib/ocr");
        const r = await readReceipt(blob, (status, progress) => put({ status, progress }));
        rawText = r.lines.map((l) => l.text).join("\n");
        items = r.items.map((it) => {
          const g = matcher.match(it.raw);
          return fillAmount(newItem({ raw: it.raw, match: g.item, how: g.how, price: it.price, qty: it.qty || 1, unsure: it.score < 0.6 || !it.raw }), matcher, findRef.current);
        });
        photo = r.preview.toDataURL("image/jpeg", 0.8);
        steps = r.steps;
        console.info("읽기 시간(ms)", r.ms);
      } catch (e) {
        console.error(e);
        fail("읽기를 마치지 못했어요.", "영수증을 읽지 못했어요", "읽기 도구를 받지 못했거나 이 브라우저에서 돌리지 못했어요. 인터넷 연결을 확인하고 다시 올리거나 직접 적어 주세요.");
        return;
      }
      if (!live()) return;
      put({ preview: photo, steps, progress: 1 });
      if (!items.length) {
        // 글자는 읽었는데 품목이 없으면 합계만 찍힌 카드 전표일 가능성이 크다
        if (/합\s*계|승\s*인|가맹점|거래|결제/.test(rawText)) fail("읽기를 마쳤어요.", "품목이 적힌 영수증이 아니에요", "합계만 찍힌 카드 전표에는 비교할 품목이 없어요. 품목과 가격이 줄마다 적힌 영수증을 올려 주세요.");
        else fail("읽기를 마쳤어요.", "품목을 읽지 못했어요", "사진이 흐리거나 영수증이 아닐 수 있어요. 다른 사진을 올리거나 직접 적어 주세요.");
        put({ steps, rawText });
        return;
      }
      // 읽은 품목을 한 줄씩 내보인다. 움직임 줄이기를 켠 기기에서는 한꺼번에 보여 준다
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      for (let i = 0; i < items.length; i++) {
        if (!live()) return;
        put({ shown: items.slice(0, i + 1).map((it) => ({ raw: it.raw, price: it.price })), status: `품목 ${i + 1}개를 읽었어요.` });
        if (!reduce) await wait(220);
      }
      if (!reduce) await wait(400);
      put({ phase: "result", items, rawText, photo, editing: -1, saved: false, message: "" });
    })();
  }, []);

  const startManual = useCallback(() => {
    run.current++;
    setFlow({ ...IDLE, phase: "result", items: [newItem()], editing: 0 });
  }, []);

  const value = useMemo(() => ({ flow, start, startManual, setItems, patch }), [flow, start, startManual, setItems, patch]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useReceipt(): ReceiptValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useReceipt 는 ReceiptProvider 안에서만 쓴다");
  return v;
}
