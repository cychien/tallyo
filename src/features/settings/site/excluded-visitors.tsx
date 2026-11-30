import { ArrowTurnBackwardIcon, BanIcon } from "@hugeicons/core-free-icons";
import { useActionMutation, useActionSuspenseQuery } from "@parlor/client/react";

import { Button } from "../../../components/ui/button.js";
import { SettingsCard } from "../../../components/ui/card.js";
import { EmptyState, Notice } from "../../../components/ui/feedback.js";
import { messages } from "../../../i18n/index.js";
import { errorMessage, formatDate } from "../../../lib/format.js";
import { ClientMeta, VisitorAvatar, visitorName } from "../../visitors/parts.js";

const m = messages({
  "zh-TW": {
    title: "排除的訪客",
    titleCount: "排除的訪客 · {n}",
    empty: "沒有排除的訪客",
    emptyBody: "在訪客歷程的列表或訪客頁按「排除訪客」，例如自己、同事或測試帳號，他們的活動就不會算進報表。",
    excludedOn: "{date} 排除",
    excludedBy: "{name} 於 {date} 排除",
    restore: "還原",
  },
  "zh-CN": {
    title: "排除的访客",
    titleCount: "排除的访客 · {n}",
    empty: "没有排除的访客",
    emptyBody: "在访客历程的列表或访客页点击“排除访客”，例如自己、同事或测试账号，他们的活动就不会计入报表。",
    excludedOn: "{date} 排除",
    excludedBy: "{name} 于 {date} 排除",
    restore: "恢复",
  },
  en: {
    title: "Excluded visitors",
    titleCount: "Excluded visitors · {n}",
    empty: "No excluded visitors",
    emptyBody: "Choose Exclude visitor in the visitor list or on a visitor's page, for yourself, a colleague or a test account, and their activity stops counting in reports.",
    excludedOn: "Excluded {date}",
    excludedBy: "Excluded by {name} on {date}",
    restore: "Restore",
  },
});

/** The visitors taken out of the site's numbers, each brought back with all their history by Restore. */
export function ExcludedVisitorsCard({ siteId }: { readonly siteId: string }) {
  const { data: excluded } = useActionSuspenseQuery("listExcludedVisitors", { siteId });
  const restore = useActionMutation("restoreVisitor");

  if (excluded.length === 0) {
    return (
      <SettingsCard title={m("title")}>
        <EmptyState icon={BanIcon} title={m("empty")}>
          {m("emptyBody")}
        </EmptyState>
      </SettingsCard>
    );
  }

  return (
    <SettingsCard title={m("titleCount", { n: excluded.length })}>
      <div className="-mx-5 -mt-1 -mb-5">
        {restore.error ? (
          <div className="px-5 pb-3">
            <Notice tone="error">{errorMessage(restore.error)}</Notice>
          </div>
        ) : null}
        <ul className="border-t border-line-2">
          {excluded.map((visitor) => {
            const date = formatDate(visitor.excludedAt);
            return (
              <li key={visitor.id} className="grid min-h-[60px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-line-2 py-2 pr-3 pl-5 last:rounded-b-card last:border-b-0 @2xl/main:grid-cols-[minmax(0,1fr)_200px_auto]">
                <div className="flex min-w-0 items-center gap-3">
                  <VisitorAvatar visitor={visitor} size={32} />
                  <div className="grid min-w-0">
                    <b className="truncate text-13.5 font-medium text-ink">{visitorName(visitor)}</b>
                    <ClientMeta client={{ ...visitor, browser: "", device: "" }} className="h-[18px]" />
                  </div>
                </div>
                <span className="hidden truncate text-12.5 text-mute-2 @2xl/main:block">
                  {visitor.excludedBy ? m("excludedBy", { name: visitor.excludedBy, date }) : m("excludedOn", { date })}
                </span>
                <Button
                  size="xs"
                  variant="secondary"
                  icon={ArrowTurnBackwardIcon}
                  disabled={restore.isPending}
                  loading={restore.isPending && restore.variables?.visitorId === visitor.id}
                  onClick={() => restore.mutate({ siteId, visitorId: visitor.id })}
                >
                  {m("restore")}
                </Button>
              </li>
            );
          })}
        </ul>
      </div>
    </SettingsCard>
  );
}
