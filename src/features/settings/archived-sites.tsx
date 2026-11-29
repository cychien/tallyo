import { useActionMutation, useActionSuspenseQuery } from "@parlor/client/react";
import { Link } from "@tanstack/react-router";
import { ArchiveIcon, ArrowTurnBackwardIcon } from "@hugeicons/core-free-icons";
import { useState } from "react";

import type { ArchivedSite } from "../../../actions/sites.js";
import { Avatar } from "../../components/ui/avatar.js";
import { Button } from "../../components/ui/button.js";
import { SettingsCard } from "../../components/ui/card.js";
import { ConfirmDialog } from "../../components/ui/confirm-dialog.js";
import { EmptyState, Notice } from "../../components/ui/feedback.js";
import { Tooltip } from "../../components/ui/overlay.js";
import { messages } from "../../i18n/index.js";
import { errorMessage, formatDate } from "../../lib/format.js";
import { canAdmin, useCurrentOrg } from "../../lib/active-org.js";
import { isFull, limitHolder } from "../billing/limits.js";

const m = messages({
  "zh-TW": {
    title: "已封存的網站",
    empty: "沒有封存的網站",
    emptyBody: "換到網站數較少的方案時，沒有保留的網站會封存在這裡。",
    titleCount: "已封存的網站 · {n}",
    description: "封存的網站停止收集新資料、不佔方案名額，報表暫時看不到；已收集的資料都保留。還原後追蹤碼不用重裝。",
    full: "{holder}的 {n} 個網站名額已滿，還原前要先刪除一個使用中的網站，或{upgrade}。",
    upgrade: "升級方案",
    archivedOn: "{date} 封存",
    fullTip: "名額已滿",
    restore: "還原",
    delete: "刪除",
    deleteTitle: "刪除{name}？",
    deleteBody: "{domain} 的報表、目標與已存報表會一併刪除，無法還原。",
    deleteConfirm: "刪除網站",
  },
  "zh-CN": {
    title: "已归档的网站",
    empty: "没有归档的网站",
    emptyBody: "切换到网站数更少的方案时，未保留的网站会归档在这里。",
    titleCount: "已归档的网站 · {n}",
    description: "归档的网站会停止采集新数据，不占用方案名额，报表暂时无法查看；已采集的数据全部保留。恢复后无需重新安装跟踪代码。",
    full: "{holder}的 {n} 个网站名额已满，恢复前需先删除一个使用中的网站，或{upgrade}。",
    upgrade: "升级方案",
    archivedOn: "{date} 归档",
    fullTip: "名额已满",
    restore: "恢复",
    delete: "删除",
    deleteTitle: "删除{name}？",
    deleteBody: "{domain} 的报表、目标与已保存报表将一并删除，且无法恢复。",
    deleteConfirm: "删除网站",
  },
  en: {
    title: "Archived sites",
    empty: "No archived sites",
    emptyBody: "When you move to a plan with fewer sites, the sites you don't keep are archived here.",
    titleCount: "Archived sites · {n}",
    description: "Archived sites stop collecting new data and don't count toward the plan, and their reports are hidden for now; collected data is kept. No need to reinstall the snippet after restoring.",
    full: "{holder}'s {n} site slots are full. Delete an active site before restoring, or {upgrade}.",
    upgrade: "upgrade your plan",
    archivedOn: "Archived {date}",
    fullTip: "No slots left",
    restore: "Restore",
    delete: "Delete",
    deleteTitle: "Delete {name}?",
    deleteBody: "Reports, goals and saved reports for {domain} are deleted with it, and can't be restored.",
    deleteConfirm: "Delete site",
  },
});

/** Sites archived to fit a smaller plan: restored by hand when the plan has room, or deleted. */
export function ArchivedSitesCard() {
  const org = useCurrentOrg();
  const { data: archived } = useActionSuspenseQuery("listArchivedSites", {});
  const { data: billing } = useActionSuspenseQuery("getBilling", {});
  const restore = useActionMutation("restoreSite");
  const remove = useActionMutation("deleteSite");
  const [deleting, setDeleting] = useState<ArchivedSite | null>(null);
  const full = isFull(billing.limits.sites);
  const admin = canAdmin(org.role);
  const owner = org.role === "owner";

  if (archived.length === 0) {
    return (
      <SettingsCard title={m("title")}>
        <EmptyState icon={ArchiveIcon} title={m("empty")}>
          {m("emptyBody")}
        </EmptyState>
      </SettingsCard>
    );
  }

  return (
    <SettingsCard
      title={m("titleCount", { n: archived.length })}
      description={m("description")}
      footer={
        admin && full ? (
          <span className="text-12.5 text-mute-2">
            {m.rich("full", {
              holder: limitHolder(billing.plan),
              n: billing.limits.sites.max ?? 0,
              upgrade: (
                <Link to="/settings/billing" className="font-medium text-brand underline-offset-2 hover:underline">
                  {m("upgrade")}
                </Link>
              ),
            })}
          </span>
        ) : undefined
      }
    >
      <div className="-mx-5 -mt-1 -mb-5">
        {restore.error ? (
          <div className="px-5 pb-3">
            <Notice tone="error">{errorMessage(restore.error)}</Notice>
          </div>
        ) : null}
        <ul className="border-t border-line-2">
          {archived.map((site) => (
            <li key={site.id} className="grid min-h-[60px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-line-2 py-2 pr-3 pl-5 last:rounded-b-card last:border-b-0 @2xl/main:grid-cols-[minmax(0,1fr)_120px_auto]">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar kind="site" name={site.name} seed={site.id} image={site.avatar} size={30} />
                <div className="min-w-0">
                  <b className="block truncate text-13.5 font-medium text-ink">{site.name}</b>
                  <small className="mt-px block truncate font-mono text-12 text-mute-2">{site.domain}</small>
                </div>
              </div>
              <span className="hidden text-12.5 text-mute-2 @2xl/main:block">{m("archivedOn", { date: formatDate(site.archivedAt) })}</span>
              <span className="flex items-center justify-end gap-1">
                {admin ? (
                  full ? (
                    <Tooltip content={m("fullTip")}>
                      <span>
                        <Button size="xs" variant="secondary" icon={ArrowTurnBackwardIcon} disabled>
                          {m("restore")}
                        </Button>
                      </span>
                    </Tooltip>
                  ) : (
                    <Button
                      size="xs"
                      variant="secondary"
                      icon={ArrowTurnBackwardIcon}
                      disabled={restore.isPending}
                      loading={restore.isPending && restore.variables?.siteId === site.id}
                      onClick={() => restore.mutate({ siteId: site.id })}
                    >
                      {m("restore")}
                    </Button>
                  )
                ) : null}
                {owner ? (
                  <Button size="xs" variant="quiet-danger" onClick={() => setDeleting(site)}>
                    {m("delete")}
                  </Button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleting(null);
            remove.reset();
          }
        }}
        title={m("deleteTitle", { name: deleting?.name ?? "" })}
        description={m("deleteBody", { domain: deleting?.domain ?? "" })}
        confirmLabel={m("deleteConfirm")}
        busy={remove.isPending}
        error={remove.error}
        onConfirm={() => {
          if (deleting) remove.mutate({ siteId: deleting.id }, { onSuccess: () => setDeleting(null) });
        }}
      />
    </SettingsCard>
  );
}
