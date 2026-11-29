import { useActionMutation, useActionQuery } from "@parlor/client/react";
import { useNavigate } from "@tanstack/react-router";
import { type FormEvent, useEffect, useId } from "react";

import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/feedback.js";
import { Dialog } from "../../components/ui/overlay.js";
import { messages } from "../../i18n/index.js";
import { errorMessage } from "../../lib/format.js";
import { lastSite } from "../../shell/preferences.js";
import { isFull } from "../billing/limits.js";
import { UpgradeDialog } from "../billing/upgrade-dialog.js";
import { SiteFields, useSiteDraft } from "./site-fields.js";

const m = messages({
  "zh-TW": { title: "新增網站", description: "新增後會給你這個網站的安裝追蹤碼。", cancel: "取消", add: "新增網站" },
  "zh-CN": { title: "添加网站", description: "添加后会为你生成这个网站的跟踪代码。", cancel: "取消", add: "添加网站" },
  en: { title: "Add site", description: "Once added, you'll get the site's tracking snippet.", cancel: "Cancel", add: "Add site" },
});

/** Adding another site from inside the app; it opens on the new site's install section. */
export function AddSiteDialog({ open, onOpenChange }: { readonly open: boolean; readonly onOpenChange: (open: boolean) => void }) {
  const formId = useId();
  const draft = useSiteDraft();
  const create = useActionMutation("createSite");
  const navigate = useNavigate();
  const billing = useActionQuery("getBilling", {});
  const leaving = create.isPending || create.isSuccess;
  const limit = billing.data?.limits.sites;
  const full = limit !== undefined && isFull(limit) && !leaving;

  const { setName, setDomain, setDomainError } = draft;
  const { reset } = create;
  useEffect(() => {
    if (!open) return;
    setName("");
    setDomain("");
    setDomainError(null);
    reset();
  }, [open, setName, setDomain, setDomainError, reset]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const input = draft.validate();
    if (!input) return;
    create.mutate(input, {
      onSuccess: async (site) => {
        lastSite.set(site.id);
        await navigate({ to: "/sites/$siteId/settings/install", params: { siteId: site.id } });
        onOpenChange(false);
      },
    });
  };

  if (full) return <UpgradeDialog open={open} onOpenChange={onOpenChange} />;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!leaving) onOpenChange(next);
      }}
      title={m("title")}
      description={m("description")}
      footer={
        <>
          <Button variant="ghost" disabled={leaving} onClick={() => onOpenChange(false)}>
            {m("cancel")}
          </Button>
          <Button type="submit" form={formId} variant="primary" disabled={!draft.filled} loading={leaving}>
            {m("add")}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate>
        <SiteFields draft={draft} autoFocus />
        {create.error ? (
          <Notice tone="error" className="mt-4">
            {errorMessage(create.error)}
          </Notice>
        ) : null}
      </form>
    </Dialog>
  );
}
