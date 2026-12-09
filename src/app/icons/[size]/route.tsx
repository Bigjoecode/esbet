import { ImageResponse } from "next/og";

const SIZES = ["180", "192", "512"];

export function generateStaticParams() {
  return SIZES.map((size) => ({ size }));
}

/** App icons as PNG, drawn to match icon.svg. The mark sits inside the safe area for rounded masks. */
export async function GET(_request: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size } = await params;
  if (!SIZES.includes(size)) return new Response("Not found", { status: 404 });
  const px = Number(size);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#c8f53c",
          color: "#0a0d12",
          fontSize: px * 0.46,
          fontWeight: 700,
          letterSpacing: -px * 0.02,
        }}
      >
        ES
      </div>
    ),
    { width: px, height: px },
  );
}
