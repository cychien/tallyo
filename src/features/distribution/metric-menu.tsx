import { Target02Icon, ArrowDown01Icon } from "@hugeicons/core-free-icons";

import type { MetricKey } from "../../../analytics/index.js";
import type { GoalSummary } from "../../../actions/goals.js";
import { Icon } from "../../components/icon.js";
import { Menu, MenuCheckItem, MenuLabel, MenuSeparator } from "../../components/ui/overlay.js";
import { CHIP_TRIGGER } from "../../components/ui/select.js";
import { messages } from "../../i18n/index.js";
import { goalIdOf, labelOf } from "./metrics.js";

const m = messages({ "zh-TW": { metrics: "指標", goals: "目標" }, "zh-CN": { metrics: "指标", goals: "目标" }, en: { metrics: "Metrics", goals: "Goals" } });

/** A card's metric picker (訪客 ⌄), as the overview's: the metrics, then the goals under their own heading. */
export function MetricMenu({
  value,
  onChange,
  choices,
  goals,
  label,
}: {
  readonly value: MetricKey;
  readonly onChange: (metric: MetricKey) => void;
  readonly choices: readonly MetricKey[];
  readonly goals: readonly GoalSummary[];
  readonly label: string;
}) {
  const metrics = choices.filter((key) => goalIdOf(key) === null);
  const goalMetrics = choices.filter((key) => goalIdOf(key) !== null);
  return (
    <Menu
      label={label}
      align="end"
      triggerClassName={`${CHIP_TRIGGER} max-w-44`}
      trigger={
        <>
          <span className="min-w-0 truncate">{labelOf(value, goals)}</span>
          <Icon icon={ArrowDown01Icon} size={13} className="text-faint" />
        </>
      }
    >
      <MenuLabel>{m("metrics")}</MenuLabel>
      {metrics.map((key) => (
        <MenuCheckItem key={key} checked={key === value} onSelect={() => onChange(key)}>
          {labelOf(key, goals)}
        </MenuCheckItem>
      ))}
      {goalMetrics.length > 0 ? (
        <>
          <MenuSeparator />
          <MenuLabel>{m("goals")}</MenuLabel>
          {goalMetrics.map((key) => (
            <MenuCheckItem key={key} checked={key === value} onSelect={() => onChange(key)} leading={<Icon icon={Target02Icon} size={13} className="!text-brand" />}>
              {labelOf(key, goals)}
            </MenuCheckItem>
          ))}
        </>
      ) : null}
    </Menu>
  );
}
