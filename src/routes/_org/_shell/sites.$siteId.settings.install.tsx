import { useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";

import { SettingsPaneHeader } from "../../../components/ui/settings-layout.js";
import { messages } from "../../../i18n/index.js";
import { canAdmin, useCurrentOrg } from "../../../lib/active-org.js";
import { InstallSection } from "../../../features/settings/site/install.js";
import { ServerApiSection } from "../../../features/settings/site/server-api.js";

const m = messages({
  "zh-TW": { title: "安裝", description: "在網頁裝上追蹤碼收集造訪，或從你的伺服器回報付款、訂單等事件。" },
  "zh-CN": { title: "安装", description: "在网页中添加跟踪代码来采集访问，或从你的服务器上报付款、订单等事件。" },
  en: { title: "Install", description: "Add the snippet to your pages to collect visits, or report payments, orders and other events from your server." },
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/settings/install")({
  staticData: {
    description:
      "The tracking snippet with when the site last received an event and the same-origin proxy variant, and the server API endpoint " +
      "with key rotation (the new key is shown once).",
  },
  component: Install,
});

function Install() {
  const { siteId } = Route.useParams();
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  const { role } = useCurrentOrg();
  return (
    <>
      <SettingsPaneHeader title={m("title")} description={m("description")} />
      <InstallSection site={site} />
      <ServerApiSection key={`server-${site.id}`} site={site} editable={canAdmin(role)} />
    </>
  );
}
