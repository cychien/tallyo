import { useActionMutation } from "@parlor/client/react";
import { Delete02Icon } from "@hugeicons/core-free-icons";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import type { SiteDetail } from "../../../../actions/sites.js";
import { Button } from "../../../components/ui/button.js";
import { FooterEnd, SettingsCard } from "../../../components/ui/card.js";
import { ConfirmDialog } from "../../../components/ui/confirm-dialog.js";
import { lastSite } from "../../../shell/preferences.js";
import { LockedNote } from "../save-status.js";

export function DeleteSiteSection({ site, isOwner }: { readonly site: SiteDetail; readonly isOwner: boolean }) {
  const [open, setOpen] = useState(false);
  const remove = useActionMutation("deleteSite");
  const navigate = useNavigate();
  return (
    <>
      <SettingsCard
        id="delete"
        tone="danger"
        title="刪除網站"
        description="一分鐘內停止收集，這個網站的目標、已存報表與所有資料一併刪除，無法復原。"
        footer={
          <>
            {isOwner ? null : <LockedNote>只有擁有者可以刪除</LockedNote>}
            <FooterEnd>
              <Button variant="danger" icon={Delete02Icon} disabled={!isOwner} onClick={() => setOpen(true)}>
                刪除{site.name}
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
        title={`刪除${site.name}？`}
        description={`${site.domain} 會在一分鐘內停止收集，目標、已存報表與所有資料一併刪除，無法復原。`}
        confirmLabel="永久刪除網站"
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
