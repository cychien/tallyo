import { defineAgentView } from "@parlor/client";
import { useActionMutation, useActionSuspenseQuery, useAgentView } from "@parlor/client/react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import * as z from "zod/mini";

import { t } from "../i18n/index.js";
import { Badge, Button, Card, ErrorText, Field, Input, PageTitle } from "../ui.js";

const siteView = defineAgentView({
  name: "site",
  description: "A site in the list. The key is the site id that every site tool takes.",
  keyed: true,
  schema: z.object({ name: z.string(), domain: z.string() }),
});

export const Route = createFileRoute("/")({
  staticData: {
    description: "The current organization's sites; open one for its overview, or add a site.",
    views: [siteView],
  },
  component: Sites,
});

function Sites() {
  const { data: sites } = useActionSuspenseQuery("listSites", {});
  const [adding, setAdding] = useState(sites.length === 0);
  return (
    <div className="space-y-6">
      <PageTitle actions={!adding ? <Button tone="primary" onClick={() => setAdding(true)}>{t("sites.add")}</Button> : null}>{t("sites.title")}</PageTitle>
      {adding ? <AddSite onCancel={sites.length > 0 ? () => setAdding(false) : undefined} /> : null}
      {sites.length === 0 && !adding ? <p className="text-sm text-zinc-500">{t("sites.empty")}</p> : null}
      {sites.length > 0 ? (
        <ul className="divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 bg-white">
          {sites.map((site) => (
            <SiteRow key={site.id} site={site} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function SiteRow({ site }: { readonly site: { readonly id: string; readonly name: string; readonly domain: string; readonly collecting: boolean } }) {
  const { ref } = useAgentView(siteView, { key: site.id, get: () => ({ name: site.name, domain: site.domain }) });
  return (
    <li ref={ref}>
      <Link to="/sites/$siteId" params={{ siteId: site.id }} search={{}} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-zinc-50">
        <span className="font-medium text-zinc-900">{site.name}</span>
        <span className="flex items-center gap-3 text-sm text-zinc-500">
          {!site.collecting ? <Badge tone="amber">{t("sites.stopped")}</Badge> : null}
          {site.domain}
        </span>
      </Link>
    </li>
  );
}

function AddSite({ onCancel }: { readonly onCancel?: (() => void) | undefined }) {
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const create = useActionMutation("createSite");
  const navigate = useNavigate();
  return (
    <Card title={t("sites.add")}>
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          create.mutate(
            { name, domain: domain.replace(/^https?:\/\//, "").replace(/\/.*$/, "") },
            { onSuccess: (site) => void navigate({ to: "/sites/$siteId/settings", params: { siteId: site.id } }) },
          );
        }}
      >
        <Field label="網站名稱">
          <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="好物商店" required maxLength={80} autoFocus />
        </Field>
        <Field label="網域" hint="例如 shop.example.com，不含 https://">
          <Input value={domain} onChange={(event) => setDomain(event.target.value)} placeholder="shop.example.com" required />
        </Field>
        <p className="text-xs leading-relaxed text-zinc-500 sm:col-span-2">時區預設 Asia/Taipei、報表幣別預設新台幣，之後都可以在設定裡改。</p>
        <div className="flex items-center gap-2 sm:col-span-2">
          <Button tone="primary" type="submit" disabled={create.isPending}>
            建立網站
          </Button>
          {onCancel ? (
            <Button tone="ghost" onClick={onCancel}>
              取消
            </Button>
          ) : null}
          <ErrorText error={create.error} />
        </div>
      </form>
    </Card>
  );
}
