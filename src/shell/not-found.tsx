import { Globe02Icon } from "@hugeicons/core-free-icons";

import { ButtonLink } from "../components/ui/button.js";
import { Card } from "../components/ui/card.js";
import { EmptyState } from "../components/ui/feedback.js";
import { messages } from "../i18n/index.js";
import { Page, PageHeader } from "./app-shell.js";

const m = messages({
  "zh-TW": { title: "找不到這個網站", body: "這個網站已刪除，或不在你所屬的組織裡", back: "回到我的網站" },
  "zh-CN": { title: "找不到这个网站", body: "这个网站已被删除，或不在你所属的组织中", back: "返回我的网站" },
  en: { title: "Site not found", body: "This site was deleted, or it isn't in an organization you belong to", back: "Back to my sites" },
});

/** A site link that leads nowhere for this account: the site was deleted, or it is in an organization they are not in. */
export function SiteNotFound() {
  return (
    <Page>
      <PageHeader title={m("title")} />
      <Card>
        <EmptyState
          icon={Globe02Icon}
          title={m("body")}
          action={
            <ButtonLink to="/" variant="secondary">
              {m("back")}
            </ButtonLink>
          }
          className="py-16"
        />
      </Card>
    </Page>
  );
}
