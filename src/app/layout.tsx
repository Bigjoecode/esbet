import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const barlow = Barlow_Condensed({
  variable: "--font-barlow",
  subsets: ["latin"],
  weight: ["600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  appleWebApp: { capable: true, title: "ESBet", statusBarStyle: "black-translucent" },
  icons: { apple: "/icons/180" },
  title: { default: "ESBet — Sports betting, live odds", template: "%s · ESBet" },
  description:
    "ESBet sportsbook: odds on football, basketball, boxing and UFC, fast bet slip, accumulator bonus and booking codes.",
};

export const viewport: Viewport = {
  themeColor: "#0a0d12",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${barlow.variable} antialiased`}>
      <body className="min-h-dvh">
        {children}
      </body>
    </html>
  );
}
