"use client";
// 비교 영수증 한 장. 이 서비스의 얼굴이다. 결과를 카드 여러 개로 나누지 않고 종이 한 장에 담는다.
// edit 를 주면 줄을 눌러 그 자리에서 고칠 수 있고, 주지 않으면 보기만 하는 영수증이다.
import { useRef, useState } from "react";
import { calc, totalText, why } from "@/lib/compare";
import { ITEM_NAMES } from "@/lib/data";
import { day, num, sign, srcName, tone, won } from "@/lib/format";
import { searchGoods, toQuery, type OnlineGood } from "@/lib/goods";
import type { PriceHit, ReceiptItem } from "@/lib/types";
import { usePrices } from "./providers/prices";

export type ReceiptEdit = {
  /** 고치는 칸이 열린 줄. 없으면 -1 */
  editing: number;
  onToggle: (index: number) => void;
  onClose: (index: number) => void;
  onDelete: (index: number) => void;
  onAdd: () => void;
  onChange: (index: number, part: Partial<Pick<ReceiptItem, "match" | "amount" | "price" | "online">>) => void;
};

type Props = { items: ReceiptItem[]; sub: string; edit?: ReceiptEdit; label?: string };

function note(it: ReceiptItem): string {
  if (it.checked) return "";
  if (!it.raw && it.price) return "이름을 읽지 못했어요";
  if (it.unsure) return "글자가 흐려요. 눌러서 확인해 주세요";
  if (it.how === "비슷한 이름" && it.match) return "비슷한 이름으로 맞췄어요. 눌러서 확인해 주세요";
  return "";
}

/** 농산물 시세에 없는 품목을 온라인 낱개 최저가와 견주게 한다. 누를 때만 그 품목 이름을 밖으로 보낸다 */
function OnlineLookup({ it, onPick }: { it: ReceiptItem; onPick: (good: OnlineGood | undefined) => void }) {
  const [query, setQuery] = useState(() => toQuery(it.raw));
  const [state, setState] = useState<{ busy: boolean; goods: OnlineGood[] | null; note: string }>({ busy: false, goods: null, note: "" });

  const search = async () => {
    const q = toQuery(query);
    if (q.length < 2) { setState({ busy: false, goods: null, note: "찾을 이름을 두 글자 이상 적어 주세요." }); return; }
    setState({ busy: true, goods: null, note: "온라인 최저가를 찾고 있어요." });
    try {
      const goods = await searchGoods(q);
      setState({ busy: false, goods, note: goods.length ? "같은 상품을 골라 주세요. 배송비는 빠진 값이에요." : "찾은 상품이 없어요. 이름을 줄여서 다시 찾아 주세요." });
    } catch (e) {
      console.error(e);
      setState({ busy: false, goods: null, note: "온라인 최저가를 받지 못했어요. 잠시 뒤 다시 해 주세요." });
    }
  };

  if (it.online)
    return (
      <div className="online">
        <p>온라인 {it.online.per ? "" : "낱개 "}최저가 기준은 <b>{it.online.name}</b> {it.online.per ? `${it.online.per}g당 ` : ""}{won(it.online.price)}이에요. {it.online.scaled ? it.online.scaled + ". " : ""}배송비는 빠져 있어요.</p>
        <div className="r-edit-btns">
          <a href={it.online.url} target="_blank" rel="noreferrer">에누리에서 보기</a>
          <button type="button" onClick={() => onPick(undefined)}>다른 상품 찾기</button>
        </div>
      </div>
    );

  return (
    <div className="online">
      <p>온라인에서 같은 상품을 찾지 못했어요. 이름을 고쳐 다시 찾을 수 있어요.</p>
      <div className="find">
        <label>찾을 이름<input type="text" value={query} maxLength={40} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void search(); } }} /></label>
        <button type="button" className="btn" disabled={state.busy} onClick={search}>온라인 최저가 찾기</button>
      </div>
      <p aria-live="polite">{state.note}</p>
      {state.goods && state.goods.length > 0 && (
        <ul className="goods">
          {state.goods.map((g) => (
            <li key={g.url}>
              <button type="button" onClick={() => onPick(g)}>
                <span>{g.name}{g.pack > 1 && <small>{g.pack}개 묶음 값을 나눈 값</small>}</span>
                <span className="v">{g.per ? `${g.per}g당 ` : ""}{won(g.price)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Editor({ it, index, p, edit }: { it: ReceiptItem; index: number; p: PriceHit | null; edit: ReceiptEdit }) {
  const toNumber = (v: string) => Math.max(0, Number(v) || 0);
  const needAmount = it.match && p && !(it.amount != null && it.amount > 0);
  return (
    <div className="r-edit" id={`edit-${it.id}`}>
      <p>{it.raw ? <>영수증에 적힌 이름 <b>{it.raw}</b></> : "직접 적는 품목이에요"}</p>
      <div className="fields">
        <label>
          비교할 품목
          <select value={it.match} onChange={(e) => edit.onChange(index, { match: e.target.value })} autoFocus>
            <option value="">시세 자료 없음</option>
            {ITEM_NAMES.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label>
          {it.online && !it.match ? (it.online.per ? "무게, g" : "개수") : `양${p ? `, ${p.u}` : ""}`}
          {/* 품목을 바꾸면 양을 다시 셈하므로 칸을 새로 그린다 */}
          <input key={`${it.match}-${it.online?.url ?? ""}`} type="number" inputMode="decimal" min={0} step="any" disabled={!p && !it.online}
            defaultValue={it.amount != null && it.amount > 0 ? it.amount : ""} onChange={(e) => edit.onChange(index, { amount: toNumber(e.target.value) })} />
        </label>
        <label>
          가격, 원
          <input type="number" inputMode="numeric" min={0} step={10} defaultValue={it.price || ""} onChange={(e) => edit.onChange(index, { price: toNumber(e.target.value) })} />
        </label>
      </div>
      {needAmount && (
        <p className="warn">
          {it.seen ? `영수증에 적힌 양은 ${it.seen}예요. 시세는 ${p.u} 기준이라 양을 ${p.u} 단위로 적어 주세요.` : `양이 적혀 있지 않아요. 양을 ${p.u} 단위로 적어 주세요.`}
        </p>
      )}
      {!it.match && <OnlineLookup it={it} onPick={(good) => edit.onChange(index, { online: good })} />}
      <p className="basis">
        {it.match && !p
          ? "오늘 시세 자료에 이 품목이 없어 비교에서 빠져요."
          : it.match && p
            ? `시세 기준은 ${p.where ? p.where + " " : ""}${srcName(p.src)} ${p.unit} ${won(p.price)}이에요.`
            : it.online ? "" : "시세 자료가 없는 품목은 비교에서 빠져요."}
      </p>
      <div className="r-edit-btns">
        <button type="button" className="del" onClick={() => edit.onDelete(index)}>이 줄 빼기</button>
        <button type="button" onClick={() => edit.onClose(index)}>다 고쳤어요</button>
      </div>
    </div>
  );
}

export function Receipt({ items, sub, edit, label }: Props) {
  const { find, priceDay, regionName } = usePrices();
  const rows = useRef(new Map<string, HTMLButtonElement>());
  const c = calc(items, find), by = new Map(c.used.map((x) => [x.it, x]));
  const other = c.used.filter((x) => x.p?.where === "전국").length, online = c.used.filter((x) => !x.p).length;

  // 고치는 칸을 닫으면 그 줄로 초점을 돌려준다. 키보드로 쓰는 사람이 자리를 잃지 않게 한다
  const close = (index: number, id: string) => {
    edit?.onClose(index);
    requestAnimationFrame(() => rows.current.get(id)?.focus());
  };

  const body = (
    <>
      <p className="r-title">바로비스 비교 영수증</p>
      <p className="r-sub">{sub}, 품목 {c.used.length}개 비교</p>
      <hr className="r-cut" />
      <div className="r-cols" aria-hidden="true"><span>품목</span><span>내 가격</span><span>평균</span><span>차이</span></div>
      <ul>
        {items.map((it, i) => {
          const x = by.get(it), p = find(it);
          const title = x ? x.label : it.raw || it.match || "직접 적은 품목";
          const warn = edit ? note(it) : "";
          const cells = (
            <>
              <span className="n"><b>{title}</b>{x && !x.p && <small>{it.online?.scaled ? "온라인 최저가를 용량에 맞춰 견줌" : "온라인 낱개 최저가와 견줌"}</small>}{warn && <small className="warn">{warn}</small>}</span>
              {x ? (
                <><span className="v">{num(it.price)}</span><span className="v">{num(x.avg)}</span><span className={`v d ${tone(x.pct)}`}>{sign(x.pct)}</span></>
              ) : (
                <span className="v why">{why(it, find)}</span>
              )}
            </>
          );
          if (!edit) return <li key={it.id} className={x ? undefined : "off"}><div className="r-row">{cells}</div></li>;
          const open = edit.editing === i;
          return (
            <li key={it.id} className={x ? undefined : "off"}>
              <button type="button" className="r-row" aria-expanded={open} aria-controls={open ? `edit-${it.id}` : undefined}
                ref={(el) => { if (el) rows.current.set(it.id, el); else rows.current.delete(it.id); }} onClick={() => edit.onToggle(i)}>
                {cells}
              </button>
              {open && <Editor it={it} index={i} p={p} edit={{ ...edit, onClose: (index) => close(index, it.id) }} />}
            </li>
          );
        })}
      </ul>
      {edit && <button className="r-add" type="button" onClick={edit.onAdd}>품목 추가</button>}
      <hr className="r-cut" />
      <dl className="r-sum"><dt>내가 낸 값</dt><dd>{won(c.paid)}</dd><dt>평균이었다면</dt><dd>{won(c.avg)}</dd></dl>
      <hr className="r-cut" />
      {c.used.length ? (
        <p className="r-total"><span>평균보다</span><span className={tone(c.pct)}>{totalText(c)}</span></p>
      ) : (
        <p className="r-total none">아직 비교할 수 있는 품목이 없어요. 줄을 눌러 품목과 양, 가격을 적어 주세요.</p>
      )}
      <hr className="r-cut" />
      <p className="r-foot">
        평균 가격 출처는 농산물유통정보 일일 소매 평균, {regionName ? `${regionName} 기준, ` : ""}기준일 {day(priceDay)}
        {other > 0 && <><br />{regionName}에 값이 없는 {other}개 품목은 전국 평균과 견줬어요</>}
        {online > 0 && <><br />{online}개 품목은 온라인 낱개 최저가와 견줬어요. 출처는 에누리 가격비교, 배송비는 빠져 있어요</>}
      </p>
    </>
  );

  return edit ? <article className="receipt" aria-live="polite">{body}</article> : <div className="receipt" aria-label={label}>{body}</div>;
}
