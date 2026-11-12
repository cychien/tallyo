import { ensureActionQueryData, useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute, Outlet } from "@tanstack/react-router";

import { Avatar } from "../../../components/ui/avatar.js";
import { SettingsNav, SettingsNavGroup, SettingsNavLink, SettingsSplit } from "../../../components/ui/settings-layout.js";
import { useCurrentOrg } from "../../../lib/active-org.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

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
      <PageHeader title="設定" />
      <SettingsSplit
        nav={
          <SettingsNav label="設定">
            <SettingsNavGroup leading={<Avatar kind="person" name={profile.name} image={profile.image} size={18} className="!text-10" />} label="你的帳號">
              <SettingsNavLink to="/settings/profile">個人資料</SettingsNavLink>
              <SettingsNavLink to="/settings/notifications">通知</SettingsNavLink>
            </SettingsNavGroup>
            <SettingsNavGroup leading={<Avatar kind="org" name={org.name} image={org.avatar} size={18} className="!rounded-[5px] !text-10" />} label={org.name}>
              <SettingsNavLink to="/settings/org">組織設定</SettingsNavLink>
              <SettingsNavLink to="/settings/members">成員</SettingsNavLink>
              <SettingsNavLink to="/settings/billing">方案與帳單</SettingsNavLink>
              <SettingsNavLink to="/settings/archived">已封存的網站</SettingsNavLink>
            </SettingsNavGroup>
          </SettingsNav>
        }
      >
        <Outlet />
      </SettingsSplit>
    </Page>
  );
}
