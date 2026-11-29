import { useActionQuery } from "@parlor/client/react";
import { ArrowRight02Icon, SquareLock02Icon } from "@hugeicons/core-free-icons";
import type { ReactNode } from "react";

import { ButtonLink } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { EmptyState } from "../../components/ui/feedback.js";
import { messages } from "../../i18n/index.js";

const m = messages({
  "zh-TW": { plans: "查看方案", noFunnels: "{plan} 方案不包含漏斗分析", funnelsBody: "升級到付費方案，看關鍵流程卡在哪一步。已建立的漏斗都還在。" },
  "zh-CN": { plans: "查看方案", noFunnels: "{plan} 方案不包含漏斗分析", funnelsBody: "升级到付费方案，看看关键流程卡在哪一步。已创建的漏斗都会保留。" },
  en: { plans: "See plans", noFunnels: "The {plan} plan has no funnels", funnelsBody: "Move to a paid plan to see where key flows get stuck. Funnels you already made are kept." },
});

/**
 * The plan's name when it has no funnels, so a funnel is neither asked for nor drawn. Every site
 * page has the org's billing before it renders (lock.ts `redirectIfLocked`), so this is known at once.
 */
export function useFunnelsLockedOn(): string | undefined {
  const plan = useActionQuery("getBilling", {}).data?.plan;
  return plan && !plan.funnels ? plan.label : undefined;
}

/** "Free 方案不包含漏斗分析", for where a funnel would be drawn small. */
export function noFunnelsText(plan: string): string {
  return m("noFunnels", { plan });
}

/** In place of a funnel chart on a plan without funnels. */
export function FunnelsLocked({ plan, className }: { readonly plan: string; readonly className?: string | undefined }) {
  return (
    <PlanLocked title={noFunnelsText(plan)} className={className}>
      {m("funnelsBody")}
    </PlanLocked>
  );
}

/** In place of a feature the org's plan does not include: what it is for, and the way to the plans. */
export function PlanLocked({ title, children, className }: { readonly title: string; readonly children: ReactNode; readonly className?: string | undefined }) {
  return (
    <Card className={className}>
      <EmptyState
        icon={SquareLock02Icon}
        title={title}
        className="h-full content-center py-14"
        action={
          <ButtonLink to="/settings/billing" hash="plans" variant="primary" iconEnd={ArrowRight02Icon}>
            {m("plans")}
          </ButtonLink>
        }
      >
        {children}
      </EmptyState>
    </Card>
  );
}
