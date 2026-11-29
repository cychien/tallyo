import { ensureActionQueryData, useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";

import { SettingsGroup, SettingsPaneHeader } from "../../../components/ui/settings-layout.js";
import { messages } from "../../../i18n/index.js";
import { AiPromptSection, PolarSection, TeachableSection } from "../../../features/settings/site/revenue.js";

const m = messages({
  "zh-TW": { title: "購買追蹤", description: "不同平台、金流的購買追蹤方式。", payments: "金流", platforms: "平台", selfBuilt: "自架" },
  "zh-CN": { title: "购买跟踪", description: "不同平台、支付服务的购买跟踪方式。", payments: "支付", platforms: "平台", selfBuilt: "自建" },
  en: { title: "Purchase tracking", description: "How to track purchases on each platform and payment provider.", payments: "Payment providers", platforms: "Platforms", selfBuilt: "Self-built" },
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/settings/payments")({
  staticData: {
    description:
      "Revenue from payment and course platforms: connect Polar (an Organization Access Token) or Teachable (an API key) so every paid " +
      "order becomes the site's revenue, see each link's last order, disconnect; and instructions to copy into one's own AI assistant " +
      "so it adds purchase tracking to a self-built site.",
  },
  loader: ({ context, params }) => ensureActionQueryData(context, "getRevenueConnections", { siteId: params.siteId }),
  component: Payments,
});

function Payments() {
  const { siteId } = Route.useParams();
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  return (
    <>
      <SettingsPaneHeader title={m("title")} description={m("description")} />
      <SettingsGroup label={m("payments")}>
        <PolarSection key={`polar-${site.id}`} site={site} />
      </SettingsGroup>
      <SettingsGroup label={m("platforms")}>
        <TeachableSection key={`teachable-${site.id}`} site={site} />
      </SettingsGroup>
      <SettingsGroup label={m("selfBuilt")}>
        <AiPromptSection site={site} />
      </SettingsGroup>
    </>
  );
}
