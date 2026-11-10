import { useActionMutation } from "@parlor/client/react";
import { Bookmark01Icon, Calendar03Icon } from "@hugeicons/core-free-icons";
import { type ReactNode, useEffect, useState } from "react";

import type { ReportDefinitionInput } from "../../../analytics/index.js";
import { Icon } from "../../components/icon.js";
import { Badge, Chip } from "../../components/ui/badge.js";
import { Button, ButtonLink } from "../../components/ui/button.js";
import { Checkbox } from "../../components/ui/choice.js";
import { Notice } from "../../components/ui/feedback.js";
import { FormError, Input } from "../../components/ui/field.js";
import { Dialog, Tooltip } from "../../components/ui/overlay.js";
import { sourceText } from "../../components/ui/source-label.js";
import { t } from "../../i18n/index.js";
import { countryName } from "../../lib/countries.js";
import { cx } from "../../lib/cx.js";
import { dimensionLabel } from "./toolbar.js";
import { type FilterSearch, RANGE_LABELS, type ReportSearch } from "./search.js";

/** One chart a page offers to save; the picked ones are saved together as one report. */
export interface SaveableChart {
  readonly key: string;
  readonly label: string;
  readonly definition: ReportDefinitionInput;
  /** What sets it apart beside its label in the picker, e.g. the metric it ranks by. */
  readonly hint?: string | undefined;
  /** How it saves differently from the page's conditions, e.g. 存成近 30 天; shown muted. */
  readonly note?: string | undefined;
  readonly defaultChecked?: boolean | undefined;
}

interface Saved {
  readonly id: string;
  readonly name: string;
}

const DEFAULT_ATTRIBUTION = "last_non_direct";

/** A filter value as people read it: country codes as names, sources as "Google · Organic Search". */
export function filterValueText(dimension: FilterSearch["dimension"], value: string): string {
  if (dimension === "country") return countryName(value);
  if (dimension === "source") return sourceText(value);
  return value;
}

/** 「香港訪客的」 when the filters narrow the audience by value, so a suggested name says whose numbers they are. */
function audiencePrefix(filters: readonly FilterSearch[]): string {
  const audience = filters.filter((filter) => filter.op === "is" && filter.dimension !== "source").flatMap((filter) => filter.values.map((value) => filterValueText(filter.dimension, value)));
  return audience.length > 0 ? `${audience.join("、")}訪客的` : "";
}

function conditionText(filter: FilterSearch): string {
  return `${dimensionLabel(filter.dimension)} ${t(`op.${filter.op}`)} ${filter.values.map((value) => filterValueText(filter.dimension, value)).join("、")}`;
}

function Label({ children, aside, htmlFor, first = false }: { readonly children: ReactNode; readonly aside?: ReactNode; readonly htmlFor?: string; readonly first?: boolean }) {
  return (
    <div className={cx(first ? "mt-0" : "mt-4", "mb-2 flex items-baseline gap-2 text-12.5 leading-[13px] font-medium text-ink-2")}>
      {htmlFor ? <label htmlFor={htmlFor}>{children}</label> : <span>{children}</span>}
      {aside ? <em className="font-normal not-italic text-faint">{aside}</em> : null}
    </div>
  );
}

const CONDITION = "h-[26px] rounded-[7px] px-[9px]";

/** A page's main 存成報表 action; members who cannot save see why instead. */
export function SaveReportButton({ canAdmin, onClick }: { readonly canAdmin: boolean; readonly onClick: () => void }) {
  const button = (
    <Button icon={Bookmark01Icon} disabled={!canAdmin} onClick={onClick}>
      存成報表
    </Button>
  );
  if (canAdmin) return button;
  return (
    <Tooltip content="只有管理員可以存成報表">
      <span tabIndex={0}>{button}</span>
    </Tooltip>
  );
}

/** The quiet bookmark at a chart's top right that saves just that chart. */
export function SaveChartButton({ chart, onClick, className }: { readonly chart: string; readonly onClick: () => void; readonly className?: string | undefined }) {
  const label = `把${chart}存成報表`;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cx(
        "grid size-[26px] shrink-0 place-items-center rounded-md text-ghost outline-none transition-colors hover:text-brand hover:[&_path]:fill-brand focus-visible:shadow-focus",
        className,
      )}
    >
      <Icon icon={Bookmark01Icon} size={13} className="pixel-center" />
    </button>
  );
}

/**
 * 存成報表: a name, an optional description, the conditions the report keeps, which of the page's
 * charts it holds and whether to pin it to everyone's sidebar. The suggested name comes from the
 * charts picked on opening. After saving it offers to open the report.
 */
export function SaveReportDialog({
  open,
  onOpenChange,
  siteId,
  pageName,
  search,
  details = [],
  charts,
  funnelId,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly siteId: string;
  /** The suggested name when it opens with several charts picked, e.g. 來源分析. */
  readonly pageName: string;
  readonly search: Pick<ReportSearch, "range" | "filters" | "attribution">;
  /** Extra conditions shown as chips after the filters, e.g. 指標 營收. */
  readonly details?: readonly ReactNode[];
  readonly charts: readonly SaveableChart[];
  /** On the funnels page: the funnel the report shows, so it stays a report rather than a new funnel. */
  readonly funnelId?: string | undefined;
}) {
  const save = useActionMutation("saveReport");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [pinned, setPinned] = useState(true);
  const [saved, setSaved] = useState<Saved | null>(null);

  useEffect(() => {
    if (!open) return;
    const initial = charts.length === 1 ? charts : charts.filter((chart) => chart.defaultChecked);
    setName(`${audiencePrefix(search.filters)}${initial.length === 1 ? initial[0]!.label : pageName}`);
    setDescription("");
    setPicked(initial.map((chart) => chart.key));
    setPinned(true);
    setSaved(null);
    save.reset();
    // Only on opening: the page's props keep changing while the dialog is open.
  }, [open]);

  const chosen = charts.filter((chart) => picked.includes(chart.key));
  const trimmed = name.trim();

  const submit = async () => {
    const report = await save.mutateAsync({
      siteId,
      name: trimmed,
      description: description.trim() || null,
      pinned,
      charts: chosen.map((chart) => ({ title: chart.label, definition: chart.definition })),
      ...(funnelId ? { funnelId } : {}),
    });
    setSaved({ id: report.id, name: report.name });
  };

  if (saved) {
    return (
      <Dialog
        open={open}
        onOpenChange={onOpenChange}
        title="已存成報表"
        footer={
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              完成
            </Button>
            <ButtonLink variant="primary" to="/sites/$siteId/reports/$reportId" params={{ siteId, reportId: saved.id }} onClick={() => onOpenChange(false)}>
              打開報表
            </ButtonLink>
          </>
        }
      >
        <Notice tone="ok" title={`「${saved.name}」已儲存`}>
          打開就是最新的數字{pinned ? "，也已釘選到側欄" : ""}。
        </Notice>
      </Dialog>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="存成報表"
      footer={
        <>
          <label className="mr-auto flex h-5 cursor-pointer items-center gap-2 text-13 text-ink-2 select-none">
            <Checkbox checked={pinned} onChange={setPinned} />
            釘選到側欄
          </label>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button type="submit" form="save-report" variant="primary" disabled={!trimmed || chosen.length === 0} loading={save.isPending}>
            儲存
          </Button>
        </>
      }
    >
      <form
        id="save-report"
        onSubmit={(event) => {
          event.preventDefault();
          if (trimmed && chosen.length > 0) void submit().catch(() => {});
        }}
      >
        <Label htmlFor="save-report-name" first>
          名稱
        </Label>
        <Input
          id="save-report-name"
          autoFocus
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="h-[34px] rounded-md px-2.5 !text-13"
        />
        <Label htmlFor="save-report-description" aside="選填">
          說明
        </Label>
        <Input
          id="save-report-description"
          maxLength={500}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="例如：每週一回顧上週的流量與營收變化"
          className="h-[34px] rounded-md px-2.5 !text-13"
        />
        <Label>條件</Label>
        <div className="flex flex-wrap gap-1.5">
          <Chip className={CONDITION}>
            <Icon icon={Calendar03Icon} size={13} className="text-mute-2" />
            {RANGE_LABELS[search.range]}
          </Chip>
          {search.filters.map((filter, index) => (
            <Chip key={index} className={CONDITION}>
              <span className="max-w-72 truncate">{conditionText(filter)}</span>
            </Chip>
          ))}
          {search.attribution !== DEFAULT_ATTRIBUTION ? <Chip className={CONDITION}>歸因 {t(`attribution.${search.attribution}`)}</Chip> : null}
          {details.map((detail, index) => (
            <Chip key={`detail-${index}`} className={CONDITION}>
              {detail}
            </Chip>
          ))}
        </div>
        {charts.length > 1 ? (
          <>
            <Label>包含的圖表</Label>
            <div className="grid gap-0.5">
              {charts.map((chart) => (
                <label key={chart.key} className="flex h-[30px] cursor-pointer items-center gap-[9px] text-13 text-ink select-none">
                  <Checkbox checked={picked.includes(chart.key)} onChange={(checked) => setPicked(checked ? [...picked, chart.key] : picked.filter((key) => key !== chart.key))} />
                  {chart.label}
                  {chart.hint ? <Badge size="sm">{chart.hint}</Badge> : null}
                  {chart.note ? <span className="text-11.5 text-mute-2">{chart.note}</span> : null}
                </label>
              ))}
            </div>
          </>
        ) : null}
        {save.error ? (
          <div className="mt-3">
            <FormError error={save.error} />
          </div>
        ) : null}
      </form>
    </Dialog>
  );
}
