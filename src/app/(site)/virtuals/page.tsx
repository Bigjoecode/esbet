import type { Metadata } from "next";
import VirtualsView from "@/components/VirtualsView";

export const metadata: Metadata = {
  title: "Virtual football",
  description: "Virtual League football: a new round every three minutes, all day and night.",
};

export default function VirtualsPage() {
  return <VirtualsView />;
}
