import { useActionMutation, useActionQuery, useActionSuspenseQuery } from "@parlor/client/react";
import { keepPreviousData } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { DIMENSIONS, type DimensionName, type FunnelResult, type QueryInput } from "../../analytics/index.js";
import { t } from "../i18n/index.js";
import { AttributionCaption, Freshness, rangeOf, ReportToolbar, type ReportSearch } from "../report-view.js";
import { Button, Card, cx, ErrorText, formatNumber, formatPercent, Input, Select } from "../ui.js";

export const Route = createFileRoute("/sites/$siteId/funnels")({
  staticData: {
    description:
      "A funnel of 2 to 8 steps (goals, pageview paths or events) counted per person within a window from step 1, optionally broken down by any dimension under the chosen attribution model.",
  },
  component: Funnels,
});

type Step = { readonly kind: "goal"; readonly goalId: string } | { readonly kind: "pageview"; readonly path: string } | { readonly kind: "event"; readonly event: string };

const WINDOWS = [1, 7, 14, 30, 60, 90] as const;

function stepInput(step: Step) {
  if (step.kind === "goal") return { goal: step.goalId as never };
  if (step.kind === "pageview") return { match: { kind: "pageview" as const, path: step.path || "/" }, label: `瀏覽 ${step.path || "/"}` };
  return { match: { kind: "event" as const, event: step.event || "$pageview" }, label: `事件 ${step.event || "$pageview"}` };
}

function Funnels() {
  const { siteId } = Route.useParams();
  const search = Route.useSearch() as ReportSearch;
  const navigate = Route.useNavigate();
  const update = (next: Partial<ReportSearch>) => void navigate({ search: (previous) => ({ ...previous, ...next }), replace: true });
  const { data: goals } = useActionSuspenseQuery("listGoals", { siteId });
  const [steps, setSteps] = useState<readonly Step[]>(() =>
    goals.length >= 2
      ? goals.slice(0, 2).map((goal) => ({ kind: "goal", goalId: goal.id }))
      : [
          { kind: "pageview", path: "/" },
          { kind: "pageview", path: "/pricing*" },
        ],
  );
  const [window, setWindow] = useState<number>(30);
  const [breakdown, setBreakdown] = useState<DimensionName | "">("");
  const firstTouchAllowed = breakdown === "" || "firstTouch" in DIMENSIONS[breakdown];
  const attribution = search.attribution === "first_touch" && !firstTouchAllowed ? "last_non_direct" : search.attribution;
  const input: QueryInput = {
    siteId,
    range: rangeOf(search.range),
    filters: search.filters,
    attribution,
    report: { kind: "funnel", steps: steps.map(stepInput), window: { days: window }, ...(breakdown ? { breakdown, breakdownLimit: 10 } : {}) },
  };
  const result = useActionQuery("query", input, { placeholderData: keepPreviousData });
  const set = (index: number, step: Step) => setSteps(steps.map((existing, i) => (i === index ? step : existing)));

  return (
    <div className="space-y-6">
      <ReportToolbar siteId={siteId} search={search} onChange={update} status={<Freshness results={[result.data]} />} />
      <div className="grid items-start gap-6 lg:grid-cols-[360px_1fr]">
        <Card title="步驟">
          <ol className="space-y-3">
            {steps.map((step, index) => (
              <li key={index} className="space-y-2 rounded-md border border-zinc-200 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-zinc-500">第 {index + 1} 步</span>
                  {steps.length > 2 ? (
                    <Button tone="ghost" className="px-1.5 py-0.5 text-xs" onClick={() => setSteps(steps.filter((_, i) => i !== index))}>
                      移除
                    </Button>
                  ) : null}
                </div>
                <Select
                  aria-label={`第 ${index + 1} 步的類型`}
                  value={step.kind === "goal" ? `goal:${step.goalId}` : step.kind}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value.startsWith("goal:")) set(index, { kind: "goal", goalId: value.slice(5) });
                    else if (value === "pageview") set(index, { kind: "pageview", path: "/" });
                    else set(index, { kind: "event", event: "" });
                  }}
                >
                  {goals.length > 0 ? (
                    <optgroup label="目標">
                      {goals.map((goal) => (
                        <option key={goal.id} value={`goal:${goal.id}`}>
                          {goal.name}
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                  <option value="pageview">頁面瀏覽…</option>
                  <option value="event">事件…</option>
                </Select>
                {step.kind === "pageview" ? (
                  <Input aria-label={`第 ${index + 1} 步的路徑`} value={step.path} placeholder="/pricing*" onChange={(event) => set(index, { kind: "pageview", path: event.target.value })} />
                ) : null}
                {step.kind === "event" ? (
                  <Input aria-label={`第 ${index + 1} 步的事件`} value={step.event} placeholder="signup" onChange={(event) => set(index, { kind: "event", event: event.target.value })} />
                ) : null}
              </li>
            ))}
          </ol>
          <div className="mt-3 space-y-3">
            {steps.length < 8 ? (
              <Button className="w-full" onClick={() => setSteps([...steps, { kind: "pageview", path: "/" }])}>
                + 加一步
              </Button>
            ) : null}
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-zinc-700">完成時限</span>
              <Select value={window} onChange={(event) => setWindow(Number(event.target.value))}>
                {WINDOWS.map((days) => (
                  <option key={days} value={days}>
                    第 1 步後 {days} 天內
                  </option>
                ))}
              </Select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-zinc-700">分組</span>
              <Select value={breakdown} onChange={(event) => setBreakdown(event.target.value as DimensionName | "")}>
                <option value="">不分組</option>
                {(Object.keys(DIMENSIONS) as DimensionName[]).map((name) => (
                  <option key={name} value={name}>
                    {t(`dimension.${name}`)}
                  </option>
                ))}
              </Select>
            </label>
          </div>
        </Card>
        <Card
          title="漏斗"
          actions={result.data?.kind === "funnel" ? <SaveFunnel siteId={siteId} input={input} /> : null}
        >
          <ErrorText error={result.error} />
          {result.data?.kind === "funnel" ? <FunnelView result={result.data} fetching={result.isFetching} /> : <div className="h-48" />}
        </Card>
      </div>
    </div>
  );
}

function FunnelView({ result, fetching }: { readonly result: FunnelResult; readonly fetching: boolean }) {
  const first = result.total.counts[0] ?? 0;
  return (
    <div className={cx("space-y-6", fetching && "opacity-80")}>
      <p className="text-xs text-zinc-500">
        每位訪客算一次 · {result.meta.windowDays} 天內完成
        {result.breakdown ? (
          <>
            {" · 分組依 "}
            <AttributionCaption result={result} />
          </>
        ) : null}
      </p>
      <ol className="space-y-3">
        {result.steps.map((step, index) => {
          const count = result.total.counts[index] ?? 0;
          const previous = index === 0 ? count : (result.total.counts[index - 1] ?? 0);
          return (
            <li key={index} className="space-y-1">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate text-zinc-800">
                  <span className="mr-2 text-xs text-zinc-400">{index + 1}</span>
                  {step.label}
                </span>
                <span className="whitespace-nowrap tabular-nums text-zinc-900">
                  {formatNumber(count)}
                  {index > 0 ? <span className="ml-2 text-xs text-zinc-500">上一步的 {formatPercent(previous ? count / previous : null)}</span> : null}
                </span>
              </div>
              <div className="h-2.5 overflow-hidden rounded bg-zinc-100">
                <div className="h-full rounded bg-zinc-900" style={{ width: `${first ? Math.max((count / first) * 100, count > 0 ? 1 : 0) : 0}%` }} />
              </div>
            </li>
          );
        })}
      </ol>
      <p className="text-sm text-zinc-700">
        整體轉換率 <span className="font-semibold tabular-nums">{formatPercent(result.total.conversion)}</span>
      </p>
      {result.breakdown ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-xs text-zinc-500">
                <th scope="col" className="py-2 pr-4 text-left font-medium">
                  {result.breakdown.dimension.startsWith("property:") ? `屬性 ${result.breakdown.dimension.slice(9)}` : t(`dimension.${result.breakdown.dimension}`)}
                </th>
                {result.steps.map((_, index) => (
                  <th key={index} scope="col" className="py-2 pl-4 text-right font-medium">
                    第 {index + 1} 步
                  </th>
                ))}
                <th scope="col" className="py-2 pl-4 text-right font-medium">
                  轉換率
                </th>
              </tr>
            </thead>
            <tbody>
              {result.breakdown.rows.map((row) => (
                <tr key={row.value} className="border-b border-zinc-100 last:border-0">
                  <td className="max-w-xs truncate py-2 pr-4">{row.value === "" ? <span className="text-zinc-400">（無）</span> : row.value}</td>
                  {row.counts.map((count, index) => (
                    <td key={index} className="py-2 pl-4 text-right tabular-nums">
                      {formatNumber(count)}
                    </td>
                  ))}
                  <td className="py-2 pl-4 text-right tabular-nums">{formatPercent(row.conversion)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

function SaveFunnel({ siteId, input }: { readonly siteId: string; readonly input: QueryInput }) {
  const save = useActionMutation("saveReport");
  const [name, setName] = useState<string | null>(null);
  if (save.isSuccess && name === null) return <span className="text-xs text-emerald-700">已儲存</span>;
  if (name === null) {
    return (
      <Button className="px-2 py-1 text-xs" onClick={() => setName("漏斗")}>
        儲存為報表
      </Button>
    );
  }
  const { siteId: _site, ...definition } = input;
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({ siteId, name, definition: definition as never }, { onSuccess: () => setName(null) });
      }}
    >
      <Input aria-label="報表名稱" className="w-40 py-1 text-xs" value={name} onChange={(event) => setName(event.target.value)} autoFocus />
      <Button tone="primary" type="submit" className="px-2 py-1 text-xs" disabled={save.isPending || name.trim() === ""}>
        儲存
      </Button>
    </form>
  );
}
