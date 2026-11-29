import { ArrowRight02Icon, FilterIcon } from "@hugeicons/core-free-icons";
import { Link } from "@tanstack/react-router";

import type { FunnelResult } from "../../../analytics/index.js";
import { FunnelBars, funnelDropOffs, weakestStep } from "../../components/charts/funnel-bars.js";
import { Icon } from "../../components/icon.js";
import { ButtonLink } from "../../components/ui/button.js";
import { Card, CardFooter, CardHeader } from "../../components/ui/card.js";
import { EmptyState, Notice, Skeleton } from "../../components/ui/feedback.js";
import { Select } from "../../components/ui/select.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { errorMessage, formatPercent } from "../../lib/format.js";
import { FunnelsLocked } from "../billing/plan-locked.js";
import { settling } from "../report/settling.js";

const m = messages({
  "zh-TW": {
    title: "總體漏斗",
    empty: "還沒有漏斗",
    create: "建立漏斗",
    funnel: "漏斗",
    nobody: "這段期間沒有人進入漏斗",
    details: "詳細漏斗",
    weakest: "整體最弱：{from} → {to}。",
    weakestBody: "{percent} 的人完成「{from}」後，沒有走到「{to}」。",
  },
  "zh-CN": {
    title: "总体漏斗",
    empty: "还没有漏斗",
    create: "创建漏斗",
    funnel: "漏斗",
    nobody: "这段期间没有人进入漏斗",
    details: "漏斗详情",
    weakest: "最薄弱环节：{from} → {to}。",
    weakestBody: "{percent} 的人完成“{from}”后，没有走到“{to}”。",
  },
  en: {
    title: "Funnel",
    empty: "No funnels yet",
    create: "Create funnel",
    funnel: "Funnel",
    nobody: "Nobody entered the funnel in this period",
    details: "Funnel details",
    weakest: "Weakest step: {from} → {to}. ",
    weakestBody: "{percent} of people who completed “{from}” didn't reach “{to}”.",
  },
});

export interface SavedFunnel {
  readonly id: string;
  readonly name: string;
}

export function FunnelCard({
  siteId,
  funnels,
  selected,
  onSelect,
  result,
  error,
  stale,
  lockedOn,
}: {
  readonly siteId: string;
  readonly funnels: readonly SavedFunnel[];
  readonly selected: string | null;
  readonly onSelect: (id: string) => void;
  readonly result: FunnelResult | undefined;
  readonly error: unknown;
  /** An earlier funnel shown while the one asked for loads. */
  readonly stale: boolean;
  /** The plan's name when it has no funnels: the card leads to the plans instead. */
  readonly lockedOn?: string | undefined;
}) {
  if (lockedOn !== undefined) {
    return <FunnelsLocked plan={lockedOn} className="flex flex-col" />;
  }
  if (funnels.length === 0) {
    return (
      <Card className="flex flex-col">
        <CardHeader title={m("title")} />
        <EmptyState
          icon={FilterIcon}
          title={m("empty")}
          className="flex-1 content-center"
          action={
            <ButtonLink to="/sites/$siteId/funnels" params={{ siteId }} search={(previous) => previous} iconEnd={ArrowRight02Icon}>
              {m("create")}
            </ButtonLink>
          }
        />
      </Card>
    );
  }
  const steps = result ? result.steps.map((step, index) => ({ label: step.label, count: result.total.counts[index] ?? 0 })) : [];
  const weakest = weakestStep(steps);
  return (
    <Card className="flex flex-col">
      <CardHeader
        title={m("title")}
        actions={
          <Select
            look="chip"
            label={m("funnel")}
            align="end"
            value={selected}
            onChange={onSelect}
            className="max-w-48"
            options={funnels.map((funnel) => ({ value: funnel.id, label: funnel.name }))}
          />
        }
      />
      {error ? (
        <div className="flex-1 px-[18px] pb-4">
          <Notice tone="error">{errorMessage(error)}</Notice>
        </div>
      ) : !result ? (
        <div className="grid flex-1 gap-4 px-[18px] pt-3 pb-4">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-[30px]" />
          ))}
        </div>
      ) : steps[0]!.count === 0 ? (
        <EmptyState icon={FilterIcon} title={m("nobody")} className="flex-1 content-center" />
      ) : (
        <div aria-busy={stale || undefined} className={cx("flex flex-1 flex-col", settling(stale))}>
          <FunnelBars steps={steps} highlight={weakest} className="flex-1 px-[18px] pt-3 pb-2.5" />
          {weakest !== null ? <WeakestCallout from={steps[weakest - 1]!.label} to={steps[weakest]!.label} drop={funnelDropOffs(steps)[weakest - 1] ?? 0} /> : null}
        </div>
      )}
      <CardFooter>
        <Link
          to="/sites/$siteId/funnels"
          params={{ siteId }}
          search={(previous) => previous}
          className="ml-auto inline-flex items-center gap-1 text-12.5 font-medium text-mute-2 hover:text-ink-2"
        >
          {m("details")}
          <Icon icon={ArrowRight02Icon} size={13} />
        </Link>
      </CardFooter>
    </Card>
  );
}

function WeakestCallout({ from, to, drop }: { readonly from: string; readonly to: string; readonly drop: number }) {
  return (
    <p className="mx-[18px] mt-2.5 mb-[18px] rounded-lg bg-well px-3 py-[11px] text-12.5 leading-[19px] text-ink-2">
      <b className="font-medium text-ink">
        {m("weakest", { from, to })}
      </b>
      {m("weakestBody", { percent: formatPercent(drop, 0), from, to })}
    </p>
  );
}
