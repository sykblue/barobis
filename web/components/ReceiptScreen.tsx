"use client";
// 영수증을 읽는 동안의 화면과, 다 읽은 뒤의 비교 영수증 화면
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { calc, fillAmount } from "@/lib/compare";
import { matcher } from "@/lib/data";
import { day, stamp, won } from "@/lib/format";
import { autoPick, searchGoods, toQuery } from "@/lib/goods";
import { receiptImage } from "@/lib/receipt-image";
import { Receipt, type ReceiptEdit } from "./Receipt";
import { RegionPicker } from "./RegionPicker";
import { useAuth } from "./providers/auth";
import { usePrices } from "./providers/prices";
import { newItem, useReceipt, type Flow } from "./providers/receipt";

// 읽는 동안에는 나올 내용의 자리를 회색 줄로 먼저 보여 준다. 다 읽으면 실제 내용으로 바뀐다
const SK_STEPS: [number, number][] = [[64, 120], [72, 150], [88, 96], [84, 132], [72, 110], [60, 140]];

function Reading({ flow, onManual }: { flow: Flow; onManual: () => void }) {
  return (
    <section className="narrow" aria-labelledby="h-reading">
      <h1 id="h-reading">영수증을 읽고 있어요</h1>
      <p className="lead" aria-live="polite">{flow.status}</p>
      <div className="progress"><i style={{ width: `${Math.round(flow.progress * 100)}%` }} /></div>
      <div className="read-wrap">
        {flow.preview ? <img src={flow.preview} alt="올린 영수증 사진" /> : <div className="sk sk-photo" aria-hidden="true" />}
        <ul className="reading" aria-busy={!flow.steps}>
          {flow.steps
            ? flow.steps.map((st) => <li key={st.name} className="step"><b>{st.name}</b><span>{st.detail}</span></li>)
            : SK_STEPS.map(([a, b]) => (
                <li key={`${a}-${b}`} className="step sk-row" aria-hidden="true"><i className="sk" style={{ width: a }} /><i className="sk" style={{ width: b }} /></li>
              ))}
          {flow.shown.map((it, i) => <li key={i}><span>{it.raw || "이름을 읽지 못한 줄"}</span><span>{won(it.price)}</span></li>)}
        </ul>
      </div>
      {flow.error && (
        <div className="err">
          <b>{flow.error.title}</b>
          <p className="hint">{flow.error.hint}</p>
          <div className="cta">
            <Link className="btn primary" href="/">다시 올리기</Link>
            <button className="btn" type="button" onClick={onManual}>직접 적기</button>
          </div>
        </div>
      )}
    </section>
  );
}

function Empty() {
  return (
    <section className="narrow" aria-labelledby="h-empty">
      <h1 id="h-empty">아직 올린 영수증이 없어요</h1>
      <p className="lead">영수증 사진을 올리면 여기에 비교 영수증이 나와요.</p>
      <div className="stack"><Link className="btn primary wide" href="/">영수증 올리러 가기</Link></div>
    </section>
  );
}

export function ReceiptScreen() {
  const router = useRouter();
  const { flow, startManual, setItems, patch } = useReceipt();
  const { find, priceDay } = usePrices();
  const { saveTrip } = useAuth();
  const [showPhoto, setShowPhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const tried = useRef(new Set<string>());

  // 농산물 시세에 없는 줄은 온라인 낱개 최저가를 찾아 시세처럼 채운다. 줄마다 한 번만 찾는다
  useEffect(() => {
    if (flow.phase !== "result") { tried.current.clear(); return; }
    const todo = flow.items.filter((it) => !it.match && !it.online && !tried.current.has(it.id) && toQuery(it.raw).length >= 2 && it.price > 0);
    if (!todo.length) return;
    for (const it of todo) tried.current.add(it.id);
    void (async () => {
      let picked = 0;
      for (const it of todo) {
        try {
          const query = toQuery(it.raw), good = autoPick(query, await searchGoods(query));
          if (!good) continue;
          picked++;
          // 그 사이 사용자가 품목을 골랐으면 건드리지 않는다
          setItems((list) => list.map((x) => (x.id === it.id && !x.match && !x.online ? { ...x, online: good, amount: good.per ? null : x.qty || 1 } : x)));
        } catch (e) {
          console.error(e);
        }
      }
      if (picked) patch({ message: `농산물 시세에 없는 ${picked}개 품목은 온라인 최저가를 찾았어요. 줄을 누르면 고른 상품을 볼 수 있어요.` });
    })();
  }, [flow.phase, flow.items, setItems, patch]);

  if (flow.phase === "idle") return <Empty />;
  if (flow.phase !== "result") return <Reading flow={flow} onManual={startManual} />;

  const { items, editing } = flow;
  const c = calc(items, find);
  // 다른 줄로 넘어가거나 닫으면 그 줄은 사용자가 확인한 것으로 본다. 내용이 바뀐 것은 아니라서 저장 여부는 그대로 둔다
  const checked = (index: number) => items.map((it, i) => (i === index ? { ...it, checked: true } : it));
  const edit: ReceiptEdit = {
    editing,
    onToggle: (index) => patch({ items: editing >= 0 && items[editing] ? checked(editing) : items, editing: editing === index ? -1 : index }),
    onClose: (index) => patch({ items: checked(index), editing: -1 }),
    onDelete: (index) => { setItems((list) => list.filter((_, i) => i !== index)); patch({ editing: -1 }); },
    onAdd: () => { setItems((list) => [...list, newItem()]); patch({ editing: items.length }); },
    onChange: (index, part) =>
      setItems((list) =>
        list.map((it, i) => {
          if (i !== index) return it;
          // 품목을 바꾸면 이름에 적힌 양을 그 품목의 시세 단위로 다시 셈한다
          if (part.match !== undefined) return fillAmount({ ...it, match: part.match, how: "", online: undefined }, matcher, find);
          // 온라인 상품을 고르면 양은 산 개수가 된다. 영수증에 수량이 찍혀 있으면 그 수, 없으면 한 개
          if ("online" in part) return { ...it, online: part.online, amount: part.online?.per ? null : it.qty || 1 };
          return { ...it, ...part };
        }),
      ),
  };

  const save = async () => {
    setBusy(true);
    patch({ saved: true });
    const how = await saveTrip({ date: new Date().toISOString(), count: c.used.length, diff: c.pct });
    setBusy(false);
    patch({
      saved: true,
      message:
        how === "account" ? "내 계정에 저장했어요. 지난 장보기에서 볼 수 있어요."
        : how === "device" ? "이 기기에 저장했어요. 로그인하면 다른 기기에서도 볼 수 있어요."
        : how === "device-after-fail" ? "계정에 저장하지 못해 이 기기에 저장했어요."
        : "이 브라우저는 저장을 막아 두어, 창을 닫으면 기록이 사라져요.",
    });
  };

  const download = async () => {
    try {
      const blob = await receiptImage(items, find, priceDay), a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `바로비스-비교영수증-${stamp(new Date())}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      patch({ message: "비교 영수증을 그림 파일로 받았어요." });
    } catch (e) {
      console.error(e);
      patch({ message: "그림 파일을 만들지 못했어요. 잠시 뒤 다시 해 주세요." });
    }
  };

  const photo = flow.photo;
  return (
    <section className="result" aria-labelledby="h-result">
      <h1 className="vh" id="h-result">비교 영수증</h1>
      <div className="result-top">
        <Link className="link" href="/">처음으로</Link>
        {photo && (
          <button className="link" type="button" aria-expanded={showPhoto} aria-controls="photo-col" onClick={() => setShowPhoto((v) => !v)}>
            {showPhoto ? "낸 영수증 접기" : "낸 영수증 보기"}
          </button>
        )}
      </div>
      <div className={photo ? "result-grid" : "result-grid no-photo"}>
        {photo && (
          <div className={showPhoto ? "photo show" : "photo"} id="photo-col">
            <p className="label">낸 영수증</p>
            <img src={photo} alt="올린 영수증 사진" />
            {flow.rawText && <details className="raw"><summary>읽은 글자 그대로 보기</summary><pre>{flow.rawText}</pre></details>}
          </div>
        )}
        <div>
          <div className="paper fresh"><Receipt items={items} sub={`${day(new Date())} 장보기`} edit={edit} /></div>
          <p className="hint center">줄을 누르면 품목과 양, 가격을 고칠 수 있어요.</p>
          <RegionPicker />
          <p className="saved center" aria-live="polite">{flow.message}</p>
        </div>
        <div className="side">
          <p className="label">이 영수증</p>
          <button className="btn primary" type="button" disabled={busy || flow.saved || !c.used.length} onClick={save}>저장하기</button>
          <button className="btn" type="button" disabled={!c.used.length} onClick={download}>그림으로 받기</button>
          <button className="btn only-pc" type="button" onClick={() => router.push("/")}>다른 영수증</button>
        </div>
      </div>
    </section>
  );
}
