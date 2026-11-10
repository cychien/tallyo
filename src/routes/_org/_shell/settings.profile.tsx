import { ensureActionQueryData } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";

import { SettingsPaneHeader } from "../../../components/ui/settings-layout.js";
import { BasicsCard, EmailCard, MyOrgsCard, PasswordCard } from "../../../features/settings/profile.js";

export const Route = createFileRoute("/_org/_shell/settings/profile")({
  staticData: {
    description:
      "Your profile, the same in every organization: avatar and name, your email (read-only), changing your password (optionally signing out other devices), " +
      "and the organizations you belong to with your role in each, where you can leave one (the last owner cannot).",
  },
  loader: ({ context }) => Promise.all([ensureActionQueryData(context, "listMembers", {}), ensureActionQueryData(context, "listSites", {})]),
  component: Profile,
});

function Profile() {
  return (
    <>
      <SettingsPaneHeader title="個人資料" />
      <BasicsCard />
      <EmailCard />
      <PasswordCard />
      <MyOrgsCard />
    </>
  );
}
