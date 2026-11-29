import { ArrowDown01Icon, Target02Icon } from "@hugeicons/core-free-icons";

import type { MetricKey } from "../../../analytics/index.js";
import { Icon } from "../../components/icon.js";
import { CHIP_TRIGGER } from "../../components/ui/select.js";
import { Menu, MenuCheckItem, MenuLabel, MenuSeparator } from "../../components/ui/overlay.js";
import { messages } from "../../i18n/index.js";

const m = messages({ "zh-TW": { metric: "指標", goals: "目標" }, "zh-CN": { metric: "指标", goals: "目标" }, en: { metric: "Metric", goals: "Goals" } });

export interface MetricChoice {
  readonly key: MetricKey;
  readonly label: string;
}

/** The small in-card picker for a card's metric: built-in metrics, then goals with a target icon. */
export function MetricPicker({
  value,
  onChange,
  metrics,
  goals = [],
  label = m("metric"),
}: {
  readonly value: MetricKey;
  readonly onChange: (metric: MetricKey) => void;
  readonly metrics: readonly MetricChoice[];
  readonly goals?: readonly MetricChoice[];
  readonly label?: string;
}) {
  const selected = [...metrics, ...goals].find((choice) => choice.key === value);
  return (
    <Menu
      label={label}
      align="end"
      width={188}
      triggerClassName={CHIP_TRIGGER}
      trigger={
        <>
          {selected?.label ?? label}
          <Icon icon={ArrowDown01Icon} size={13} className="text-faint" />
        </>
      }
    >
      <MenuLabel>{m("metric")}</MenuLabel>
      {metrics.map((choice) => (
        <MenuCheckItem key={choice.key} checked={choice.key === value} onSelect={() => onChange(choice.key)}>
          {choice.label}
        </MenuCheckItem>
      ))}
      {goals.length > 0 ? (
        <>
          <MenuSeparator />
          <MenuLabel>{m("goals")}</MenuLabel>
          {goals.map((choice) => (
            <MenuCheckItem key={choice.key} checked={choice.key === value} onSelect={() => onChange(choice.key)} leading={<Icon icon={Target02Icon} size={13} className="!text-brand" />}>
              {choice.label}
            </MenuCheckItem>
          ))}
        </>
      ) : null}
    </Menu>
  );
}
