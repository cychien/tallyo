import { useActionMutation } from "@parlor/client/react";
import type { FormEvent } from "react";

import type { SiteDetail } from "../../../../actions/sites.js";
import { Button } from "../../../components/ui/button.js";
import { FooterEnd, SettingsCard } from "../../../components/ui/card.js";
import { Field, Textarea } from "../../../components/ui/field.js";
import { Tooltip } from "../../../components/ui/overlay.js";
import { useDraft } from "../draft.js";
import { listFieldError } from "../issues.js";
import { SaveStatus } from "../save-status.js";
import { referrerServices } from "./referrer-services.js";

const lines = (text: string) =>
  text
    .split(/[\n,]/)
    .map((line) => line.trim())
    .filter(Boolean);

export function TrafficSection({ site, editable }: { readonly site: SiteDetail; readonly editable: boolean }) {
  const [draft, setDraft, dirty] = useDraft({
    ips: site.excludedIps.join("\n"),
    hosts: site.excludedHostnames.join("\n"),
    referrers: site.unwantedReferrers.added.join("\n"),
  });
  const update = useActionMutation("updateSite");
  const formId = `site-traffic-${site.id}`;
  const save = (event: FormEvent) => {
    event.preventDefault();
    update.mutate({ siteId: site.id, excludedIps: lines(draft.ips), excludedHostnames: lines(draft.hosts), unwantedReferrers: lines(draft.referrers) });
  };
  const sent = update.variables;
  const ipError = listFieldError(update.error, "excludedIps", sent?.excludedIps ?? [], " IP 或 CIDR");
  const hostError = listFieldError(update.error, "excludedHostnames", sent?.excludedHostnames ?? [], "主機名稱");
  const referrerError = listFieldError(update.error, "unwantedReferrers", sent?.unwantedReferrers ?? [], "網域");
  const rows = (text: string, min: number) => Math.max(min, text.split("\n").length);
  return (
    <SettingsCard
      id="traffic"
      title="排除的流量"
      description="這些造訪不會算進報表。機器人與資料中心的流量已經自動排除。"
      footer={
        <>
          <SaveStatus
            error={update.error}
            saved={update.isSuccess && !dirty}
            hint={editable ? "儲存後一分鐘內生效" : "只有管理員和擁有者可以修改網站設定"}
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
      <form id={formId} onSubmit={save} className="grid gap-[18px]">
        <Field label="排除的 IP" optional="一行一個 IP 或 CIDR" hint="例如公司網路，讓同事自己逛網站不會算成訪客。" error={ipError} htmlFor={`${formId}-ips`}>
          <Textarea id={`${formId}-ips`} rows={rows(draft.ips, 2)} value={draft.ips} onChange={(event) => setDraft({ ...draft, ips: event.target.value })} placeholder="例如 203.0.113.0/24" aria-invalid={ipError !== undefined} disabled={!editable} spellCheck={false} className="disabled:bg-sunk disabled:text-mute" />
        </Field>
        <Field label="排除的主機名稱" hint="例如測試站。" error={hostError} htmlFor={`${formId}-hosts`}>
          <Textarea id={`${formId}-hosts`} rows={rows(draft.hosts, 1)} value={draft.hosts} onChange={(event) => setDraft({ ...draft, hosts: event.target.value })} placeholder="例如 staging.example.com" aria-invalid={hostError !== undefined} disabled={!editable} spellCheck={false} className="disabled:bg-sunk disabled:text-mute" />
        </Field>
        <div className="grid gap-[7px]">
          <Field label="不算來源的網域" error={referrerError} htmlFor={`${formId}-referrers`}>
            <Textarea id={`${formId}-referrers`} rows={rows(draft.referrers, 1)} value={draft.referrers} onChange={(event) => setDraft({ ...draft, referrers: event.target.value })} placeholder="例如 sso.example.com" aria-invalid={referrerError !== undefined} disabled={!editable} spellCheck={false} className="disabled:bg-sunk disabled:text-mute" />
          </Field>
          <p className="text-11.5 leading-[18px] text-mute-2">
            訪客付款或登入時，會先跳到金流或登入頁再回到網站。如果把這些網域算成來源，訂單就會記在綠界、LINE Pay 名下，而不是真正帶來訪客的 IG、Google 等渠道。下面這些常見服務已經預先排除，你只要加上自己用到、但不在清單裡的服務：
          </p>
          <ul aria-label="已預先排除的服務" className="flex flex-wrap gap-1.5">
            {referrerServices(site.unwantedReferrers.builtIn).map((service) => (
              <li key={service.label}>
                <Tooltip content={service.hosts.join("、")}>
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
