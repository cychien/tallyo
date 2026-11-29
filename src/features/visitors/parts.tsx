import { File01Icon, FlashIcon, Globe02Icon, Target02Icon } from "@hugeicons/core-free-icons";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import type { VisitorAction, VisitorClient, VisitorKind, VisitorSummary } from "../../../analytics/index.js";
import { Icon } from "../../components/icon.js";
import { Badge } from "../../components/ui/badge.js";
import { messages } from "../../i18n/index.js";
import { ClientIcon, clientValueText } from "../../lib/clients.js";
import { countryName, flagEmoji } from "../../lib/countries.js";
import { cx } from "../../lib/cx.js";
import { useClayAvatar } from "./clay-avatar.js";

const m = messages({
  "zh-TW": { anonymous: "訪客 {code}", user: "用戶", online: "正在線上", all: "全部", visitors: "訪客", usersShort: "用戶", view: "瀏覽 {path}" },
  "zh-CN": { anonymous: "访客 {code}", user: "用户", online: "在线", all: "全部", visitors: "访客", usersShort: "用户", view: "浏览 {path}" },
  en: { anonymous: "Visitor {code}", user: "User", online: "Online", all: "All", visitors: "Visitors", usersShort: "Users", view: "Viewed {path}" },
});

export type VisitorIdentity = Pick<VisitorSummary, "id" | "userId" | "anonymousId">;

export const KIND_LABELS: Readonly<Record<VisitorKind, string>> = { all: m("all"), anonymous: m("visitors"), users: m("usersShort") };

/** A user by the id the site gave them; an anonymous visitor by the start of its browser's id. */
export function visitorName(visitor: VisitorIdentity): string {
  if (visitor.userId) return visitor.userId;
  return m("anonymous", { code: (visitor.anonymousId ?? visitor.id).replace(/-/g, "").slice(-6).toUpperCase() });
}

/** The visitor's Clay face (a quiet circle while it loads), ringed by a translucent inset outline. */
export function VisitorAvatar({ visitor, size = 28, online = false }: { readonly visitor: VisitorIdentity; readonly size?: number; readonly online?: boolean }) {
  const face = useClayAvatar(visitor.id);
  const ring = "rounded-full outline-1 -outline-offset-1 outline-ink/10";
  return (
    <span className="relative shrink-0" style={{ width: size, height: size }}>
      {face ? <img src={face} alt="" width={size} height={size} decoding="async" className={cx("block size-full", ring)} /> : <span aria-hidden className={cx("block size-full bg-well", ring)} />}
      {online ? <OnlineDot className="absolute -right-px -bottom-px ring-2 ring-white" /> : null}
    </span>
  );
}

export function OnlineDot({ className }: { readonly className?: string | undefined }) {
  return <i aria-hidden className={cx("block size-2 shrink-0 rounded-full bg-brand", className)} />;
}

export function UserBadge() {
  return (
    <Badge tone="neutral" size="sm">
      {m("user")}
    </Badge>
  );
}

/** The visitor's name as a link to their page. */
export function VisitorLink({ siteId, visitor, className }: { readonly siteId: string; readonly visitor: VisitorIdentity; readonly className?: string | undefined }) {
  return (
    <span className={cx("flex min-w-0 items-center gap-1.5", className)}>
      <Link
        to="/sites/$siteId/visitors/$visitorId"
        params={{ siteId, visitorId: visitor.id }}
        search={(previous) => previous}
        className={cx("truncate font-medium transition-colors hover:text-brand", visitor.userId ? "text-ink" : "text-ink-2")}
      >
        {visitorName(visitor)}
      </Link>
    </span>
  );
}

export function OnlineLabel() {
  return (
    <span className="inline-flex items-center gap-1.5 font-medium text-brand-ink">
      <OnlineDot />
      {m("online")}
    </span>
  );
}

function Flag({ code }: { readonly code: string }) {
  const flag = flagEmoji(code);
  return flag ? <span aria-hidden className="text-13">{flag}</span> : <Icon icon={Globe02Icon} size={14} className="text-faint" />;
}

/** Where and on what: the country's flag with the city, then the device and the browser as marks named on hover. `compact` keeps the place only. */
export function ClientMeta({ client, compact = false, className }: { readonly client: Pick<VisitorClient, "country" | "city" | "browser" | "device">; readonly compact?: boolean; readonly className?: string | undefined }) {
  const country = client.country ? countryName(client.country) : "";
  const place = [client.city, country].filter(Boolean).join(", ");
  return (
    <span className={cx("flex min-w-0 items-center gap-x-2 whitespace-nowrap", className)}>
      <span className="inline-flex items-center gap-1 text-11.5 text-ink-2" title={place || undefined}>
        <Flag code={client.country} />
        {client.city || country}
      </span>
      {client.device && !compact ? (
        <span className="inline-flex items-center" title={clientValueText("device", client.device)}>
          <ClientIcon dimension="device" value={client.device} />
        </span>
      ) : null}
      {client.browser && !compact ? (
        <span className="inline-flex items-center" title={clientValueText("browser", client.browser)}>
          <ClientIcon dimension="browser" value={client.browser} size={13} />
        </span>
      ) : null}
    </span>
  );
}

export const ACTION_ICONS = { pageview: File01Icon, event: FlashIcon, goal: Target02Icon } as const;

/** A page as 瀏覽 /path, an event by its name (in quiet gray unless `quiet` is off), a completed goal as a green tag that stands out. */
export function ActionLabel({ action, quiet = true, className }: { readonly action: VisitorAction; readonly quiet?: boolean; readonly className?: string | undefined }): ReactNode {
  const text = action.kind === "pageview" ? m("view", { path: action.label }) : action.label;
  if (action.kind === "goal") {
    return (
      <Badge tone="green" className={cx("min-w-0 max-w-full", className)}>
        <span className="truncate" title={text}>
          {text}
        </span>
      </Badge>
    );
  }
  return (
    <span className={cx("block min-w-0 truncate", quiet ? "text-mute-2" : "text-ink-2", className)} title={text}>
      {text}
    </span>
  );
}
