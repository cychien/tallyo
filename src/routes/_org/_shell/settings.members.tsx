import { ensureActionQueryData } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";

import { SettingsPaneHeader } from "../../../components/ui/settings-layout.js";
import { messages } from "../../../i18n/index.js";
import { canAdmin, useCurrentOrg } from "../../../lib/active-org.js";
import { InviteCard, MembersCard, PendingInvitationsCard } from "../../../features/settings/members.js";

const m = messages({
  "zh-TW": { title: "成員", description: "{org}的每一位成員都能看到組織裡所有網站的報表。" },
  "zh-CN": { title: "成员", description: "{org}的每一位成员都能看到组织里所有网站的报表。" },
  en: { title: "Members", description: "Every member of {org} can see the reports of every site in the organization." },
});

export const Route = createFileRoute("/_org/_shell/settings/members")({
  staticData: {
    description:
      "The current organization's members and roles. Admins and owners invite by email with a role, change roles and remove members " +
      "from a row's menu, and revoke pending invitations; only owners grant, change or remove the owner role, and the last owner stays. Viewers see the list only.",
  },
  loader: ({ context }) => Promise.all([ensureActionQueryData(context, "listMembers", {}), ensureActionQueryData(context, "getProfile", {})]),
  component: Members,
});

function Members() {
  const org = useCurrentOrg();
  const admin = canAdmin(org.role);
  return (
    <>
      <SettingsPaneHeader title={m("title")} description={m("description", { org: org.name })} />
      {admin ? <InviteCard /> : null}
      <MembersCard />
      {admin ? <PendingInvitationsCard /> : null}
    </>
  );
}
