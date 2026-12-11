import { ArrowRight02Icon, CheckIcon, Copy01Icon } from "@hugeicons/core-free-icons";
import { useActionMutation, useActionQuery } from "@parlor/client/react";
import { type FormEvent, useState } from "react";

import type { LinkDomainState } from "../../../../actions/link-domains.js";
import type { SiteDetail } from "../../../../actions/sites.js";
import type { LinkDomainView } from "../../../../links/index.js";
import { Badge, type BadgeTone } from "../../../components/ui/badge.js";
import { Button, ButtonLink } from "../../../components/ui/button.js";
import { FooterEnd, SettingsCard } from "../../../components/ui/card.js";
import { ConfirmDialog } from "../../../components/ui/confirm-dialog.js";
import { Notice, useCopy } from "../../../components/ui/feedback.js";
import { Field, Input } from "../../../components/ui/field.js";
import { messages } from "../../../i18n/index.js";
import { formatDate } from "../../../lib/format.js";
import { PREVIEW, previewOff } from "../../../lib/preview.js";
import { SaveStatus } from "../save-status.js";

const m = messages({
  "zh-TW": {
    title: "短連結",
    description: "每條短連結都是 tallyo.link/代碼/短碼。改用自己的網域後，tallyo.link 的網址依舊有效。",
    adminsOnly: "只有管理員和擁有者可以修改網站設定",
    save: "儲存",
    code: "短網址代碼",
    codeHint: "換代碼後，舊的代碼依舊有效。",
    domain: "自訂網域",
    domainHint: "子網域 (go.example.com) 或根網域 (example.com)。",
    placeholder: "go.example.com",
    planTitle: "{plan} 方案不包含自訂網域",
    planBody: "Growth 以上的方案可以讓每個網站用自己的網域分享短連結。",
    plans: "查看方案",
    pending: "等待 DNS",
    active: "使用中",
    moved: "DNS 已移走",
    failed: "無法啟用",
    recordsHint: "到 DNS 服務商新增下面兩筆記錄：第一筆讓短連結指向 Tallyo，TXT 證明網域是你的。通常幾分鐘內會自動啟用。",
    verifiedHint: "已確認網域是你的，等第一筆記錄生效、憑證簽發後就會自動啟用，通常只要幾分鐘。",
    expires: "{date} 前沒有啟用的話，這個網域會自動移除。",
    apexHint: "根網域不能設 CNAME，請用 ALIAS、ANAME 或 CNAME flattening (Cloudflare DNS 會自動處理)。DNS 服務商都不支援的話，請改用子網域。",
    name: "名稱",
    value: "值",
    copyLabel: "複製{what}",
    copied: "已複製",
    activeHint: "短連結會使用 {hostname}。",
    movedHint: "網域的 DNS 不再指向 Tallyo，用這個網域分享的短連結目前打不開。請把下面的記錄改回來。",
    failedHint: "請確認下面的記錄正確，或移除後重新設定。",
    cloudflare: "Cloudflare 回報：{problem}",
    check: "重新檢查",
    remove: "移除",
    removeDomain: "移除網域",
    confirmTitle: "移除 {hostname}？",
    confirmBody: "用 {hostname} 分享的短連結會失效，同一條連結在 tallyo.link 上的網址依然有效。之後可以重新設定。",
  },
  "zh-CN": {
    title: "短链接",
    description: "每条短链接的格式都是 tallyo.link/代码/短码。改用自己的域名后，tallyo.link 的链接依然有效。",
    adminsOnly: "只有管理员和所有者可以修改网站设置",
    save: "保存",
    code: "短链接代码",
    codeHint: "更换代码后，旧代码依然有效。",
    domain: "自定义域名",
    domainHint: "子域名（go.example.com）或根域名（example.com）。",
    placeholder: "go.example.com",
    planTitle: "{plan} 方案不包含自定义域名",
    planBody: "Growth 及以上方案支持每个网站用自己的域名分享短链接。",
    plans: "查看方案",
    pending: "等待 DNS",
    active: "使用中",
    moved: "DNS 已失效",
    failed: "无法激活",
    recordsHint: "到 DNS 服务商处添加下面两条记录：第一条让短链接指向 Tallyo，TXT 记录用于证明域名归你所有。通常几分钟内会自动激活。",
    verifiedHint: "已确认域名归你所有。待第一条记录生效、证书签发后就会自动激活，通常只需几分钟。",
    expires: "如果 {date} 前仍未激活，该域名将被自动移除。",
    apexHint: "根域名不能设置 CNAME，请使用 ALIAS、ANAME 或 CNAME flattening（Cloudflare DNS 会自动处理）。如果你的 DNS 服务商都不支持，请改用子域名。",
    name: "名称",
    value: "值",
    copyLabel: "复制{what}",
    copied: "已复制",
    activeHint: "短链接会使用 {hostname}。",
    movedHint: "该域名的 DNS 已不再指向 Tallyo，用它分享的短链接目前无法打开。请将下面的记录改回来。",
    failedHint: "请确认下面的记录无误，或移除后重新设置。",
    cloudflare: "Cloudflare 返回：{problem}",
    check: "重新检查",
    remove: "移除",
    removeDomain: "移除域名",
    confirmTitle: "移除 {hostname}？",
    confirmBody: "用 {hostname} 分享的短链接将失效，同一条链接在 tallyo.link 上的地址依然有效。之后可以重新设置。",
  },
  en: {
    title: "Short links",
    description: "Every short link is tallyo.link/code/short-code. On your own domain, the tallyo.link URLs keep working.",
    adminsOnly: "Only admins and owners can change site settings",
    save: "Save",
    code: "Short link code",
    codeHint: "After changing the code, the old one keeps working.",
    domain: "Custom domain",
    domainHint: "A subdomain (go.example.com) or an apex domain (example.com).",
    placeholder: "go.example.com",
    planTitle: "The {plan} plan has no custom domains",
    planBody: "On Growth and larger plans, each site can share its short links on its own domain.",
    plans: "See plans",
    pending: "Waiting for DNS",
    active: "Active",
    moved: "DNS moved away",
    failed: "Couldn't activate",
    recordsHint: "Add both records at your DNS provider: the first points short links at Tallyo, the TXT record proves the domain is yours. It usually turns active within minutes.",
    verifiedHint: "The domain is confirmed as yours. It turns active once the first record is live and the certificate is issued, usually within minutes.",
    expires: "If it isn't active by {date}, the domain is removed.",
    apexHint: "An apex domain can't have a CNAME: use an ALIAS, ANAME or CNAME flattening (Cloudflare DNS does this by itself). If your DNS provider supports none of these, use a subdomain.",
    name: "Name",
    value: "Value",
    copyLabel: "Copy {what}",
    copied: "Copied",
    activeHint: "Short links use {hostname}.",
    movedHint: "The domain's DNS no longer points at Tallyo, so short links shared on it don't open. Point the records below back.",
    failedHint: "Check the records below, or remove the domain and set it again.",
    cloudflare: "Cloudflare says: {problem}",
    check: "Check again",
    remove: "Remove",
    removeDomain: "Remove domain",
    confirmTitle: "Remove {hostname}?",
    confirmBody: "Short links shared on {hostname} stop working; the same links' tallyo.link URLs keep working. You can set it again later.",
  },
});

const TONES: Readonly<Record<LinkDomainView["status"], BadgeTone>> = { pending: "amber", active: "green", moved: "red", failed: "red" };

/** 短連結: the site's code on tallyo.link and, on Growth and larger, its own domain, saved together. */
export function ShortLinksSection({ site, editable }: { readonly site: SiteDetail; readonly editable: boolean }) {
  const formId = `short-links-${site.id}`;
  const list = useActionQuery("listLinks", { siteId: site.id });
  const domainState = useActionQuery("getLinkDomain", { siteId: site.id });
  const saveCode = useActionMutation("updateSiteLinkCode");
  const setDomain = useActionMutation("setLinkDomain");
  const check = useActionMutation("checkLinkDomain");
  const current = list.data?.siteCode ?? null;
  const [codeDraft, setCodeDraft] = useState<string | null>(null);
  const [domainDraft, setDomainDraft] = useState("");
  const code = codeDraft ?? current ?? list.data?.suggestedSiteCode ?? "";
  const codeDirty = codeDraft !== null && codeDraft !== current;
  const domainDirty = domainDraft.trim() !== "";
  const pending = saveCode.isPending || setDomain.isPending;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    try {
      if (codeDirty) {
        await saveCode.mutateAsync({ siteId: site.id, code });
        setCodeDraft(null);
      }
      if (domainDirty) {
        await setDomain.mutateAsync({ siteId: site.id, hostname: domainDraft });
        setDomainDraft("");
      }
    } catch {
      return;
    }
  };

  const data = domainState.data;
  return (
    <SettingsCard
      id="links"
      title={m("title")}
      description={m("description")}
      footer={
        <>
          <SaveStatus error={saveCode.error ?? setDomain.error ?? check.error} saved={saveCode.isSuccess && !codeDirty && !domainDirty} hint={editable ? undefined : m("adminsOnly")} />
          {editable ? (
            <FooterEnd>
              <Button type="submit" form={formId} variant="primary" disabled={!codeDirty && !domainDirty} loading={pending}>
                {m("save")}
              </Button>
            </FooterEnd>
          ) : null}
        </>
      }
    >
      <form id={formId} onSubmit={(event) => void submit(event)} className="grid gap-4 @2xl/main:grid-cols-2">
        <Field label={m("code")} hint={m("codeHint")} htmlFor={`${formId}-code`}>
          <Input
            id={`${formId}-code`}
            prefix="tallyo.link/"
            value={code}
            onChange={(event) => {
              setCodeDraft(event.target.value.toLowerCase());
              saveCode.reset();
            }}
            disabled={!editable || list.data === undefined}
            maxLength={32}
            className="font-mono"
          />
        </Field>
        {data && !data.domain && data.available ? (
          <Field label={m("domain")} hint={PREVIEW ? previewOff("linkDomain") : m("domainHint")} htmlFor={`${formId}-domain`}>
            <Input
              id={`${formId}-domain`}
              placeholder={m("placeholder")}
              value={domainDraft}
              onChange={(event) => {
                setDomainDraft(event.target.value);
                setDomain.reset();
              }}
              disabled={!editable || PREVIEW}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={253}
              aria-invalid={setDomain.error ? true : undefined}
              className="font-mono"
            />
          </Field>
        ) : null}
      </form>
      {data?.domain ? <DomainPanel site={site} domain={data.domain} editable={editable} check={check} /> : null}
      {data && !data.domain && !data.available ? <PlanNotice state={data} /> : null}
    </SettingsCard>
  );
}

function PlanNotice({ state }: { readonly state: LinkDomainState }) {
  return (
    <Notice
      title={m("planTitle", { plan: state.planLabel })}
      action={
        <ButtonLink to="/settings/billing" hash="plans" variant="secondary" size="sm" iconEnd={ArrowRight02Icon}>
          {m("plans")}
        </ButtonLink>
      }
    >
      {m("planBody")}
    </Notice>
  );
}

function DomainPanel({
  site,
  domain,
  editable,
  check,
}: {
  readonly site: SiteDetail;
  readonly domain: LinkDomainView;
  readonly editable: boolean;
  readonly check: ReturnType<typeof useActionMutation<"checkLinkDomain">>;
}) {
  const remove = useActionMutation("removeLinkDomain");
  const [confirming, setConfirming] = useState(false);
  const active = domain.status === "active";
  const hint = active
    ? m("activeHint", { hostname: domain.hostname })
    : domain.status !== "pending"
      ? m(`${domain.status}Hint`)
      : domain.verified
        ? m("verifiedHint")
        : m("recordsHint");
  return (
    <div className="grid gap-1.5">
      <span className="text-13 font-medium text-ink-2">{m("domain")}</span>
      <div className="grid gap-3 rounded-lg p-3.5 shadow-[inset_0_0_0_1px_var(--color-line)]">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-2">
          <span className="min-w-0 truncate font-mono text-13 text-ink">{domain.hostname}</span>
          <Badge tone={TONES[domain.status]} dot>
            {m(domain.status)}
          </Badge>
          {editable ? (
            <span className="ml-auto flex items-center gap-1.5">
              {active ? null : (
                <Button size="sm" variant="secondary" loading={check.isPending} onClick={() => void check.mutateAsync({ siteId: site.id }).catch(() => {})}>
                  {m("check")}
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>
                {m("remove")}
              </Button>
            </span>
          ) : null}
        </div>
        <div className="grid gap-1 text-13 leading-relaxed">
          <span className="text-ink-2">{hint}</span>
          {domain.problem && !active ? <span className="text-12.5 break-words text-mute">{m("cloudflare", { problem: domain.problem })}</span> : null}
          {domain.expiresAt ? <span className="text-12.5 text-mute">{m("expires", { date: formatDate(domain.expiresAt) })}</span> : null}
        </div>
        {active ? null : <DnsRecords domain={domain} />}
        {domain.apex && !active ? <span className="text-12.5 leading-relaxed text-mute">{m("apexHint")}</span> : null}
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={(open) => {
          if (!open) {
            setConfirming(false);
            remove.reset();
          }
        }}
        title={m("confirmTitle", { hostname: domain.hostname })}
        description={m("confirmBody", { hostname: domain.hostname })}
        confirmLabel={m("removeDomain")}
        busy={remove.isPending}
        error={remove.error}
        onConfirm={() => void remove.mutateAsync({ siteId: site.id }).then(() => setConfirming(false), () => {})}
      />
    </div>
  );
}

function DnsRecords({ domain }: { readonly domain: LinkDomainView }) {
  return (
    <div className="overflow-hidden rounded-md bg-well/60 shadow-[inset_0_0_0_1px_var(--color-line-2)]">
      {domain.records.map((record) => (
        <div key={`${record.type}-${record.name}`} className="grid grid-cols-[56px_minmax(0,1fr)] gap-x-3 border-t border-line-2 px-3 py-2 text-12.5 first:border-t-0">
          <span className="leading-7 font-medium text-ink">{record.type}</span>
          <div className="grid min-w-0">
            <RecordValue label={m("name")} value={record.host} />
            <RecordValue label={m("value")} value={record.value} />
          </div>
        </div>
      ))}
    </div>
  );
}

function RecordValue({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <span className="flex min-w-0 items-start gap-2">
      <span className="w-8 shrink-0 leading-7 text-mute-2">{label}</span>
      <code className="min-w-0 flex-1 py-1 font-mono text-12 leading-5 break-all text-ink-2">{value}</code>
      <CopyValue value={value} label={m("copyLabel", { what: label.toLowerCase() })} />
    </span>
  );
}

function CopyValue({ value, label }: { readonly value: string; readonly label: string }) {
  const { copied, copy } = useCopy();
  return <Button size="xs" variant="ghost" icon={copied ? CheckIcon : Copy01Icon} aria-label={copied ? m("copied") : label} title={label} onClick={() => copy(value)} className="w-[26px] px-0" />;
}
