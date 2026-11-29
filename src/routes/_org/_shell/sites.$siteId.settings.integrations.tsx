import { useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";

import { SettingsPaneHeader } from "../../../components/ui/settings-layout.js";
import { messages } from "../../../i18n/index.js";
import { SearchConsoleSection } from "../../../features/settings/site/search-console.js";

const m = messages({
  "zh-TW": { title: "串接", description: "把其他服務的資料接進 Tallyo。" },
  "zh-CN": { title: "集成", description: "把其他服务的数据接入 Tallyo。" },
  en: { title: "Integrations", description: "Bring data from other services into Tallyo." },
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/settings/integrations")({
  staticData: {
    description: "The Google Search Console link (connect, the account and property read, switch, disconnect).",
  },
  component: Integrations,
});

function Integrations() {
  const { siteId } = Route.useParams();
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  return (
    <>
      <SettingsPaneHeader title={m("title")} description={m("description")} />
      <SearchConsoleSection key={`search-console-${site.id}`} site={site} />
    </>
  );
}
