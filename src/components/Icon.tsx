import {
  IconBallBasketball,
  IconBallFootball,
  IconBell,
  IconBroadcast,
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconChevronUp,
  IconCopy,
  IconCreditCard,
  IconDice5,
  IconHorse,
  IconWorld,
  IconExternalLink,
  IconGift,
  IconHistory,
  IconHome,
  IconKarate,
  IconLayoutDashboard,
  IconListDetails,
  IconLock,
  IconLogout,
  IconMenu2,
  IconPlus,
  IconReceipt,
  IconShieldCheck,
  IconTrash,
  IconTrophy,
  IconUsers,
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
  mma: IconKarate,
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
  dashboard: IconLayoutDashboard,
  users: IconUsers,
  card: IconCreditCard,
  history: IconHistory,
  menu: IconMenu2,
  logout: IconLogout,
  external: IconExternalLink,
  bell: IconBell,
  casino: IconDice5,
  horse: IconHorse,
  globe: IconWorld,
} as const;

export type IconName = keyof typeof ICONS | "boxing";

const STROKE = 1.8;

/** One icon family (Tabler) across the app. The boxing glove is drawn here because Tabler has none. */
export default function Icon({
  name,
  size = 20,
  className,
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  if (name === "boxing") {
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
        <path d="M8 16v-1.200a5 5 0 0 1 -2 -4v-3.300a4.500 4.500 0 0 1 4.500 -4.500h2a4.500 4.500 0 0 1 4.500 4.500v1a2.500 2.500 0 0 1 2 2.450v1.050a4.500 4.500 0 0 1 -3 4.250v-.250z" />
        <path d="M8 16h8v4a1 1 0 0 1 -1 1h-6a1 1 0 0 1 -1 -1z" />
        <path d="M6 10.500h6a1.500 1.500 0 0 0 0 -3" />
      </svg>
    );
  }
  const Tabler = ICONS[name];
  return <Tabler size={size} stroke={STROKE} className={className} aria-hidden="true" />;
}
