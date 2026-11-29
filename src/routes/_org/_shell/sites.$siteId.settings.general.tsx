import { useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";

import { SettingsPaneHeader } from "../../../components/ui/settings-layout.js";
import { messages } from "../../../i18n/index.js";
import { canAdmin, useCurrentOrg } from "../../../lib/active-org.js";
import { DeleteSiteSection } from "../../../features/settings/site/delete-site.js";
import { GeneralSection } from "../../../features/settings/site/general.js";
import { LinkCodeSection } from "../../../features/settings/site/link-code.js";
import { LinkDomainSection } from "../../../features/settings/site/link-domain.js";

const m = messages({
  "zh-TW": { title: "一般", description: "{site}的資料、短連結代碼與自訂網域，以及刪除網站。" },
  en: { title: "General", description: "{site}'s details, its short-link code and custom domain, and deleting the site." },
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/settings/general")({
  staticData: {
    description:
      "A site's details (avatar, name, domain, timezone, reporting currency), its code on the short links' domain (earlier codes keep working), " +
      "its own short-link domain (Growth and larger: the DNS records to add, its status, checking and removing it), " +
      "and deleting the site (owners only).",
  },
  component: General,
});

function General() {
  const { siteId } = Route.useParams();
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  const { role } = useCurrentOrg();
  const editable = canAdmin(role);
  return (
    <>
      <SettingsPaneHeader title={m("title")} description={m("description", { site: site.name })} />
      <GeneralSection key={site.id} site={site} editable={editable} />
      <LinkCodeSection key={`links-${site.id}`} site={site} editable={editable} />
      <LinkDomainSection key={`link-domain-${site.id}`} site={site} editable={editable} />
      <DeleteSiteSection site={site} isOwner={role === "owner"} />
    </>
  );
}
