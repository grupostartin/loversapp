"use client";

// Ícones animados do lucide-animated.com. Tocam ao entrar na tela e quando o ponteiro
// passa pelo bloco marcado com data-icon-host (cartão, botão ou item do menu).
import { useEffect, useRef, type ForwardRefExoticComponent, type HTMLAttributes, type RefAttributes } from "react";
import { ActivityIcon } from "../icons-animated/activity";
import { ArrowDownRightIcon } from "../icons-animated/arrow-down-right";
import { ArrowUpRightIcon } from "../icons-animated/arrow-up-right";
import { BadgePercentIcon } from "../icons-animated/badge-percent";
import { CalendarDaysIcon } from "../icons-animated/calendar-days";
import { ChartColumnIncreasingIcon } from "../icons-animated/chart-column-increasing";
import { CircleDollarSignIcon } from "../icons-animated/circle-dollar-sign";
import { ClipboardCheckIcon } from "../icons-animated/clipboard-check";
import { ClockIcon } from "../icons-animated/clock";
import { FlameIcon } from "../icons-animated/flame";
import { LayoutGridIcon } from "../icons-animated/layout-grid";
import { MapPinIcon } from "../icons-animated/map-pin";
import { PlusIcon } from "../icons-animated/plus";
import { TicketIcon } from "../icons-animated/ticket";
import { TrendingDownIcon } from "../icons-animated/trending-down";
import { TrendingUpIcon } from "../icons-animated/trending-up";
import { UserCheckIcon } from "../icons-animated/user-check";
import { UsersIcon } from "../icons-animated/users";
import { WalletIcon } from "../icons-animated/wallet";

type Handle = { startAnimation: () => void; stopAnimation: () => void };
type Icon = ForwardRefExoticComponent<HTMLAttributes<HTMLDivElement> & { size?: number } & RefAttributes<Handle>>;

const ICONS = {
  activity: ActivityIcon,
  down: ArrowDownRightIcon,
  up: ArrowUpRightIcon,
  coupon: BadgePercentIcon,
  calendar: CalendarDaysIcon,
  chart: ChartColumnIncreasingIcon,
  money: CircleDollarSignIcon,
  list: ClipboardCheckIcon,
  clock: ClockIcon,
  flame: FlameIcon,
  grid: LayoutGridIcon,
  pin: MapPinIcon,
  plus: PlusIcon,
  ticket: TicketIcon,
  trendDown: TrendingDownIcon,
  trendUp: TrendingUpIcon,
  door: UserCheckIcon,
  team: UsersIcon,
  wallet: WalletIcon,
} satisfies Record<string, Icon>;

export type IconName = keyof typeof ICONS;

export function LiveIcon({ name, size = 18, delay = 250 }: { name: IconName; size?: number; delay?: number }) {
  const Component: Icon = ICONS[name];
  const handle = useRef<Handle>(null);
  const wrapper = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let reset = 0;
    const play = () => {
      clearTimeout(reset);
      handle.current?.startAnimation();
      reset = window.setTimeout(() => handle.current?.stopAnimation(), 1400);
    };
    const first = window.setTimeout(play, delay);
    const host = wrapper.current?.closest("[data-icon-host]") ?? wrapper.current;
    host?.addEventListener("pointerenter", play);
    host?.addEventListener("focusin", play);
    return () => {
      clearTimeout(first);
      clearTimeout(reset);
      host?.removeEventListener("pointerenter", play);
      host?.removeEventListener("focusin", play);
    };
  }, [delay]);

  return (
    <span ref={wrapper} className="live-icon" aria-hidden="true">
      <Component ref={handle} size={size} />
    </span>
  );
}
