import type { MetadataRoute } from "next";

/** Lets phones and desktops install ESBet as an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ESBet",
    short_name: "ESBet",
    description: "Sports betting: football, basketball, boxing, UFC and virtual football.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0a0d12",
    theme_color: "#0a0d12",
    icons: [
      { src: "/icons/192", sizes: "192x192", type: "image/png" },
      { src: "/icons/512", sizes: "512x512", type: "image/png" },
      { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "My Bets", url: "/bets" },
      { name: "Virtuals", url: "/virtuals" },
    ],
  };
}
