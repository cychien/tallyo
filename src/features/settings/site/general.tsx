import { useActionMutation } from "@parlor/client/react";
import type { FormEvent } from "react";

import type { SiteDetail } from "../../../../actions/sites.js";
import { AvatarUploader } from "../../../components/ui/avatar.js";
import { Button } from "../../../components/ui/button.js";
import { FooterEnd, SettingsCard } from "../../../components/ui/card.js";
import { Field, Input } from "../../../components/ui/field.js";
import { Select } from "../../../components/ui/select.js";
import type { Currency } from "../../../../ingest/vocabulary.js";
import { useDraft } from "../draft.js";
import { fieldHasIssue } from "../issues.js";
import { SaveStatus } from "../save-status.js";
import { CURRENCIES, CURRENCY_NAMES, timezoneOptions } from "../../../lib/site-options.js";

const bareHost = (value: string) => value.trim().replace(/^[a-z]+:\/\//i, "").replace(/\/.*$/, "").toLowerCase();

export function GeneralSection({ site, editable }: { readonly site: SiteDetail; readonly editable: boolean }) {
  const [draft, setDraft, dirty] = useDraft({ name: site.name, domain: site.domain, timezone: site.timezone, currency: site.currency });
  const update = useActionMutation("updateSite");
  const avatar = useActionMutation("updateSite");
  const save = (event: FormEvent) => {
    event.preventDefault();
    update.mutate({ siteId: site.id, name: draft.name.trim(), domain: bareHost(draft.domain), timezone: draft.timezone, currency: draft.currency });
  };
  const formId = `site-general-${site.id}`;
  return (
    <SettingsCard
      id="general"
      title="一般"
      description="網站的頭像、名稱、網域，以及報表的時區與幣別。"
      footer={
        <>
          <SaveStatus
            error={update.error ?? avatar.error}
            saved={update.isSuccess && !dirty}
            hint={editable ? undefined : "只有管理員和擁有者可以修改網站設定"}
          />
          {editable ? (
            <FooterEnd>
              <Button type="submit" form={formId} variant="primary" disabled={!dirty} loading={update.isPending}>
                儲存
              </Button>
            </FooterEnd>
          ) : null}
        </>
      }
    >
      <AvatarUploader
        kind="site"
        name={site.name}
        seed={site.id}
        image={site.avatar}
        hint="PNG、JPG 或 SVG，建議 256 × 256 以上。"
        disabled={!editable}
        busy={avatar.isPending}
        onChange={(image) => avatar.mutate({ siteId: site.id, avatar: image })}
      />
      <form id={formId} onSubmit={save} className="grid gap-[18px]">
        <div className="grid gap-4 @2xl/main:grid-cols-2">
          <Field label="網站名稱" error={fieldHasIssue(update.error, "name") ? "名稱需要 1 到 80 個字" : undefined} htmlFor={`${formId}-name`}>
            <Input id={`${formId}-name`} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} required maxLength={80} disabled={!editable} />
          </Field>
          <Field label="網域" error={fieldHasIssue(update.error, "domain") ? "網域只能有英文字母、數字、點和連字號，例如 shop.example.com" : undefined} htmlFor={`${formId}-domain`}>
            <Input
              id={`${formId}-domain`}
              prefix="https://"
              value={draft.domain}
              onChange={(event) => setDraft({ ...draft, domain: event.target.value })}
              onBlur={() => setDraft({ ...draft, domain: bareHost(draft.domain) })}
              required
              inputMode="url"
              autoComplete="off"
              disabled={!editable}
            />
          </Field>
        </div>
        <div className="grid gap-4 @2xl/main:grid-cols-2">
          <Field label="時區">
            <Select label="時區" value={draft.timezone} options={timezoneOptions(site.timezone).map((zone) => ({ value: zone.value, label: zone.city, hint: `${zone.offset} · ${zone.value}` }))} onChange={(timezone) => setDraft({ ...draft, timezone })} disabled={!editable} />
          </Field>
          <Field label="報表幣別" hint="其他幣別的營收依當天匯率換算成這個幣別。">
            <Select<Currency> label="報表幣別" value={draft.currency} options={CURRENCIES.map((code) => ({ value: code, label: code, hint: CURRENCY_NAMES[code] }))} onChange={(currency) => setDraft({ ...draft, currency })} disabled={!editable} />
          </Field>
        </div>
      </form>
    </SettingsCard>
  );
}
