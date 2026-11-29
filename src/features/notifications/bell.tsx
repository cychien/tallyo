import { useActionMutation, useActionQuery } from "@parlor/client/react";
import { Notification02Icon, Settings02Icon } from "@hugeicons/core-free-icons";
import { Link, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";

import type { NotificationItem } from "../../../actions/notifications.js";
import mascotLookout from "../../assets/brand/mascot-lookout.webp";
import { Icon } from "../../components/icon.js";
import { Popover } from "../../components/ui/overlay.js";
import { intlLocale, messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { activeOrg, setActiveOrg } from "../../org.js";
import { KindIcon } from "./kind-icon.js";
import { onPushOpen } from "./push.js";
import { monthDay } from "../settings/dates.js";

const m = messages({
  "zh-TW": {
    all: "全部",
    order: "訂單",
    source: "來源",
    goal: "目標",
    notifications: "通知",
    settings: "通知設定",
    unread: "未讀",
    emptyFiltered: "這一類還沒有消息",
    empty: "還沒有消息",
    emptyBody: "有新訂單、新來源或流量暴衝時，會在這裡告訴你。",
    today: "今天",
    yesterday: "昨天",
    earlier: "更早",
  },
  "zh-CN": {
    all: "全部",
    order: "订单",
    source: "来源",
    goal: "目标",
    notifications: "通知",
    settings: "通知设置",
    unread: "未读",
    emptyFiltered: "这一类还没有消息",
    empty: "还没有消息",
    emptyBody: "有新订单、新来源或流量激增时，会在这里通知你。",
    today: "今天",
    yesterday: "昨天",
    earlier: "更早",
  },
  en: {
    all: "All",
    order: "Orders",
    source: "Sources",
    goal: "Goals",
    notifications: "Notifications",
    settings: "Notification settings",
    unread: "Unread",
    emptyFiltered: "Nothing in this category yet",
    empty: "No news yet",
    emptyBody: "New orders, new sources and traffic spikes show up here.",
    today: "Today",
    yesterday: "Yesterday",
    earlier: "Earlier",
  },
});

type Tab = "all" | "order" | "source" | "goal";

const TABS: readonly { readonly id: Tab; readonly label: string }[] = [
  { id: "all", label: m("all") },
  { id: "order", label: m("order") },
  { id: "source", label: m("source") },
  { id: "goal", label: m("goal") },
];

/**
 * The bell in every page's header: a dot while there is news you have not seen, and the
 * notification center when tapped. Opening it is reading it, so there is no mark-as-read.
 */
export function NotificationBell() {
  const { data } = useActionQuery("hasUnreadNotifications", {});
  const [open, setOpen] = useState(false);
  const openUrl = useOpenNotification();
  useEffect(() => onPushOpen(openUrl), [openUrl]);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="end"
      label={m("notifications")}
      triggerClassName="relative grid size-8 shrink-0 place-items-center rounded-md text-faint transition-colors outline-none hover:bg-ink/[0.05] hover:text-ink focus-visible:shadow-focus data-[popup-open]:bg-well data-[popup-open]:text-ink"
      trigger={
        <>
          <Icon icon={Notification02Icon} size={17} strokeWidth={1.9} />
          {data?.unread ? <span className="absolute top-[7px] right-[7px] size-[7px] rounded-full bg-brand shadow-[0_0_0_2px_var(--color-paper)]" /> : null}
        </>
      }
      className="w-[min(400px,calc(100vw-24px))] !p-0"
    >
      {open ? (
        <Inbox
          onOpen={(url) => {
            setOpen(false);
            openUrl(url);
          }}
        />
      ) : null}
    </Popover>
  );
}

function Inbox({ onOpen }: { readonly onOpen: (url: string) => void }) {
  const { data, isPending } = useActionQuery("listNotifications", {});
  const markRead = useActionMutation("markNotificationsRead");
  const [tab, setTab] = useState<Tab>("all");
  const unreadAtOpen = useRef<ReadonlySet<string> | null>(null);

  useEffect(() => {
    if (!data || unreadAtOpen.current) return;
    unreadAtOpen.current = new Set(data.items.filter((item) => item.unread).map((item) => item.id));
    if (unreadAtOpen.current.size > 0) markRead.mutate({});
  }, [data, markRead]);

  const items = useMemo(() => (data?.items ?? []).filter((item) => tab === "all" || item.category === tab), [data, tab]);
  const showAbout = new Set(data?.items.map((item) => item.about)).size > 1;

  return (
    <div className="flex max-h-[min(640px,calc(100dvh-80px))] flex-col">
      <div className="flex items-center gap-2 pt-3 pr-2.5 pb-2 pl-4">
        <h2 className="text-15 font-semibold text-ink">{m("notifications")}</h2>
        <Link to="/settings/notifications" aria-label={m("settings")} title={m("settings")} className="ml-auto grid size-7 place-items-center rounded-md text-mute-2 hover:bg-ink/[0.05] hover:text-ink">
          <Icon icon={Settings02Icon} size={16} />
        </Link>
      </div>
      <div role="tablist" className="flex gap-1 px-3.5 pb-2.5">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cx(
              "h-7 rounded-full px-3 text-12.5 transition-colors",
              tab === id ? "bg-ink font-medium text-paper" : "text-mute shadow-[inset_0_0_0_1px_var(--color-line)] hover:text-ink",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto border-t border-line-2">
        {isPending ? null : items.length === 0 ? (
          <Empty filtered={tab !== "all" && (data?.items.length ?? 0) > 0} />
        ) : (
          groupsOf(items).map(([label, rows]) => (
            <section key={label}>
              <h3 className="px-4 pt-2.5 pb-1 text-11.5 font-medium text-faint">{label}</h3>
              {rows.map((item) => (
                <Row key={item.id} item={item} unread={unreadAtOpen.current?.has(item.id) ?? item.unread} showAbout={showAbout} onOpen={onOpen} />
              ))}
            </section>
          ))
        )}
      </div>
      <div className="surface-noise flex items-center rounded-b-xl border-t border-line-2 bg-footer px-4 py-2.5">
        <Link to="/settings/notifications" className="ml-auto text-12 font-medium text-brand hover:underline">
          {m("settings")}
        </Link>
      </div>
    </div>
  );
}

function Row({ item, unread, showAbout, onOpen }: { readonly item: NotificationItem; readonly unread: boolean; readonly showAbout: boolean; readonly onOpen: (url: string) => void }) {
  return (
    <button
      onClick={() => onOpen(item.url)}
      className={cx("relative flex w-full gap-3 px-4 py-2.5 text-left transition-colors hover:bg-ink/[0.025]", unread && "bg-brand-tint/60")}
    >
      {unread ? <span aria-label={m("unread")} className="absolute top-[22px] left-[7px] size-1.5 rounded-full bg-brand" /> : null}
      <KindIcon kind={item.kind} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <b className="min-w-0 truncate text-13 font-semibold text-ink">{item.title}</b>
          <time dateTime={item.at} className="ml-auto shrink-0 text-11.5 text-faint tabular-nums">
            {timeOf(item.at)}
          </time>
        </span>
        <span className="mt-px block text-12.5 text-mute">{item.body}</span>
        {showAbout ? <span className="mt-1 block truncate text-11.5 text-mute-2">{item.about}</span> : null}
      </span>
    </button>
  );
}

function Empty({ filtered }: { readonly filtered: boolean }) {
  return (
    <div className="grid justify-items-center gap-1.5 px-6 pt-6 pb-8 text-center">
      <img src={mascotLookout} alt="" width={288} height={288} decoding="async" className="size-24" />
      <b className="text-13.5 font-semibold text-ink">{filtered ? m("emptyFiltered") : m("empty")}</b>
      <p className="text-12.5 text-mute">{m("emptyBody")}</p>
    </div>
  );
}

/** Goes where a notification points: inside the org this tab is in, or into its org after switching. */
function useOpenNotification(): (url: string) => void {
  const router = useRouter();
  return useMemo(
    () => (url: string) => {
      const target = new URL(url, window.location.origin);
      const org = target.searchParams.get("org");
      target.searchParams.delete("org");
      const path = `${target.pathname}${target.search}${target.hash}`;
      if (org && org !== activeOrg()) {
        setActiveOrg(org);
        window.location.assign(path);
        return;
      }
      void router.navigate({ href: path });
    },
    [router],
  );
}

function groupsOf(items: readonly NotificationItem[]): [string, NotificationItem[]][] {
  const today = dayOf(new Date());
  const yesterday = dayOf(new Date(Date.now() - 86_400_000));
  const groups = new Map<string, NotificationItem[]>();
  for (const item of items) {
    const day = dayOf(new Date(item.at));
    const label = day === today ? m("today") : day === yesterday ? m("yesterday") : m("earlier");
    groups.set(label, [...(groups.get(label) ?? []), item]);
  }
  return [...groups];
}

function dayOf(date: Date): string {
  return date.toLocaleDateString("en-CA");
}

function timeOf(iso: string): string {
  const date = new Date(iso);
  if (dayOf(date) === dayOf(new Date())) return date.toLocaleTimeString(intlLocale, { hour: "2-digit", minute: "2-digit", hour12: false });
  return monthDay(iso);
}
