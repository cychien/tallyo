import { useActionMutation, useActionQuery } from "@parlor/client/react";
import { type FormEvent, useId, useState } from "react";

import type { SiteDetail } from "../../../../actions/sites.js";
import { Button } from "../../../components/ui/button.js";
import { FooterEnd, SettingsCard } from "../../../components/ui/card.js";
import { Input } from "../../../components/ui/field.js";
import { messages } from "../../../i18n/index.js";
import { SaveStatus } from "../save-status.js";

const m = messages({
  "zh-TW": {
    title: "追蹤連結",
    description: "網站在短網址上的代碼，每條追蹤連結都是 tallyo.link/代碼/短碼。",
    oldStillWorks: "換代碼後，舊的代碼依舊有效。",
    adminsOnly: "只有管理員和擁有者可以修改網站設定",
    save: "儲存",
    code: "短網址代碼",
  },
  en: {
    title: "Tracked links",
    description: "The site's code on short links: every tracked link is tallyo.link/code/short-code.",
    oldStillWorks: "After changing the code, the old one keeps working.",
    adminsOnly: "Only admins and owners can change site settings",
    save: "Save",
    code: "Short link code",
  },
});

/** 追蹤連結: the site's code on tallyo.link. Earlier codes keep working, so changing it breaks no shared link. */
export function LinkCodeSection({ site, editable }: { readonly site: SiteDetail; readonly editable: boolean }) {
  const formId = useId();
  const list = useActionQuery("listLinks", { siteId: site.id });
  const save = useActionMutation("updateSiteLinkCode");
  const current = list.data?.siteCode ?? null;
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? current ?? list.data?.suggestedSiteCode ?? "";
  const dirty = draft !== null && draft !== current;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!dirty) return;
    void save.mutateAsync({ siteId: site.id, code: value }).then(() => setDraft(null), () => {});
  };
  return (
    <SettingsCard
      id="links"
      title={m("title")}
      description={m("description")}
      footer={
        <>
          <SaveStatus error={save.error} saved={save.isSuccess && !dirty} hint={editable ? m("oldStillWorks") : m("adminsOnly")} />
          {editable ? (
            <FooterEnd>
              <Button type="submit" form={formId} variant="primary" disabled={!dirty} loading={save.isPending}>
                {m("save")}
              </Button>
            </FooterEnd>
          ) : null}
        </>
      }
    >
      <form id={formId} onSubmit={submit}>
        <Input
          aria-label={m("code")}
          prefix="tallyo.link/"
          value={value}
          onChange={(event) => setDraft(event.target.value.toLowerCase())}
          disabled={!editable || list.data === undefined}
          maxLength={32}
          className="w-[300px] max-w-full font-mono"
        />
      </form>
    </SettingsCard>
  );
}
