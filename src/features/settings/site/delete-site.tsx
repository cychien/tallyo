import { useActionMutation } from "@parlor/client/react";
import { Delete02Icon } from "@hugeicons/core-free-icons";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import type { SiteDetail } from "../../../../actions/sites.js";
import { Button } from "../../../components/ui/button.js";
import { FooterEnd, SettingsCard } from "../../../components/ui/card.js";
import { ConfirmDialog } from "../../../components/ui/confirm-dialog.js";
import { messages } from "../../../i18n/index.js";
import { lastSite } from "../../../shell/preferences.js";
import { LockedNote } from "../save-status.js";

const m = messages({
  "zh-TW": {
    title: "刪除網站",
    body: "一分鐘內停止收集，這個網站的目標、已存報表與所有資料一併刪除，無法復原。",
    ownersOnly: "只有擁有者可以刪除",
    delete: "刪除{name}",
    confirmTitle: "刪除{name}？",
    confirmBody: "{domain} 會在一分鐘內停止收集，目標、已存報表與所有資料一併刪除，無法復原。",
    confirm: "永久刪除網站",
  },
  "zh-CN": {
    title: "删除网站",
    body: "一分钟内停止采集，该网站的目标、已保存报表与所有数据将一并删除，且无法恢复。",
    ownersOnly: "只有所有者可以删除",
    delete: "删除{name}",
    confirmTitle: "删除{name}？",
    confirmBody: "{domain} 将在一分钟内停止采集，目标、已保存报表与所有数据将一并删除，且无法恢复。",
    confirm: "永久删除网站",
  },
  en: {
    title: "Delete site",
    body: "Collection stops within a minute, and this site's goals, saved reports and all its data are deleted. This can't be undone.",
    ownersOnly: "Only owners can delete it",
    delete: "Delete {name}",
    confirmTitle: "Delete {name}?",
    confirmBody: "{domain} stops collecting within a minute, and its goals, saved reports and all data are deleted. This can't be undone.",
    confirm: "Delete site permanently",
  },
});

export function DeleteSiteSection({ site, isOwner }: { readonly site: SiteDetail; readonly isOwner: boolean }) {
  const [open, setOpen] = useState(false);
  const remove = useActionMutation("deleteSite");
  const navigate = useNavigate();
  return (
    <>
      <SettingsCard
        id="delete"
        tone="danger"
        title={m("title")}
        description={m("body")}
        footer={
          <>
            {isOwner ? null : <LockedNote>{m("ownersOnly")}</LockedNote>}
            <FooterEnd>
              <Button variant="danger" icon={Delete02Icon} disabled={!isOwner} onClick={() => setOpen(true)}>
                {m("delete", { name: site.name })}
              </Button>
            </FooterEnd>
          </>
        }
      />
      <ConfirmDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) remove.reset();
        }}
        title={m("confirmTitle", { name: site.name })}
        description={m("confirmBody", { domain: site.domain })}
        confirmLabel={m("confirm")}
        typeToConfirm={site.name}
        busy={remove.isPending}
        error={remove.error}
        onConfirm={() =>
          remove.mutate(
            { siteId: site.id },
            {
              onSuccess: () => {
                lastSite.set(null);
                void navigate({ to: "/", replace: true });
              },
            },
          )
        }
      />
    </>
  );
}
