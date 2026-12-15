import type { Metadata } from "next";
import RacingView from "@/components/RacingView";

export const metadata: Metadata = {
  title: "Virtual Racing",
  description: "Virtual horse racing: a new race every few minutes, with fixed odds. Bet with your ESBet balance.",
};

export default function RacingPage() {
  return <RacingView />;
}
