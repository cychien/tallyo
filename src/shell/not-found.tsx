import { Globe02Icon } from "@hugeicons/core-free-icons";

import { ButtonLink } from "../components/ui/button.js";
import { Card } from "../components/ui/card.js";
import { EmptyState } from "../components/ui/feedback.js";
import { Page, PageHeader } from "./app-shell.js";

/** A site link that leads nowhere for this account: the site was deleted, or it is in an organization they are not in. */
export function SiteNotFound() {
  return (
    <Page>
      <PageHeader title="找不到這個網站" />
      <Card>
        <EmptyState
          icon={Globe02Icon}
          title="這個網站已刪除，或不在你所屬的組織裡"
          action={
            <ButtonLink to="/" variant="secondary">
              回到我的網站
            </ButtonLink>
          }
          className="py-16"
        />
      </Card>
    </Page>
  );
}
