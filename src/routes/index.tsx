import { defineAgentView } from "@parlor/client";
import { ensureActionQueryData, useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute, Link } from "@tanstack/react-router";
import * as z from "zod/mini";

import { t } from "../i18n/index.js";

const siteView = defineAgentView({
  name: "site",
  description: "A site in the list. The key is the site id that every site tool takes.",
  keyed: true,
  schema: z.object({ name: z.string(), domain: z.string() }),
});

export const Route = createFileRoute("/")({
  staticData: {
    description: "The current organization's sites; open one for its overview.",
    views: [siteView],
  },
  loader: ({ context }) => ensureActionQueryData(context, "listSites", {}),
  component: Sites,
});

function Sites() {
  const { data: sites } = useActionSuspenseQuery("listSites", {});
  // TODO: org picker (listMyOrgs + setActiveOrg), create-org form when the user has none,
  // add-site form (createSite), each row registered with useAgentView(siteView).
  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{t("sites.title")}</h1>
      {sites.length === 0 ? <p className="text-sm text-zinc-500">{t("sites.empty")}</p> : null}
      <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white empty:hidden">
        {sites.map((site) => (
          <li key={site.id} className="flex items-center justify-between px-4 py-3">
            <Link to="/sites/$siteId" params={{ siteId: site.id }} className="font-medium">
              {site.name}
            </Link>
            <span className="text-sm text-zinc-500">{site.domain}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
