import { createFileRoute } from "@tanstack/react-router";

import { SettingsPaneHeader } from "../../../components/ui/settings-layout.js";
import { ExcludedVisitorsCard } from "../../../features/settings/site/excluded-visitors.js";
import { messages } from "../../../i18n/index.js";

const m = messages({
  "zh-TW": { title: "排除訪客", description: "排除的訪客和他們所有的造訪、事件與訂單都不會出現在報表、訪客列表與嵌入小工具。資料沒有刪除，還原後連同排除期間的活動一起回來。" },
  "zh-CN": { title: "排除访客", description: "排除的访客及其所有访问、事件和订单都不会出现在报表、访客列表和嵌入小组件中。数据没有删除，恢复后连同排除期间的活动一起回来。" },
  en: { title: "Excluded visitors", description: "Excluded visitors and all their visits, events and orders stay out of reports, the visitor list and embedded widgets. Nothing is deleted: restoring brings them back with everything they did meanwhile." },
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/settings/visitors")({
  staticData: {
    description: "The visitors excluded from the site's numbers, each with who excluded them and when, and Restore to bring them back.",
  },
  component: ExcludedVisitors,
});

function ExcludedVisitors() {
  const { siteId } = Route.useParams();
  return (
    <>
      <SettingsPaneHeader title={m("title")} description={m("description")} />
      <ExcludedVisitorsCard siteId={siteId} />
    </>
  );
}
