import type { Metadata } from "next";
import { HistoryScreen } from "@/components/HistoryScreen";

export const metadata: Metadata = { title: "지난 장보기" };

export default function HistoryPage() {
  return <HistoryScreen />;
}
