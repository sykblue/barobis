// 로그인과 계정 기록 저장. 비밀번호를 받지 않고 메일로 온 링크로 로그인한다.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// 아래 주소와 키는 브라우저에 공개되는 값이다. 표(brv_trips)는 본인 기록만 읽고 쓰게 막아 두었다.
// 다른 프로젝트로 바꿀 때는 NEXT_PUBLIC_ 환경변수로 덮어쓴다.
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://vphahrrpnyjzuzkfvkyb.supabase.co";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_JH2IDjJsUvO2OtpOsusq3A_Z45mdtdQ";

/** 계정에 저장하는 장보기 한 줄 */
export type TripRow = { shopped_on: string; item_count: number; diff_pct: number };

let client: SupabaseClient | null = null;

/** 브라우저에서만 부른다. 한 번 만든 것을 계속 쓴다 */
export function getSupabase(): SupabaseClient {
  if (!client) client = createClient(URL, KEY);
  return client;
}
