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
import { errorMessage, formatDate } from "../../lib/format.js";
import { canAdmin, useCurrentOrg } from "../../lib/active-org.js";
import { isFull, limitHolder } from "../billing/limits.js";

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
      <SettingsCard title="已封存的網站">
        <EmptyState icon={ArchiveIcon} title="沒有封存的網站">
          換到網站數較少的方案時，沒有保留的網站會封存在這裡。
        </EmptyState>
      </SettingsCard>
    );
  }

  return (
    <SettingsCard
      title={`已封存的網站 · ${archived.length}`}
      description="封存的網站停止收集新資料、不佔方案名額，報表暫時看不到；已收集的資料都保留。還原後追蹤碼不用重裝。"
      footer={
        admin && full ? (
          <span className="text-12.5 text-mute-2">
            {limitHolder(billing.plan)}的 {billing.limits.sites.max} 個網站名額已滿，還原前要先刪除一個使用中的網站，或
            <Link to="/settings/billing" className="font-medium text-brand underline-offset-2 hover:underline">
              升級方案
            </Link>
            。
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
              <span className="hidden text-12.5 text-mute-2 @2xl/main:block">{formatDate(site.archivedAt)} 封存</span>
              <span className="flex items-center justify-end gap-1">
                {admin ? (
                  full ? (
                    <Tooltip content="名額已滿">
                      <span>
                        <Button size="xs" variant="secondary" icon={ArrowTurnBackwardIcon} disabled>
                          還原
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
                      還原
                    </Button>
                  )
                ) : null}
                {owner ? (
                  <Button size="xs" variant="quiet-danger" onClick={() => setDeleting(site)}>
                    刪除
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
        title={`刪除${deleting?.name ?? ""}？`}
        description={`${deleting?.domain ?? ""} 的報表、目標與已存報表會一併刪除，無法還原。`}
        confirmLabel="刪除網站"
        busy={remove.isPending}
        error={remove.error}
        onConfirm={() => {
          if (deleting) remove.mutate({ siteId: deleting.id }, { onSuccess: () => setDeleting(null) });
        }}
      />
    </SettingsCard>
  );
}
