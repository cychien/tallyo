import { ensureActionQueryData } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";

import { SettingsPaneHeader } from "../../../components/ui/settings-layout.js";
import { BasicsCard, EmailCard, LanguageCard, MyOrgsCard, PasswordCard } from "../../../features/settings/profile.js";
import { messages } from "../../../i18n/index.js";

const m = messages({ "zh-TW": { title: "個人資料" }, "zh-CN": { title: "个人资料" }, en: { title: "Profile" } });

export const Route = createFileRoute("/_org/_shell/settings/profile")({
  staticData: {
    description:
      "Your profile, the same in every organization: avatar and name, your email (read-only), the language (zh-TW, zh-CN or en) of the app, emails and push notifications, changing your password (optionally signing out other devices), " +
      "and the organizations you belong to with your role in each, where you can leave one (the last owner cannot).",
  },
  loader: ({ context }) => Promise.all([ensureActionQueryData(context, "listMembers", {}), ensureActionQueryData(context, "listSites", {})]),
  component: Profile,
});

function Profile() {
  return (
    <>
      <SettingsPaneHeader title={m("title")} />
      <BasicsCard />
      <EmailCard />
      <LanguageCard />
      <PasswordCard />
      <MyOrgsCard />
    </>
  );
}
