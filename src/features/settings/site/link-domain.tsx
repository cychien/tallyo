import { ArrowRight02Icon, CheckIcon, Copy01Icon } from "@hugeicons/core-free-icons";
import { useActionMutation, useActionQuery } from "@parlor/client/react";
import { type FormEvent, useId, useState } from "react";

import type { LinkDomainState } from "../../../../actions/link-domains.js";
import type { SiteDetail } from "../../../../actions/sites.js";
import type { LinkDomainView } from "../../../../links/index.js";
import { Badge, type BadgeTone } from "../../../components/ui/badge.js";
import { Button, ButtonLink } from "../../../components/ui/button.js";
import { FooterEnd, SettingsCard } from "../../../components/ui/card.js";
import { ConfirmDialog } from "../../../components/ui/confirm-dialog.js";
import { Notice, Skeleton, useCopy } from "../../../components/ui/feedback.js";
import { Input } from "../../../components/ui/field.js";
import { messages } from "../../../i18n/index.js";
import { SaveStatus } from "../save-status.js";

const m = messages({
  "zh-TW": {
    title: "自訂短網址網域",
    description: "用自己的網域分享短連結，例如 go.example.com/短碼。tallyo.link 的網址會繼續有效。",
    domain: "網域",
    placeholder: "go.example.com",
    set: "設定網域",
    setHint: "可以用子網域 (go.example.com) 或根網域 (example.com)。",
    adminsOnly: "只有管理員和擁有者可以修改網站設定",
    planTitle: "{plan} 方案不包含自訂網域",
    planBody: "Growth 以上的方案可以讓每個網站用自己的網域分享短連結。",
    plans: "查看方案",
    status: "狀態",
    pending: "等待 DNS",
    active: "使用中",
    moved: "DNS 已移走",
    failed: "無法啟用",
    records: "DNS 記錄",
    recordsHint: "到網域的 DNS 服務商新增下面的記錄。",
    apexHint: "根網域不能設 CNAME，請用 ALIAS、ANAME 或 CNAME flattening (Cloudflare DNS 會自動處理)。DNS 服務商都不支援的話，請改用子網域。",
    name: "名稱",
    value: "值",
    copyLabel: "複製{what}",
    copied: "已複製",
    pendingHint: "記錄生效後，通常幾分鐘內會自動啟用。",
    activeHint: "新的短連結會使用 {hostname}。",
    movedHint: "網域的 DNS 不再指向 Tallyo，用這個網域分享的短連結目前打不開。請把記錄改回來。",
    failedHint: "請確認記錄正確，或移除後重新設定。",
    cloudflare: "Cloudflare 回報：{problem}",
    check: "重新檢查",
    remove: "移除網域",
    confirmTitle: "移除 {hostname}？",
    confirmBody: "用 {hostname} 分享的短連結會失效，同一條連結在 tallyo.link 上的網址依然有效。之後可以重新設定。",
  },
  en: {
    title: "Custom short-link domain",
    description: "Share short links on your own domain, such as go.example.com/code. tallyo.link URLs keep working.",
    domain: "Domain",
    placeholder: "go.example.com",
    set: "Set domain",
    setHint: "Use a subdomain (go.example.com) or an apex domain (example.com).",
    adminsOnly: "Only admins and owners can change site settings",
    planTitle: "The {plan} plan has no custom domains",
    planBody: "On Growth and larger plans, each site can share its short links on its own domain.",
    plans: "See plans",
    status: "Status",
    pending: "Waiting for DNS",
    active: "Active",
    moved: "DNS moved away",
    failed: "Couldn't activate",
    records: "DNS records",
    recordsHint: "Add these records at the domain's DNS provider.",
    apexHint: "An apex domain can't have a CNAME: use an ALIAS, ANAME or CNAME flattening (Cloudflare DNS does this by itself). If your DNS provider supports none of these, use a subdomain.",
    name: "Name",
    value: "Value",
    copyLabel: "Copy {what}",
    copied: "Copied",
    pendingHint: "Once the records are live, it usually turns active within minutes.",
    activeHint: "New short links use {hostname}.",
    movedHint: "The domain's DNS no longer points at Tallyo, so short links shared on it don't open. Point the records back.",
    failedHint: "Check the records, or remove the domain and set it again.",
    cloudflare: "Cloudflare says: {problem}",
    check: "Check again",
    remove: "Remove domain",
    confirmTitle: "Remove {hostname}?",
    confirmBody: "Short links shared on {hostname} stop working; the same links' tallyo.link URLs keep working. You can set it again later.",
  },
});

const TONES: Readonly<Record<LinkDomainView["status"], BadgeTone>> = { pending: "amber", active: "green", moved: "red", failed: "red" };

const ROW = "grid items-start gap-x-3.5 gap-y-1.5 border-t border-line-2 py-3 text-13 first:border-t-0 first:pt-0 last:pb-0 @2xl/main:grid-cols-[120px_minmax(0,1fr)]";

/** 自訂短網址網域: the site's own domain for its short links, the DNS records it needs, and where it stands. */
export function LinkDomainSection({ site, editable }: { readonly site: SiteDetail; readonly editable: boolean }) {
  const state = useActionQuery("getLinkDomain", { siteId: site.id });
  const set = useActionMutation("setLinkDomain");
  const [draft, setDraft] = useState("");
  const data = state.data;
  const form = { draft, setDraft, set };
  return (
    <SettingsCard id="link-domain" title={m("title")} description={m("description")} footer={data && (data.domain || data.available) ? <Footer site={site} state={data} editable={editable} form={form} /> : undefined}>
      {!data ? <Skeleton className="h-10" /> : data.domain ? <DomainDetails domain={data.domain} /> : data.available ? <DomainForm site={site} editable={editable} form={form} /> : <PlanNotice plan={data.planLabel} />}
    </SettingsCard>
  );
}

interface DomainDraft {
  readonly draft: string;
  readonly setDraft: (value: string) => void;
  readonly set: ReturnType<typeof useActionMutation<"setLinkDomain">>;
}

function PlanNotice({ plan }: { readonly plan: string }) {
  return (
    <Notice
      title={m("planTitle", { plan })}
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

function formIdFor(siteId: string): string {
  return `link-domain-${siteId}`;
}

function DomainForm({ site, editable, form }: { readonly site: SiteDetail; readonly editable: boolean; readonly form: DomainDraft }) {
  const { draft, setDraft, set } = form;
  const inputId = useId();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (draft.trim() === "") return;
    void set.mutateAsync({ siteId: site.id, hostname: draft }).then(() => setDraft(""), () => {});
  };
  return (
    <form id={formIdFor(site.id)} onSubmit={submit}>
      <label htmlFor={inputId} className="sr-only">
        {m("domain")}
      </label>
      <Input
        id={inputId}
        placeholder={m("placeholder")}
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
          set.reset();
        }}
        disabled={!editable || set.isPending}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        maxLength={253}
        aria-invalid={set.error ? true : undefined}
        className="w-[340px] max-w-full font-mono"
      />
    </form>
  );
}

function DomainDetails({ domain }: { readonly domain: LinkDomainView }) {
  const hint = domain.status === "active" ? m("activeHint", { hostname: domain.hostname }) : m(`${domain.status}Hint`);
  return (
    <dl>
      <div className={ROW}>
        <dt className="text-mute-2">{m("domain")}</dt>
        <dd className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="min-w-0 truncate font-mono text-12.5 text-ink">{domain.hostname}</span>
          <Badge tone={TONES[domain.status]} dot>
            {m(domain.status)}
          </Badge>
        </dd>
      </div>
      <div className={ROW}>
        <dt className="text-mute-2">{m("status")}</dt>
        <dd className="grid gap-1 text-ink-2">
          <span>{hint}</span>
          {domain.problem && domain.status !== "active" ? <span className="text-12.5 break-words text-mute">{m("cloudflare", { problem: domain.problem })}</span> : null}
        </dd>
      </div>
      <div className={ROW}>
        <dt className="text-mute-2">{m("records")}</dt>
        <dd className="grid min-w-0 gap-2.5">
          {domain.status === "active" ? null : <span className="text-ink-2">{m("recordsHint")}</span>}
          <DnsRecords domain={domain} />
          {domain.apex && domain.status !== "active" ? <span className="text-12.5 leading-relaxed text-mute">{m("apexHint")}</span> : null}
        </dd>
      </div>
    </dl>
  );
}

function DnsRecords({ domain }: { readonly domain: LinkDomainView }) {
  return (
    <div className="overflow-hidden rounded-lg shadow-[inset_0_0_0_1px_var(--color-line)]">
      {domain.records.map((record) => (
        <div key={`${record.type}-${record.name}`} className="grid grid-cols-[56px_minmax(0,1fr)] gap-x-3 border-t border-line-2 px-3 py-2 text-12.5 first:border-t-0">
          <span className="font-medium leading-7 text-ink">{record.type}</span>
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

function Footer({ site, state, editable, form }: { readonly site: SiteDetail; readonly state: LinkDomainState; readonly editable: boolean; readonly form: DomainDraft }) {
  const { set } = form;
  const check = useActionMutation("checkLinkDomain");
  const remove = useActionMutation("removeLinkDomain");
  const [confirming, setConfirming] = useState(false);
  const domain = state.domain;
  if (!domain) {
    return (
      <>
        <SaveStatus error={set.error} hint={editable ? m("setHint") : m("adminsOnly")} />
        {editable ? (
          <FooterEnd>
            <Button type="submit" form={formIdFor(site.id)} variant="primary" disabled={form.draft.trim() === ""} loading={set.isPending}>
              {m("set")}
            </Button>
          </FooterEnd>
        ) : null}
      </>
    );
  }
  return (
    <>
      <SaveStatus error={check.error} hint={editable ? undefined : m("adminsOnly")} />
      {editable ? (
        <FooterEnd>
          <Button variant="ghost" onClick={() => setConfirming(true)}>
            {m("remove")}
          </Button>
          {domain.status === "active" ? null : (
            <Button variant="secondary" loading={check.isPending} onClick={() => void check.mutateAsync({ siteId: site.id }).catch(() => {})}>
              {m("check")}
            </Button>
          )}
        </FooterEnd>
      ) : null}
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
        confirmLabel={m("remove")}
        busy={remove.isPending}
        error={remove.error}
        onConfirm={() => void remove.mutateAsync({ siteId: site.id }).then(() => setConfirming(false), () => {})}
      />
    </>
  );
}
