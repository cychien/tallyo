import { defineAgentView } from "@parlor/client";
import { ensureActionQueryData, useActionMutation, useActionQuery, useActionSuspenseQuery, useAgentView } from "@parlor/client/react";
import { routeActionErrors } from "@parlor/client/router";
import { ChartIncreaseIcon, MoreHorizontalIcon, PlusIcon } from "@hugeicons/core-free-icons";
import { keepPreviousData } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import * as z from "zod/mini";

import type { ExperimentStatus, ExperimentSummary } from "../../../../actions/experiments.js";
import { Icon } from "../../../components/icon.js";
import { Button } from "../../../components/ui/button.js";
import { Card } from "../../../components/ui/card.js";
import { Segmented } from "../../../components/ui/choice.js";
import { EmptyState, Notice } from "../../../components/ui/feedback.js";
import { Menu, MenuCheckItem } from "../../../components/ui/overlay.js";
import { toast } from "../../../components/ui/toast.js";
import { EditExperimentDialog } from "../../../features/experiments/edit-experiment-dialog.js";
import { ExperimentDialog } from "../../../features/experiments/experiment-dialog.js";
import { ExperimentsTable } from "../../../features/experiments/experiments-table.js";
import { experimentInterval } from "../../../features/experiments/model.js";
import { type FilterSearch, rangeOf } from "../../../features/report/search.js";
import { RangePicker } from "../../../features/report/toolbar.js";
import { messages } from "../../../i18n/index.js";
import { useCanAdmin } from "../../../lib/active-org.js";
import { errorMessage } from "../../../lib/format.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({
  "zh-TW": {
    title: "增長實驗",
    status: "實驗狀態",
    running: "進行中",
    planned: "規劃中",
    more: "更多",
    showEnded: "已結束的實驗",
    create: "新增實驗",
    started: "實驗已開始",
    saved: "已存成計畫",
    ending: "實驗已結束",
    edited: "已更新實驗",
    emptyRunning: "沒有進行中的實驗",
    emptyPlanned: "沒有規劃中的實驗",
    emptyEnded: "還沒有結束的實驗",
    emptyHint: "寫下想推高的目標，放兩種以上做法互相比較，看哪一種最有效。",
  },
  en: {
    title: "Growth experiments",
    status: "Experiment status",
    running: "Running",
    planned: "Planned",
    more: "More",
    showEnded: "Ended experiments",
    create: "New experiment",
    started: "Experiment started",
    saved: "Saved as a plan",
    ending: "Experiment ended",
    edited: "Experiment updated",
    emptyRunning: "No running experiments",
    emptyPlanned: "No planned experiments",
    emptyEnded: "No ended experiments yet",
    emptyHint: "Write down what you want to push up, then compare two or more ways of getting there to see which works best.",
  },
});

const STATUSES = ["running", "planned", "ended"] as const;

const experimentsView = defineAgentView({
  name: "experiments",
  description:
    "The 增長實驗 page: the site's growth experiments, one row per experiment with its goal, the variants compared on its tracked goal and their trend. " +
    "status picks running, planned or ended ones; the numbers cover the part of each run inside the page's range. Create with createExperiment, change the variants and conditions with updateExperiment, " +
    "start a planned one with startExperiment, end a running one with endExperiment; numbers come from experimentResult.",
  schema: z.object({ status: z.enum(STATUSES), experiments: z.array(z.object({ id: z.string(), goal: z.string(), status: z.enum(STATUSES) })) }),
  writable: ["status"],
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/experiments")({
  staticData: {
    description:
      "A site's growth experiments. Each one pushes a goal written as a sentence, tracks a page, goal or event counted or as a rate, and compares two or more variants (or one against the site average), " +
      "each defined by conditions on how people arrived (source, referrer, tracked link, UTM, landing page and the other report dimensions). Rows show each variant's number and its trend; " +
      "the numbers cover the part of each run inside the chosen range. A row's menu opens the details in 來源分析, edits its variants and conditions, " +
      "starts a planned experiment or ends a running one. 新增實驗 creates one, started now or saved as a plan.",
    views: [experimentsView],
  },
  validateSearch: z.object({ status: z.optional(z.catch(z.enum(STATUSES), "running")) }),
  loader: ({ context, params }) =>
    Promise.all([
      ensureActionQueryData(context, "listExperiments", { siteId: params.siteId }),
      ensureActionQueryData(context, "listGoals", { siteId: params.siteId }),
    ]).catch(routeActionErrors()),
  component: ExperimentsPage,
});

function ExperimentsPage() {
  const { siteId } = Route.useParams();
  const search = Route.useSearch();
  const status: ExperimentStatus = search.status ?? "running";
  const range = rangeOf(search.range);
  const interval = experimentInterval(search.range);
  const navigate = useNavigate();
  const canAdmin = useCanAdmin();
  const { data: experiments } = useActionSuspenseQuery("listExperiments", { siteId });
  const { data: goals } = useActionSuspenseQuery("listGoals", { siteId });
  const start = useActionMutation("startExperiment");
  const end = useActionMutation("endExperiment");
  const [dialog, setDialog] = useState({ key: 0, open: false });
  const [editing, setEditing] = useState<{ readonly key: number; readonly experiment: ExperimentSummary; readonly open: boolean } | null>(null);

  const shown = experiments.filter((experiment) => experiment.status === status);
  const sample = [...shown, ...experiments].find((experiment) => experiment.status !== "planned");
  const resolved = useActionQuery("experimentResult", { siteId, experimentId: sample?.id ?? "", range, interval }, { enabled: !!sample, placeholderData: keepPreviousData }).data?.range;
  const setStatus = (next: ExperimentStatus) => void navigate({ to: ".", search: (previous) => ({ ...previous, status: next }), replace: true });

  const { ref } = useAgentView(experimentsView, {
    get: () => ({ status, experiments: experiments.map((experiment) => ({ id: experiment.id, goal: experiment.goal, status: experiment.status })) }),
    set: (next) => setStatus(next.status),
  });

  const details = (experiment: ExperimentSummary) =>
    void navigate({
      to: "/sites/$siteId/sources",
      params: { siteId },
      search: (previous) => ({ ...previous, filters: (experiment.spec.shared ?? []) as FilterSearch[] }),
    });

  const create = canAdmin ? (
    <Button variant="primary" icon={PlusIcon} onClick={() => setDialog((current) => ({ key: current.key + 1, open: true }))}>
      {m("create")}
    </Button>
  ) : null;
  const error = start.error ?? end.error;

  return (
    <Page>
      <div ref={ref}>
        <PageHeader title={m("title")} />
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <RangePicker value={search.range} onChange={(next) => void navigate({ to: ".", search: (previous) => ({ ...previous, range: next }), replace: true })} resolved={resolved} />
          <Segmented
            label={m("status")}
            value={status}
            onChange={setStatus}
            options={(["running", "planned"] as const).map((key) => ({ value: key, label: m(key) }))}
          />
          <div className="grow" />
          <Menu
            label={m("more")}
            align="end"
            width={200}
            triggerClassName="grid size-8 place-items-center rounded-md text-mute outline-none hover:bg-well hover:text-ink focus-visible:shadow-focus data-[popup-open]:bg-well data-[popup-open]:text-ink"
            trigger={<Icon icon={MoreHorizontalIcon} size={16} />}
          >
            <MenuCheckItem checked={status === "ended"} onSelect={() => setStatus("ended")}>
              {m("showEnded")}
            </MenuCheckItem>
          </Menu>
          {create}
        </div>
        {error ? (
          <Notice tone="error" className="mb-4">
            {errorMessage(error)}
          </Notice>
        ) : null}
        {shown.length > 0 ? (
          <ExperimentsTable
            siteId={siteId}
            range={range}
            interval={interval}
            experiments={shown}
            goals={goals}
            canAdmin={canAdmin}
            onDetails={details}
            onEdit={(experiment) => setEditing({ key: (editing?.key ?? 0) + 1, experiment, open: true })}
            onStart={(experiment) =>
              void start.mutateAsync({ siteId, experimentId: experiment.id }).then(
                () => {
                  setStatus("running");
                  toast({ title: m("started") });
                },
                () => {},
              )
            }
            onEnd={(experiment) => void end.mutateAsync({ siteId, experimentId: experiment.id }).then(() => toast({ title: m("ending") }), () => {})}
          />
        ) : (
          <Card>
            <EmptyState icon={ChartIncreaseIcon} title={m(status === "running" ? "emptyRunning" : status === "planned" ? "emptyPlanned" : "emptyEnded")} action={status === "ended" ? null : create}>
              {m("emptyHint")}
            </EmptyState>
          </Card>
        )}
      </div>
      {dialog.key > 0 ? (
        <ExperimentDialog
          key={dialog.key}
          open={dialog.open}
          onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}
          siteId={siteId}
          goals={goals}
          onCreated={(started) => {
            setDialog((current) => ({ ...current, open: false }));
            setStatus(started ? "running" : "planned");
            toast({ title: m(started ? "started" : "saved") });
          }}
        />
      ) : null}
      {editing ? (
        <EditExperimentDialog
          key={editing.key}
          open={editing.open}
          onOpenChange={(open) => setEditing({ ...editing, open })}
          siteId={siteId}
          experiment={editing.experiment}
          goals={goals}
          onSaved={() => {
            setEditing({ ...editing, open: false });
            toast({ title: m("edited") });
          }}
        />
      ) : null}
    </Page>
  );
}
