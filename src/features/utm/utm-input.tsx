import { Autocomplete } from "../../components/ui/autocomplete.js";

/** A UTM value as it is typed: lowercase, spaces as `_`, so `Winter Sale` and `winter_sale` never become two values. */
export function typedUtmValue(text: string): string {
  return text.toLowerCase().replace(/^\s+/, "").replace(/\s/g, "_");
}

/** One UTM field: free text, with the values the site's links already use offered as it is typed. */
export function UtmInput({
  id,
  value,
  onChange,
  values,
  label,
  placeholder,
  invalid,
}: {
  readonly id?: string | undefined;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** The values in use, most used first. */
  readonly values: readonly string[];
  readonly label: string;
  readonly placeholder?: string | undefined;
  readonly invalid?: boolean | undefined;
}) {
  return (
    <Autocomplete
      id={id}
      value={value}
      onChange={(next) => onChange(typedUtmValue(next))}
      items={values.map((item) => ({ value: item }))}
      label={label}
      placeholder={placeholder}
      invalid={invalid}
    />
  );
}
