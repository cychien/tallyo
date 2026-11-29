import { useActionMutation } from "@parlor/client/react";
import type { FormEvent } from "react";

import type { SiteDetail } from "../../../../actions/sites.js";
import { AvatarUploader } from "../../../components/ui/avatar.js";
import { Button } from "../../../components/ui/button.js";
import { FooterEnd, SettingsCard } from "../../../components/ui/card.js";
import { Field, Input } from "../../../components/ui/field.js";
import { Select } from "../../../components/ui/select.js";
import type { Currency } from "../../../../ingest/vocabulary.js";
import { messages } from "../../../i18n/index.js";
import { useDraft } from "../draft.js";
import { fieldHasIssue } from "../issues.js";
import { SaveStatus } from "../save-status.js";
import { CURRENCIES, CURRENCY_NAMES, timezoneOptions } from "../../../lib/site-options.js";

const m = messages({
  "zh-TW": {
    title: "網站資料",
    description: "網站的頭像、名稱、網域，以及報表的時區與幣別。",
    adminsOnly: "只有管理員和擁有者可以修改網站設定",
    save: "儲存",
    avatarHint: "PNG、JPG 或 SVG，建議 256 × 256 以上。",
    name: "網站名稱",
    nameInvalid: "名稱需要 1 到 80 個字",
    domain: "網域",
    domainInvalid: "網域只能有英文字母、數字、點和連字號，例如 shop.example.com",
    timezone: "時區",
    currency: "報表幣別",
    currencyHint: "其他幣別的營收依當天匯率換算成這個幣別。",
  },
  "zh-CN": {
    title: "网站信息",
    description: "网站的头像、名称、域名，以及报表的时区与币种。",
    adminsOnly: "只有管理员和所有者可以修改网站设置",
    save: "保存",
    avatarHint: "PNG、JPG 或 SVG，建议 256 × 256 以上。",
    name: "网站名称",
    nameInvalid: "名称需为 1 到 80 个字符",
    domain: "域名",
    domainInvalid: "域名只能包含英文字母、数字、点和连字符，例如 shop.example.com",
    timezone: "时区",
    currency: "报表币种",
    currencyHint: "其他币种的收入会按当天汇率换算为该币种。",
  },
  en: {
    title: "Site details",
    description: "The site's avatar, name and domain, and the timezone and currency for reports.",
    adminsOnly: "Only admins and owners can change site settings",
    save: "Save",
    avatarHint: "PNG, JPG or SVG, at least 256 × 256 recommended.",
    name: "Site name",
    nameInvalid: "The name needs 1 to 80 characters",
    domain: "Domain",
    domainInvalid: "Domains use only letters, numbers, dots and hyphens, e.g. shop.example.com",
    timezone: "Timezone",
    currency: "Reporting currency",
    currencyHint: "Revenue in other currencies is converted at that day's rate.",
  },
});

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
      title={m("title")}
      description={m("description")}
      footer={
        <>
          <SaveStatus
            error={update.error ?? avatar.error}
            saved={update.isSuccess && !dirty}
            hint={editable ? undefined : m("adminsOnly")}
          />
          {editable ? (
            <FooterEnd>
              <Button type="submit" form={formId} variant="primary" disabled={!dirty} loading={update.isPending}>
                {m("save")}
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
        hint={m("avatarHint")}
        disabled={!editable}
        onChange={(image) => avatar.mutateAsync({ siteId: site.id, avatar: image })}
      />
      <form id={formId} onSubmit={save} className="grid gap-[18px]">
        <div className="grid gap-4 @2xl/main:grid-cols-2">
          <Field label={m("name")} error={fieldHasIssue(update.error, "name") ? m("nameInvalid") : undefined} htmlFor={`${formId}-name`}>
            <Input id={`${formId}-name`} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} required maxLength={80} disabled={!editable} />
          </Field>
          <Field label={m("domain")} error={fieldHasIssue(update.error, "domain") ? m("domainInvalid") : undefined} htmlFor={`${formId}-domain`}>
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
          <Field label={m("timezone")}>
            <Select label={m("timezone")} value={draft.timezone} options={timezoneOptions(site.timezone).map((zone) => ({ value: zone.value, label: zone.city, hint: `${zone.offset} · ${zone.value}` }))} onChange={(timezone) => setDraft({ ...draft, timezone })} disabled={!editable} />
          </Field>
          <Field label={m("currency")} hint={m("currencyHint")}>
            <Select<Currency> label={m("currency")} value={draft.currency} options={CURRENCIES.map((code) => ({ value: code, label: code, hint: CURRENCY_NAMES[code] }))} onChange={(currency) => setDraft({ ...draft, currency })} disabled={!editable} />
          </Field>
        </div>
      </form>
    </SettingsCard>
  );
}
