import AppShell from "@/components/AppShell";

/** The betting site: header, sports menu, bet slip and footer around every customer page. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell realOdds={Boolean(process.env.ODDS_API_KEY)} demo={process.env.DEMO_CREDITS === "true"}>
      {children}
    </AppShell>
  );
}
