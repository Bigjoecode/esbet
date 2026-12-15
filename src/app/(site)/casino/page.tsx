import type { Metadata } from "next";
import CasinoView from "@/components/CasinoView";

export const metadata: Metadata = {
  title: "Casino",
  description: "Provably-fair instant casino games: Dice and Limbo. Play with your ESBet balance.",
};

export default function CasinoPage() {
  return <CasinoView />;
}
