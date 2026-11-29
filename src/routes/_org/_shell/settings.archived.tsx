import { ensureActionQueryData } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";

import { SettingsPaneHeader } from "../../../components/ui/settings-layout.js";
import { ArchivedSitesCard } from "../../../features/settings/archived-sites.js";
import { messages } from "../../../i18n/index.js";
import { useCurrentOrg } from "../../../lib/active-org.js";

const m = messages({
  "zh-TW": { title: "已封存的網站", description: "{org}封存的網站。期限內的數據資料仍會保留。" },
  "zh-CN": { title: "已归档的网站", description: "{org}归档的网站。数据在保留期内不会删除。" },
  en: { title: "Archived sites", description: "Sites {org} archived. Their data is kept for the retention period." },
});

export const Route = createFileRoute("/_org/_shell/settings/archived")({
  staticData: {
    description:
      "Sites archived when the organization moved to a smaller plan: they collect nothing, take no seat and their reports are hidden, their data kept. " +
      "Admins restore one by hand when the plan has room; owners can delete one.",
  },
  loader: ({ context }) => Promise.all([ensureActionQueryData(context, "listArchivedSites", {}), ensureActionQueryData(context, "getBilling", {})]),
  component: Archived,
});

function Archived() {
  const org = useCurrentOrg();
  return (
    <>
      <SettingsPaneHeader title={m("title")} description={m("description", { org: org.name })} />
      <ArchivedSitesCard />
    </>
  );
}
