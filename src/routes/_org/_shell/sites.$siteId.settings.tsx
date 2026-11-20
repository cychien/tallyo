import { useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute, Navigate } from "@tanstack/react-router";

import { Avatar } from "../../../components/ui/avatar.js";
import { SettingsNav, SettingsNavAnchor, SettingsNavGroup, SettingsSplit } from "../../../components/ui/settings-layout.js";
import { messages } from "../../../i18n/index.js";
import { canAdmin, useCurrentOrg } from "../../../lib/active-org.js";
import { DeleteSiteSection } from "../../../features/settings/site/delete-site.js";
import { GeneralSection } from "../../../features/settings/site/general.js";
import { InstallSection } from "../../../features/settings/site/install.js";
import { LinkCodeSection } from "../../../features/settings/site/link-code.js";
import { useScrollSpy } from "../../../features/settings/site/scroll-spy.js";
import { SearchConsoleSection } from "../../../features/settings/site/search-console.js";
import { ServerApiSection } from "../../../features/settings/site/server-api.js";
import { TrafficSection } from "../../../features/settings/site/traffic.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({
  "zh-TW": { general: "一般", install: "安裝追蹤碼", server: "伺服器 API", traffic: "排除的流量", links: "追蹤連結", searchConsole: "Search Console", delete: "刪除網站", title: "網站設定", sections: "網站設定的區塊" },
  en: { general: "General", install: "Install the snippet", server: "Server API", traffic: "Excluded traffic", links: "Tracked links", searchConsole: "Search Console", delete: "Delete site", title: "Site settings", sections: "Site settings sections" },
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/settings")({
  staticData: {
    description:
      "A site's settings in one scrolling page with a section nav: general (avatar, name, domain, timezone, reporting currency), " +
      "the tracking snippet with when the site last received an event and the same-origin proxy variant, the server API endpoint " +
      "and key rotation (the new key is shown once), excluded IPs, hostnames and referrers that never count as a source, the site's code on the tracking links' short domain (earlier codes keep working), " +
      "the Google Search Console link (connect, the account and property read, how far the import has come, disconnect), and deleting the site. " +
      "Only admins and owners see it; only owners delete.",
  },
  component: SiteSettings,
});

const SECTIONS = [
  { id: "general", label: m("general") },
  { id: "install", label: m("install") },
  { id: "server", label: m("server") },
  { id: "traffic", label: m("traffic") },
  { id: "links", label: m("links") },
  { id: "search-console", label: m("searchConsole") },
  { id: "delete", label: m("delete") },
] as const;

const SECTION_IDS = SECTIONS.map((section) => section.id);

function SiteSettings() {
  const { siteId } = Route.useParams();
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  const { role } = useCurrentOrg();
  const editable = canAdmin(role);
  const [active, jumpTo] = useScrollSpy(SECTION_IDS);
  if (!editable) return <Navigate to="/sites/$siteId" params={{ siteId }} replace />;
  return (
    <Page>
      <PageHeader title={m("title")} />
      <SettingsSplit
        nav={
          <SettingsNav label={m("sections")}>
            <SettingsNavGroup leading={<Avatar kind="site" name={site.name} seed={site.id} image={site.avatar} size={20} className="!rounded-[5px] !text-10" />} label={site.name} sub={site.domain}>
              {SECTIONS.map((section) => (
                <SettingsNavAnchor key={section.id} target={section.id} active={active === section.id} onJump={jumpTo}>
                  {section.label}
                </SettingsNavAnchor>
              ))}
            </SettingsNavGroup>
          </SettingsNav>
        }
      >
        <GeneralSection key={site.id} site={site} editable={editable} />
        <InstallSection site={site} />
        <ServerApiSection key={`server-${site.id}`} site={site} editable={editable} />
        <TrafficSection key={`traffic-${site.id}`} site={site} editable={editable} />
        <LinkCodeSection key={`links-${site.id}`} site={site} editable={editable} />
        <SearchConsoleSection key={`search-console-${site.id}`} site={site} />
        <DeleteSiteSection site={site} isOwner={role === "owner"} />
      </SettingsSplit>
    </Page>
  );
}
