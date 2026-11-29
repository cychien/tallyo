import { ensureActionQueryData, useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";
import * as z from "zod";

import { noFunnelsText, PlanLocked } from "../../../features/billing/plan-locked.js";
import { FunnelsPage } from "../../../features/funnels/funnels-page.js";
import { funnelView } from "../../../features/funnels/view.js";
import { messages } from "../../../i18n/index.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({
  "zh-TW": { title: "漏斗分析", lockedBody: "升級到付費方案，就能把結帳、註冊這類關鍵流程設成漏斗，看每一步留下多少人。已建立的漏斗都還在。" },
  "zh-CN": { title: "漏斗分析", lockedBody: "升级到付费方案，就能把结账、注册这类关键流程设为漏斗，看每一步留下多少人。已创建的漏斗都还在。" },
  en: { title: "Funnels", lockedBody: "Move to a paid plan to turn key flows like checkout and sign-up into funnels and see how many people make it through each step. Funnels you already made are kept." },
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/funnels")({
  staticData: {
    description:
      "A site's saved funnels: pick one to see, for the range and filters, how many people reached each of its 2 to 8 steps in order within its window (goals, pages or events), " +
      "the drop-off between steps, the overall conversion (against every visitor when filtered) and the median time between steps. Admins create, edit and delete funnels here. " +
      "On a plan without funnels (the Free plan; getBilling's plan.funnels) the page says so and leads to the plans instead.",
    views: [funnelView],
  },
  validateSearch: z.object({ funnel: z.string().optional().catch(undefined) }),
  loader: ({ context, params }) =>
    Promise.all([
      ensureActionQueryData(context, "listReports", { siteId: params.siteId }),
      ensureActionQueryData(context, "listGoals", { siteId: params.siteId }),
      ensureActionQueryData(context, "getBilling", {}),
    ]),
  component: Funnels,
});

function Funnels() {
  const { siteId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: billing } = useActionSuspenseQuery("getBilling", {});
  if (!billing.plan.funnels) {
    return (
      <Page>
        <PageHeader title={m("title")} />
        <PlanLocked title={noFunnelsText(billing.plan.label)}>{m("lockedBody")}</PlanLocked>
      </Page>
    );
  }
  return <FunnelsPage siteId={siteId} search={search} onChange={(patch) => void navigate({ search: (previous) => ({ ...previous, ...patch }), replace: true })} />;
}
