import { useActionMutation, useActionQuery } from "@parlor/client/react";
import { ArrowTurnBackwardIcon } from "@hugeicons/core-free-icons";
import { useState } from "react";

import { Button } from "../../components/ui/button.js";
import { Card, CardHeader } from "../../components/ui/card.js";
import { Notice } from "../../components/ui/feedback.js";
import { messages } from "../../i18n/index.js";
import { errorMessage, formatDate } from "../../lib/format.js";
import { UpgradeDialog } from "../billing/upgrade-dialog.js";
import { MatcherLabel } from "./matcher-label.js";

const m = messages({
  "zh-TW": {
    title: "已封存的目標",
    sub: "不再計算、不佔方案的目標數，設定都保留",
    archivedOn: "{date} 封存",
    restore: "還原",
  },
  "zh-CN": {
    title: "已归档的目标",
    sub: "不再统计、不占用方案的目标数，设置都会保留",
    archivedOn: "{date} 归档",
    restore: "恢复",
  },
  en: {
    title: "Archived goals",
    sub: "No longer computed and not counted against the plan; their settings are kept",
    archivedOn: "Archived {date}",
    restore: "Restore",
  },
});

/**
 * The site's archived goals, each restored by hand. With as many goals as the plan allows, restoring
 * leads to the plans instead. Nothing is shown while there are none.
 */
export function ArchivedGoalsCard({ siteId, liveGoals, canAdmin }: { readonly siteId: string; readonly liveGoals: number; readonly canAdmin: boolean }) {
  const archived = useActionQuery("listGoals", { siteId, archived: true });
  const max = useActionQuery("getBilling", {}).data?.plan.maxGoals ?? null;
  const restore = useActionMutation("restoreGoal");
  const [paywall, setPaywall] = useState(false);
  const full = max !== null && liveGoals >= max;
  if (!archived.data || archived.data.length === 0) return null;
  return (
    <Card>
      <CardHeader title={m("title")} sub={m("sub")} />
      {restore.error ? (
        <div className="px-[18px] pb-3">
          <Notice tone="error">{errorMessage(restore.error)}</Notice>
        </div>
      ) : null}
      <ul className="border-t border-line-2">
        {archived.data.map((goal) => (
          <li key={goal.id} className="grid min-h-[54px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-line-2 py-2 pr-3 pl-[18px] last:rounded-b-card last:border-b-0 @2xl/main:grid-cols-[minmax(0,1fr)_150px_auto]">
            <div className="grid min-w-0 gap-px">
              <b className="truncate text-13.5 font-medium text-ink">{goal.name}</b>
              <MatcherLabel matcher={goal.match} />
            </div>
            <span className="hidden text-12.5 text-mute-2 @2xl/main:block">{goal.archivedAt ? m("archivedOn", { date: formatDate(goal.archivedAt) }) : null}</span>
            {canAdmin ? (
              <Button
                size="xs"
                variant="secondary"
                icon={ArrowTurnBackwardIcon}
                disabled={restore.isPending}
                loading={restore.isPending && restore.variables?.goalId === goal.id}
                onClick={() => (full ? setPaywall(true) : restore.mutate({ siteId, goalId: goal.id }))}
              >
                {m("restore")}
              </Button>
            ) : (
              <span />
            )}
          </li>
        ))}
      </ul>
      <UpgradeDialog full="goals" open={paywall} onOpenChange={setPaywall} />
    </Card>
  );
}
