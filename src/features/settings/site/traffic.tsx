import { useActionMutation } from "@parlor/client/react";
import type { FormEvent } from "react";

import type { SiteDetail } from "../../../../actions/sites.js";
import { Button } from "../../../components/ui/button.js";
import { FooterEnd, SettingsCard } from "../../../components/ui/card.js";
import { Field, Textarea } from "../../../components/ui/field.js";
import { Tooltip } from "../../../components/ui/overlay.js";
import { messages } from "../../../i18n/index.js";
import { useDraft } from "../draft.js";
import { listFieldError } from "../issues.js";
import { SaveStatus } from "../save-status.js";
import { referrerServices } from "./referrer-services.js";
import { joinList } from "../../../lib/format.js";

const m = messages({
  "zh-TW": {
    ipWhat: " IP 或 CIDR",
    hostWhat: "主機名稱",
    pathWhat: "以 / 開頭的路徑",
    domainWhat: "網域",
    title: "排除的流量",
    description: "這些造訪不會算進報表。機器人與資料中心的流量已經自動排除。",
    appliesSoon: "儲存後一分鐘內生效",
    adminsOnly: "只有管理員和擁有者可以修改網站設定",
    save: "儲存",
    ips: "排除的 IP",
    ipsOptional: "一行一個 IP 或 CIDR",
    ipsHint: "例如公司網路，讓同事自己逛網站不會算成訪客。",
    ipsPlaceholder: "例如 203.0.113.0/24",
    hosts: "排除的主機名稱",
    hostsHint: "例如測試站。",
    hostsPlaceholder: "例如 staging.example.com",
    excludedPaths: "排除的頁面",
    excludedPathsHint: "這些頁面的瀏覽不算進報表，例如會員中心或後台。可以用「*」代表任何字元，事件和營收照常記錄。",
    excludedPathsPlaceholder: "例如 /account/*",
    trackedPaths: "只追蹤這些頁面",
    trackedPathsOptional: "留空就是全部頁面",
    trackedPathsHint: "填了以後，只有這些頁面的瀏覽會算進報表。排除的頁面優先。",
    trackedPathsPlaceholder: "例如 /blog/*",
    referrers: "不算來源的網域",
    referrersPlaceholder: "例如 sso.example.com",
    referrersBody: "訪客付款或登入時，會先跳到金流或登入頁再回到網站。如果把這些網域算成來源，訂單就會記在綠界、LINE Pay 名下，而不是真正帶來訪客的 IG、Google 等渠道。下面這些常見服務已經預先排除，你只要加上自己用到、但不在清單裡的服務：",
    builtIn: "已預先排除的服務",
  },
  en: {
    ipWhat: "an IP or CIDR",
    hostWhat: "a hostname",
    pathWhat: "a path starting with /",
    domainWhat: "a domain",
    title: "Excluded traffic",
    description: "These visits don't count in reports. Bots and data-center traffic are already excluded automatically.",
    appliesSoon: "Takes effect within a minute of saving",
    adminsOnly: "Only admins and owners can change site settings",
    save: "Save",
    ips: "Excluded IPs",
    ipsOptional: "One IP or CIDR per line",
    ipsHint: "E.g. your office network, so coworkers browsing the site don't count as visitors.",
    ipsPlaceholder: "e.g. 203.0.113.0/24",
    hosts: "Excluded hostnames",
    hostsHint: "E.g. a staging site.",
    hostsPlaceholder: "e.g. staging.example.com",
    excludedPaths: "Excluded pages",
    excludedPathsHint: "Views of these pages don't count in reports, e.g. an account area or admin pages. Use * to match anything; events and revenue are still recorded.",
    excludedPathsPlaceholder: "e.g. /account/*",
    trackedPaths: "Only track these pages",
    trackedPathsOptional: "Leave empty for every page",
    trackedPathsHint: "Once filled in, only views of these pages count in reports. Excluded pages win.",
    trackedPathsPlaceholder: "e.g. /blog/*",
    referrers: "Domains that don't count as sources",
    referrersPlaceholder: "e.g. sso.example.com",
    referrersBody: "When visitors pay or sign in, they hop to a payment or sign-in page and back. If those domains counted as sources, orders would be credited to ECPay or LINE Pay instead of the channel that actually brought the visitor, like IG or Google. These common services are already excluded; just add any you use that aren't listed:",
    builtIn: "Services already excluded",
  },
});

const lines = (text: string) =>
  text
    .split(/[\n,]/)
    .map((line) => line.trim())
    .filter(Boolean);

export function TrafficSection({ site, editable }: { readonly site: SiteDetail; readonly editable: boolean }) {
  const [draft, setDraft, dirty] = useDraft({
    ips: site.excludedIps.join("\n"),
    hosts: site.excludedHostnames.join("\n"),
    excludedPaths: site.excludedPaths.join("\n"),
    trackedPaths: site.trackedPaths.join("\n"),
    referrers: site.unwantedReferrers.added.join("\n"),
  });
  const update = useActionMutation("updateSite");
  const formId = `site-traffic-${site.id}`;
  const save = (event: FormEvent) => {
    event.preventDefault();
    update.mutate({
      siteId: site.id,
      excludedIps: lines(draft.ips),
      excludedHostnames: lines(draft.hosts),
      excludedPaths: lines(draft.excludedPaths),
      trackedPaths: lines(draft.trackedPaths),
      unwantedReferrers: lines(draft.referrers),
    });
  };
  const sent = update.variables;
  const ipError = listFieldError(update.error, "excludedIps", sent?.excludedIps ?? [], m("ipWhat"));
  const hostError = listFieldError(update.error, "excludedHostnames", sent?.excludedHostnames ?? [], m("hostWhat"));
  const excludedPathError = listFieldError(update.error, "excludedPaths", sent?.excludedPaths ?? [], m("pathWhat"));
  const trackedPathError = listFieldError(update.error, "trackedPaths", sent?.trackedPaths ?? [], m("pathWhat"));
  const referrerError = listFieldError(update.error, "unwantedReferrers", sent?.unwantedReferrers ?? [], m("domainWhat"));
  const rows = (text: string, min: number) => Math.max(min, text.split("\n").length);
  return (
    <SettingsCard
      id="traffic"
      title={m("title")}
      description={m("description")}
      footer={
        <>
          <SaveStatus
            error={update.error}
            saved={update.isSuccess && !dirty}
            hint={editable ? m("appliesSoon") : m("adminsOnly")}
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
      <form id={formId} onSubmit={save} className="grid gap-[18px]">
        <Field label={m("ips")} optional={m("ipsOptional")} hint={m("ipsHint")} error={ipError} htmlFor={`${formId}-ips`}>
          <Textarea id={`${formId}-ips`} rows={rows(draft.ips, 2)} value={draft.ips} onChange={(event) => setDraft({ ...draft, ips: event.target.value })} placeholder={m("ipsPlaceholder")} aria-invalid={ipError !== undefined} disabled={!editable} spellCheck={false} className="disabled:bg-sunk disabled:text-mute" />
        </Field>
        <Field label={m("hosts")} hint={m("hostsHint")} error={hostError} htmlFor={`${formId}-hosts`}>
          <Textarea id={`${formId}-hosts`} rows={rows(draft.hosts, 1)} value={draft.hosts} onChange={(event) => setDraft({ ...draft, hosts: event.target.value })} placeholder={m("hostsPlaceholder")} aria-invalid={hostError !== undefined} disabled={!editable} spellCheck={false} className="disabled:bg-sunk disabled:text-mute" />
        </Field>
        <Field label={m("excludedPaths")} hint={m("excludedPathsHint")} error={excludedPathError} htmlFor={`${formId}-excluded-paths`}>
          <Textarea id={`${formId}-excluded-paths`} rows={rows(draft.excludedPaths, 1)} value={draft.excludedPaths} onChange={(event) => setDraft({ ...draft, excludedPaths: event.target.value })} placeholder={m("excludedPathsPlaceholder")} aria-invalid={excludedPathError !== undefined} disabled={!editable} spellCheck={false} className="disabled:bg-sunk disabled:text-mute" />
        </Field>
        <Field label={m("trackedPaths")} optional={m("trackedPathsOptional")} hint={m("trackedPathsHint")} error={trackedPathError} htmlFor={`${formId}-tracked-paths`}>
          <Textarea id={`${formId}-tracked-paths`} rows={rows(draft.trackedPaths, 1)} value={draft.trackedPaths} onChange={(event) => setDraft({ ...draft, trackedPaths: event.target.value })} placeholder={m("trackedPathsPlaceholder")} aria-invalid={trackedPathError !== undefined} disabled={!editable} spellCheck={false} className="disabled:bg-sunk disabled:text-mute" />
        </Field>
        <div className="grid gap-[7px]">
          <Field label={m("referrers")} error={referrerError} htmlFor={`${formId}-referrers`}>
            <Textarea id={`${formId}-referrers`} rows={rows(draft.referrers, 1)} value={draft.referrers} onChange={(event) => setDraft({ ...draft, referrers: event.target.value })} placeholder={m("referrersPlaceholder")} aria-invalid={referrerError !== undefined} disabled={!editable} spellCheck={false} className="disabled:bg-sunk disabled:text-mute" />
          </Field>
          <p className="text-12 leading-[18px] text-mute-2">
            {m("referrersBody")}
          </p>
          <ul aria-label={m("builtIn")} className="flex flex-wrap gap-1.5">
            {referrerServices(site.unwantedReferrers.builtIn).map((service) => (
              <li key={service.label}>
                <Tooltip content={joinList(service.hosts)}>
                  <span tabIndex={0} className="inline-flex h-6 cursor-default items-center rounded-sm bg-well px-2 text-11.5 text-mute outline-none focus-visible:shadow-focus">
                    {service.label}
                  </span>
                </Tooltip>
              </li>
            ))}
          </ul>
        </div>
      </form>
    </SettingsCard>
  );
}
