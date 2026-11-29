import { useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";

import { SettingsPaneHeader } from "../../../components/ui/settings-layout.js";
import { messages } from "../../../i18n/index.js";
import { canAdmin, useCurrentOrg } from "../../../lib/active-org.js";
import { TrafficSection } from "../../../features/settings/site/traffic.js";

const m = messages({
  "zh-TW": { title: "排除流量", description: "這些造訪不會算進報表。機器人與資料中心的流量已經自動排除。" },
  "zh-CN": { title: "排除流量", description: "这些访问不会计入报表。机器人和数据中心的流量已自动排除。" },
  en: { title: "Excluded traffic", description: "These visits don't count in reports. Bots and data-center traffic are already excluded automatically." },
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/settings/traffic")({
  staticData: {
    description: "Excluded IPs and hostnames, excluded and only-tracked pages, and referrer domains that never count as a source.",
  },
  component: Traffic,
});

function Traffic() {
  const { siteId } = Route.useParams();
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  const { role } = useCurrentOrg();
  return (
    <>
      <SettingsPaneHeader title={m("title")} description={m("description")} />
      <TrafficSection key={`traffic-${site.id}`} site={site} editable={canAdmin(role)} />
    </>
  );
}
