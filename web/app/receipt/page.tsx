import type { Metadata } from "next";
import { ReceiptScreen } from "@/components/ReceiptScreen";

export const metadata: Metadata = { title: "비교 영수증" };

export default function ReceiptPage() {
  return <ReceiptScreen />;
}
