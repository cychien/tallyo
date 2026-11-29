import { ensureActionQueryData, useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute, Outlet } from "@tanstack/react-router";

import { Avatar } from "../../../components/ui/avatar.js";
import { SettingsNav, SettingsNavGroup, SettingsNavLink, SettingsSplit } from "../../../components/ui/settings-layout.js";
import { messages } from "../../../i18n/index.js";
import { useCurrentOrg } from "../../../lib/active-org.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({
  "zh-TW": { settings: "設定", account: "你的帳號", profile: "個人資料", notifications: "通知", org: "組織設定", members: "成員", billing: "方案與帳單", archived: "已封存的網站" },
  "zh-CN": { settings: "设置", account: "你的账号", profile: "个人资料", notifications: "通知", org: "组织设置", members: "成员", billing: "方案与账单", archived: "已归档的网站" },
  en: { settings: "Settings", account: "Your account", profile: "Profile", notifications: "Notifications", org: "Organization settings", members: "Members", billing: "Plan & billing", archived: "Archived sites" },
});

export const Route = createFileRoute("/_org/_shell/settings")({
  staticData: {
    description:
      "Settings, with a section nav: your account (profile, notifications) and the current organization (organization settings, members, plan and billing, archived sites).",
  },
  loader: ({ context }) => ensureActionQueryData(context, "getProfile", {}),
  component: Settings,
});

function Settings() {
  const { data: profile } = useActionSuspenseQuery("getProfile", {});
  const org = useCurrentOrg();
  return (
    <Page>
      <PageHeader title={m("settings")} />
      <SettingsSplit
        nav={
          <SettingsNav label={m("settings")}>
            <SettingsNavGroup leading={<Avatar kind="person" name={profile.name} image={profile.image} size={18} className="!text-10" />} label={m("account")}>
              <SettingsNavLink to="/settings/profile">{m("profile")}</SettingsNavLink>
              <SettingsNavLink to="/settings/notifications">{m("notifications")}</SettingsNavLink>
            </SettingsNavGroup>
            <SettingsNavGroup leading={<Avatar kind="org" name={org.name} image={org.avatar} size={18} className="!rounded-[5px] !text-10" />} label={org.name}>
              <SettingsNavLink to="/settings/org">{m("org")}</SettingsNavLink>
              <SettingsNavLink to="/settings/members">{m("members")}</SettingsNavLink>
              <SettingsNavLink to="/settings/billing">{m("billing")}</SettingsNavLink>
              <SettingsNavLink to="/settings/archived">{m("archived")}</SettingsNavLink>
            </SettingsNavGroup>
          </SettingsNav>
        }
      >
        <Outlet />
      </SettingsSplit>
    </Page>
  );
}
