"use client";
// 로그인 상태와 지난 장보기 기록을 맡는다.
// 로그인하지 않으면 기록을 이 기기에만 두고, 로그인하면 계정(Supabase)에 둔다.
import type { User } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { addTrip, clearTrips, historyStore } from "@/lib/history";
import { getSupabase, type TripRow } from "@/lib/supabase";
import type { Trip } from "@/lib/types";

export type SaveResult = "account" | "device" | "device-after-fail" | "memory";

type AuthValue = {
  /** 로그인 여부를 확인했는지. 확인 전에는 user 가 null 이어도 로그아웃 상태라고 단정하지 않는다 */
  ready: boolean;
  user: User | null;
  /** 이 기기에 저장한 기록 */
  localTrips: Trip[];
  /** 계정에 저장한 기록 */
  remoteTrips: Trip[];
  remoteLoading: boolean;
  remoteFailed: boolean;
  /** 메일로 로그인 링크를 보낸다. 실패하면 사용자에게 보여 줄 문구를 돌려준다 */
  sendLink: (email: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  saveTrip: (trip: Trip) => Promise<SaveResult>;
  /** 이 기기의 기록을 계정으로 옮긴다. 성공하면 true */
  moveToAccount: () => Promise<boolean>;
  clearLocal: () => void;
};

const Ctx = createContext<AuthValue | null>(null);
const toTrip = (r: TripRow): Trip => ({ date: r.shopped_on, count: r.item_count, diff: r.diff_pct });

async function fetchRemote(): Promise<Trip[]> {
  const { data, error } = await getSupabase()
    .from("brv_trips")
    .select("shopped_on,item_count,diff_pct")
    .order("shopped_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data as TripRow[]).map(toTrip);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const localTrips = useSyncExternalStore(historyStore.subscribe, historyStore.get, historyStore.getServer);
  const [session, setSession] = useState<{ ready: boolean; user: User | null }>({ ready: false, user: null });
  // 누구의 기록인지 같이 적어 둔다. 지금 로그인한 사람과 다르면 아직 불러오는 중이다
  const [remote, setRemote] = useState<{ userId: string; trips: Trip[]; failed: boolean } | null>(null);
  const user = session.user, userId = user?.id ?? "";

  useEffect(() => {
    const { data } = getSupabase().auth.onAuthStateChange((_event, s) => setSession({ ready: true, user: s?.user ?? null }));
    return () => data.subscription.unsubscribe();
  }, []);

  const reload = useCallback(async (id: string) => {
    try { setRemote({ userId: id, trips: await fetchRemote(), failed: false }); }
    catch (e) { console.error(e); setRemote({ userId: id, trips: [], failed: true }); }
  }, []);

  useEffect(() => {
    if (!userId) return;
    // 인증 처리 안에서 바로 표를 읽으면 멈출 수 있어 한 박자 뒤에 읽는다
    const timer = setTimeout(() => { void reload(userId); }, 0);
    return () => clearTimeout(timer);
  }, [userId, reload]);

  const mine = userId && remote?.userId === userId ? remote : null;

  const sendLink = useCallback(async (email: string) => {
    const { error } = await getSupabase().auth.signInWithOtp({ email, options: { emailRedirectTo: `${location.origin}/account` } });
    if (!error) return null;
    console.error(error);
    return /rate|limit|seconds/i.test(error.message) ? "메일을 너무 자주 요청했어요. 잠시 뒤 다시 해 주세요." : "메일을 보내지 못했어요. 잠시 뒤 다시 해 주세요.";
  }, []);

  const signOut = useCallback(async () => { await getSupabase().auth.signOut(); }, []);

  const saveTrip = useCallback(async (trip: Trip): Promise<SaveResult> => {
    if (userId) {
      const { error } = await getSupabase().from("brv_trips").insert({ item_count: trip.count, diff_pct: trip.diff });
      if (!error) { await reload(userId); return "account"; }
      console.error(error);
      addTrip(trip);
      return "device-after-fail";
    }
    return addTrip(trip) ? "device" : "memory";
  }, [userId, reload]);

  const moveToAccount = useCallback(async () => {
    if (!userId) return false;
    const rows = historyStore.get().map((h) => ({ shopped_on: h.date.slice(0, 10), item_count: h.count, diff_pct: h.diff }));
    if (!rows.length) return true;
    const { error } = await getSupabase().from("brv_trips").insert(rows);
    if (error) { console.error(error); return false; }
    clearTrips();
    await reload(userId);
    return true;
  }, [userId, reload]);

  const value = useMemo<AuthValue>(
    () => ({
      ready: session.ready, user, localTrips,
      remoteTrips: mine?.trips ?? [], remoteLoading: !!userId && !mine, remoteFailed: !!mine?.failed,
      sendLink, signOut, saveTrip, moveToAccount, clearLocal: clearTrips,
    }),
    [session.ready, user, localTrips, mine, userId, sendLink, signOut, saveTrip, moveToAccount],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth 는 AuthProvider 안에서만 쓴다");
  return v;
}
