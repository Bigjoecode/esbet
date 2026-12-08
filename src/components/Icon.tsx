import {
  IconBallBasketball,
  IconBallFootball,
  IconBroadcast,
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconChevronUp,
  IconCopy,
  IconGift,
  IconHome,
  IconListDetails,
  IconLock,
  IconPlus,
  IconReceipt,
  IconShieldCheck,
  IconTrash,
  IconTrophy,
  IconWallet,
  IconX,
} from "@tabler/icons-react";

const ICONS = {
  home: IconHome,
  live: IconBroadcast,
  slip: IconReceipt,
  bets: IconListDetails,
  wallet: IconWallet,
  football: IconBallFootball,
  basketball: IconBallBasketball,
  chevron: IconChevronRight,
  back: IconChevronLeft,
  close: IconX,
  lock: IconLock,
  up: IconChevronUp,
  down: IconChevronDown,
  trash: IconTrash,
  shield: IconShieldCheck,
  gift: IconGift,
  check: IconCheck,
  copy: IconCopy,
  plus: IconPlus,
  trophy: IconTrophy,
} as const;

export type IconName = keyof typeof ICONS | "hockey";

const STROKE = 1.8;

/** One icon family (Tabler) across the app. Hockey is drawn here because Tabler has no hockey icon. */
export default function Icon({
  name,
  size = 20,
  className,
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  if (name === "hockey") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={STROKE}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={className}
      >
        <path d="M8 3l5.200 11.600a1 1 0 0 0 .900 .600h5.900a1 1 0 0 1 1 1v2.800a1 1 0 0 1 -1 1h-7.700a2 2 0 0 1 -1.800 -1.200l-5.500 -12.800" />
        <path d="M2.500 18.500a3 1.500 0 1 0 6 0a3 1.500 0 1 0 -6 0" />
      </svg>
    );
  }
  const Tabler = ICONS[name];
  return <Tabler size={size} stroke={STROKE} className={className} aria-hidden="true" />;
}
