import { useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute, Navigate, Outlet } from "@tanstack/react-router";

import { Avatar } from "../../../components/ui/avatar.js";
import { SettingsNav, SettingsNavGroup, SettingsNavLink, SettingsSplit } from "../../../components/ui/settings-layout.js";
import { messages } from "../../../i18n/index.js";
import { canAdmin, useCurrentOrg } from "../../../lib/active-org.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({
  "zh-TW": { title: "網站設定", sections: "網站設定的分頁", general: "一般", install: "安裝", traffic: "排除流量", visitors: "排除訪客", payments: "購買追蹤", integrations: "串接" },
  "zh-CN": { title: "网站设置", sections: "网站设置分页", general: "通用", install: "安装", traffic: "排除流量", visitors: "排除访客", payments: "购买跟踪", integrations: "集成" },
  en: { title: "Site settings", sections: "Site settings pages", general: "General", install: "Install", traffic: "Excluded traffic", visitors: "Excluded visitors", payments: "Purchase tracking", integrations: "Integrations" },
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/settings")({
  staticData: {
    description:
      "A site's settings, with a nav of six pages: general (details, short-link code and custom domain, deleting the site), install (the tracking snippet and the server API), " +
      "excluded traffic, excluded visitors (restoring them), payments (Polar, Teachable, instructions for one's own AI), and integrations (Google Search Console). Only admins and owners see it.",
  },
  component: SiteSettings,
});

function SiteSettings() {
  const { siteId } = Route.useParams();
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  const { role } = useCurrentOrg();
  if (!canAdmin(role)) return <Navigate to="/sites/$siteId" params={{ siteId }} replace />;
  return (
    <Page>
      <PageHeader title={m("title")} />
      <SettingsSplit
        nav={
          <SettingsNav label={m("sections")}>
            <SettingsNavGroup leading={<Avatar kind="site" name={site.name} seed={site.id} image={site.avatar} size={20} className="!rounded-[5px] !text-10" />} label={site.name} sub={site.domain}>
              <SettingsNavLink to="/sites/$siteId/settings/general" params={{ siteId }}>
                {m("general")}
              </SettingsNavLink>
              <SettingsNavLink to="/sites/$siteId/settings/install" params={{ siteId }}>
                {m("install")}
              </SettingsNavLink>
              <SettingsNavLink to="/sites/$siteId/settings/traffic" params={{ siteId }}>
                {m("traffic")}
              </SettingsNavLink>
              <SettingsNavLink to="/sites/$siteId/settings/visitors" params={{ siteId }}>
                {m("visitors")}
              </SettingsNavLink>
              <SettingsNavLink to="/sites/$siteId/settings/payments" params={{ siteId }}>
                {m("payments")}
              </SettingsNavLink>
              <SettingsNavLink to="/sites/$siteId/settings/integrations" params={{ siteId }}>
                {m("integrations")}
              </SettingsNavLink>
            </SettingsNavGroup>
          </SettingsNav>
        }
      >
        <Outlet />
      </SettingsSplit>
    </Page>
  );
}
