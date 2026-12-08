/** Country or region flag from /public/flags (flag-icons, MIT). Decorative: the country name is shown as text. */
export function Flag({ cc, size = 20 }: { cc: string; size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/flags/${cc}.svg`}
      alt=""
      width={size}
      height={Math.round(size * 0.75)}
      loading="lazy"
      className="shrink-0 rounded-[3px] object-cover ring-1 ring-white/15"
    />
  );
}

/** Pitch markings drawn as a background layer. The parent must be `relative overflow-hidden`. */
export function FieldArt({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 400 200"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
    >
      <rect x="8" y="8" width="384" height="184" rx="2" />
      <path d="M200 8v184" />
      <circle cx="200" cy="100" r="34" />
      <circle cx="200" cy="100" r="2" fill="currentColor" />
      <path d="M8 46h58v108H8M8 74h24v52H8M66 82a26 26 0 0 1 0 36" />
      <path d="M392 46h-58v108h58M392 74h-24v52h24M334 82a26 26 0 0 0 0 36" />
      <path d="M8 16a8 8 0 0 0 8-8M384 8a8 8 0 0 0 8 8M392 184a8 8 0 0 0-8 8M16 192a8 8 0 0 0-8-8" />
    </svg>
  );
}
