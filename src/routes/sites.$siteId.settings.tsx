import { useActionMutation, useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { CURRENCIES } from "../../ingest/index.js";
import { t } from "../i18n/index.js";
import { Button, Card, CopyBlock, ErrorText, Field, Input, Notice, Select, Textarea } from "../ui.js";

export const Route = createFileRoute("/sites/$siteId/settings")({
  staticData: {
    description:
      "A site's install snippet, server API key, and settings: name, domain, timezone, reporting currency, excluded IPs and hostnames, referrers that never count as a source; and deleting the site.",
  },
  component: Settings,
});

const COMMON_TIMEZONES = ["Asia/Taipei", "Asia/Tokyo", "Asia/Hong_Kong", "Asia/Shanghai", "Asia/Singapore", "Asia/Seoul", "Asia/Bangkok", "Asia/Kuala_Lumpur", "Europe/London", "America/New_York", "America/Los_Angeles", "UTC"];

const lines = (text: string) =>
  text
    .split(/[\n,]/)
    .map((line) => line.trim())
    .filter(Boolean);

function Settings() {
  const { siteId } = Route.useParams();
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <div className="space-y-6">
        <Install site={site} />
        <ServerKey siteId={siteId} endpoint={site.serverApi.endpoint} hasKey={site.serverApi.hasKey} />
      </div>
      <div className="space-y-6">
        <General site={site} />
        <Traffic site={site} />
        <DangerZone siteId={siteId} name={site.name} />
      </div>
    </div>
  );
}

type Site = ReturnType<typeof useActionSuspenseQuery<"getSite">>["data"];

function Install({ site }: { readonly site: Site }) {
  return (
    <Card title="安裝">
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-zinc-600">把這行貼到網站每一頁的 &lt;head&gt; 裡。頁面瀏覽與單頁應用的換頁會自動記錄。</p>
        <CopyBlock label="安裝碼" value={site.install.snippet} />
        <details className="text-sm">
          <summary className="cursor-pointer select-none font-medium text-zinc-700">用自己網域轉送（避開廣告阻擋、Safari 長期辨識）</summary>
          <div className="mt-3 space-y-3">
            <p className="leading-relaxed text-zinc-600">
              在你的伺服器把 /tallyo/* 轉送到 Tallyo 收集端，再改用這行。Safari 會清掉網頁程式寫的資料，經由自己網域設定的 cookie 才能讓回訪的訪客超過 7 天仍被認得。
            </p>
            <CopyBlock label="轉送版安裝碼" value={site.install.proxySnippet} />
          </div>
        </details>
        <CopyBlock
          label="送出事件與營收"
          value={`tallyo.track("signup", { plan: "pro" });\ntallyo.revenue({ orderId: "A-1001", amount: 1990, currency: "TWD" });\ntallyo.identify("user_42"); // 登入後`}
        />
      </div>
    </Card>
  );
}

function ServerKey({ siteId, endpoint, hasKey }: { readonly siteId: string; readonly endpoint: string; readonly hasKey: boolean }) {
  const rotate = useActionMutation("rotateIngestKey");
  return (
    <Card title="伺服器 API">
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-zinc-600">
          從後端送出付款等事件：POST <code className="rounded bg-zinc-100 px-1 font-mono text-xs">{endpoint}</code>，帶上 Authorization: Bearer 金鑰。
        </p>
        {rotate.data ? (
          <>
            <Notice tone="warning">這把金鑰只會顯示這一次，請現在存到伺服器的環境變數。前一把金鑰在下次輪替前仍然有效。</Notice>
            <CopyBlock label="伺服器金鑰" value={rotate.data.key} />
          </>
        ) : null}
        <ErrorText error={rotate.error} />
        <Button disabled={rotate.isPending} onClick={() => rotate.mutate({ siteId })}>
          {hasKey ? "產生新金鑰" : "產生金鑰"}
        </Button>
      </div>
    </Card>
  );
}

function General({ site }: { readonly site: Site }) {
  const [name, setName] = useState(site.name);
  const [domain, setDomain] = useState(site.domain);
  const [timezone, setTimezone] = useState(site.timezone);
  const [currency, setCurrency] = useState<string>(site.currency);
  const update = useActionMutation("updateSite");
  const zones = COMMON_TIMEZONES.includes(site.timezone) ? COMMON_TIMEZONES : [site.timezone, ...COMMON_TIMEZONES];
  return (
    <Card title="一般">
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          update.mutate({ siteId: site.id, name, domain, timezone, currency: currency as (typeof CURRENCIES)[number] });
        }}
      >
        <Field label="網站名稱">
          <Input value={name} onChange={(event) => setName(event.target.value)} required maxLength={80} />
        </Field>
        <Field label="網域">
          <Input value={domain} onChange={(event) => setDomain(event.target.value)} required />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="時區" hint="每日報表依這個時區切日。">
            <Select value={timezone} onChange={(event) => setTimezone(event.target.value)}>
              {zones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="報表幣別" hint="改了之後，過去的營收會依每筆事件當天的匯率重新換算。">
            <Select value={currency} onChange={(event) => setCurrency(event.target.value)}>
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <ErrorText error={update.error} />
        <div className="flex items-center gap-3">
          <Button tone="primary" type="submit" disabled={update.isPending}>
            儲存
          </Button>
          {update.isSuccess ? <span className="text-xs text-emerald-700">已儲存</span> : null}
        </div>
      </form>
    </Card>
  );
}

function Traffic({ site }: { readonly site: Site }) {
  const [ips, setIps] = useState(site.excludedIps.join("\n"));
  const [hosts, setHosts] = useState(site.excludedHostnames.join("\n"));
  const [referrers, setReferrers] = useState(site.unwantedReferrers.added.join("\n"));
  const update = useActionMutation("updateSite");
  return (
    <Card title="排除的流量">
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          update.mutate({ siteId: site.id, excludedIps: lines(ips), excludedHostnames: lines(hosts), unwantedReferrers: lines(referrers) });
        }}
      >
        <Field label="排除的 IP" hint="一行一個 IP 或 CIDR，例如公司網路 203.0.113.0/24。機器人與資料中心流量已自動排除。">
          <Textarea rows={3} value={ips} onChange={(event) => setIps(event.target.value)} placeholder="203.0.113.0/24" />
        </Field>
        <Field label="排除的主機名稱" hint="例如測試站 staging.example.com。">
          <Textarea rows={2} value={hosts} onChange={(event) => setHosts(event.target.value)} placeholder="staging.example.com" />
        </Field>
        <Field label={t("settings.unwanted_referrers")} hint={t("settings.unwanted_referrers.help")}>
          <Textarea rows={2} value={referrers} onChange={(event) => setReferrers(event.target.value)} placeholder="sso.example.com" />
        </Field>
        <ErrorText error={update.error} />
        <div className="flex items-center gap-3">
          <Button tone="primary" type="submit" disabled={update.isPending}>
            儲存
          </Button>
          {update.isSuccess ? <span className="text-xs text-emerald-700">已儲存，一分鐘內生效</span> : null}
        </div>
      </form>
    </Card>
  );
}

function DangerZone({ siteId, name }: { readonly siteId: string; readonly name: string }) {
  const remove = useActionMutation("deleteSite");
  const navigate = useNavigate();
  return (
    <Card title="刪除網站">
      <div className="space-y-3">
        <p className="text-sm leading-relaxed text-zinc-600">一分鐘內停止收集，目標、已存報表與資料一併刪除。只有擁有者可以刪除。</p>
        <ErrorText error={remove.error} />
        <Button
          tone="danger"
          disabled={remove.isPending}
          onClick={() => {
            if (window.prompt(`輸入網站名稱「${name}」確認刪除`) === name) {
              remove.mutate({ siteId }, { onSuccess: () => void navigate({ to: "/" }) });
            }
          }}
        >
          刪除網站
        </Button>
      </div>
    </Card>
  );
}
