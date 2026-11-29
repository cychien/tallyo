import { ensureActionQueryData } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";

import { SettingsPaneHeader } from "../../../components/ui/settings-layout.js";
import { messages } from "../../../i18n/index.js";
import { useCurrentOrg } from "../../../lib/active-org.js";
import { DeleteOrgCard, OrgProfileCard } from "../../../features/settings/org.js";

const m = messages({
  "zh-TW": { title: "組織設定", description: "{org}的頭像、名稱，以及刪除組織。" },
  "zh-CN": { title: "组织设置", description: "{org}的头像、名称，以及删除组织。" },
  en: { title: "Organization settings", description: "{org}'s avatar and name, and deleting the organization." },
});

export const Route = createFileRoute("/_org/_shell/settings/org")({
  staticData: {
    description:
      "The current organization's avatar and name (admins and owners edit), and deleting the organization (owners only, typing its name again; cancel the subscription first).",
  },
  loader: ({ context }) => ensureActionQueryData(context, "listSites", {}),
  component: OrgSettings,
});

function OrgSettings() {
  const org = useCurrentOrg();
  return (
    <>
      <SettingsPaneHeader title={m("title")} description={m("description", { org: org.name })} />
      <OrgProfileCard key={org.id} />
      <DeleteOrgCard />
    </>
  );
}
