import { useId } from "react";
import { TEAM_LOGOS, teamCode, teamStyle } from "@/lib/teams";

const SHIELD = "M16 1.500 28.500 5.500V15c0 7.600-5 12.700-12.500 15.500C8.500 27.700 3.500 22.600 3.500 15V5.500z";

/**
 * Team badge: a licensed logo when one is configured in TEAM_LOGOS, otherwise a
 * generated shield in the club's colours. Decorative — the team name is always shown next to it.
 */
export default function TeamBadge({ team, size = 20 }: { team: string; size?: number }) {
  const clip = useId();
  const logo = TEAM_LOGOS[team];
  if (logo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={logo} alt="" width={size} height={size} loading="lazy" className="shrink-0 object-contain" />
    );
  }
  const { primary, secondary, pattern } = teamStyle(team);
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <clipPath id={clip}>
        <path d={SHIELD} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <rect width="32" height="32" fill={primary} />
        <g fill={secondary}>
          {pattern === "plain" && <rect width="32" height="9.500" />}
          {pattern === "stripes" && (
            <>
              <rect x="8.500" width="5" height="32" />
              <rect x="18.500" width="5" height="32" />
            </>
          )}
          {pattern === "halves" && <rect x="16" width="16" height="32" />}
          {pattern === "hoops" && (
            <>
              <rect y="7" width="32" height="5" />
              <rect y="17" width="32" height="5" />
            </>
          )}
          {pattern === "sash" && <path d="M1 9 9 1 31 23 23 31z" />}
        </g>
        {/* soft highlight so flat colours read as a badge */}
        <path d="M16 0h16v32H16z" fill="#000" opacity="0.1" />
        {size >= 40 && (
          <>
            <rect x="4.500" y="12" width="23" height="9.500" rx="2" fill="#0a0d12" opacity="0.86" />
            <text
              x="16"
              y="19.300"
              textAnchor="middle"
              fontSize="7.500"
              fontWeight="700"
              fontFamily="var(--font-barlow), sans-serif"
              letterSpacing="0.6"
              fill="#fff"
            >
              {teamCode(team)}
            </text>
          </>
        )}
      </g>
      <path d={SHIELD} fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="1" />
    </svg>
  );
}
