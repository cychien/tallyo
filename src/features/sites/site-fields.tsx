import { useMemo, useState } from "react";

import { Field, Input } from "../../components/ui/field.js";
import { Select } from "../../components/ui/select.js";
import { messages } from "../../i18n/index.js";
import { browserTimezone, CURRENCIES, CURRENCY_NAMES, defaultCurrency, timezoneOptions } from "../../lib/site-options.js";
import type { Currency } from "../../../ingest/index.js";

const m = messages({
  "zh-TW": {
    domainMissing: "請輸入網站的網域，例如 shop.example.com",
    name: "網站名稱",
    namePlaceholder: "例如：好物生活官網",
    domain: "網域",
    timezone: "時區",
    currency: "幣別",
    hint: "報表以這個時區切分每一天，營收換算成這個幣別。",
  },
  "zh-CN": {
    domainMissing: "请输入网站的域名，例如 shop.example.com",
    name: "网站名称",
    namePlaceholder: "例如：好物生活官网",
    domain: "域名",
    timezone: "时区",
    currency: "币种",
    hint: "报表按这个时区划分每一天，收入会换算成这个币种。",
  },
  en: {
    domainMissing: "Enter the site's domain, e.g. shop.example.com",
    name: "Site name",
    namePlaceholder: "e.g. Goodthings Store",
    domain: "Domain",
    timezone: "Timezone",
    currency: "Currency",
    hint: "Reports split days in this timezone and convert revenue to this currency.",
  },
});

/** What people paste: "https://shop.example.com/path" becomes "shop.example.com". */
function hostnameOf(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/\.$/, "");
}

const HOSTNAME = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

export interface SiteInput {
  readonly name: string;
  readonly domain: string;
  readonly timezone: string;
  readonly currency: Currency;
}

/** A new site's fields: name, domain, timezone (the browser's) and reporting currency (that zone's). */
export function useSiteDraft(initial: { readonly domain?: string | undefined } = {}) {
  const [name, setName] = useState("");
  const [domain, setDomain] = useState(() => (initial.domain ? hostnameOf(initial.domain) : ""));
  const [timezone, setTimezone] = useState(browserTimezone);
  const [currency, setCurrency] = useState<Currency>(() => defaultCurrency(timezone));
  const [domainError, setDomainError] = useState<string | null>(null);
  return {
    name,
    setName,
    domain,
    setDomain,
    timezone,
    setTimezone,
    currency,
    setCurrency,
    domainError,
    setDomainError,
    filled: name.trim() !== "" && domain.trim() !== "",
    /** The input to create, or null after showing why the domain is not one. */
    validate(): SiteInput | null {
      const hostname = hostnameOf(domain);
      if (!HOSTNAME.test(hostname)) {
        setDomainError(m("domainMissing"));
        return null;
      }
      return { name: name.trim(), domain: hostname, timezone, currency };
    },
  };
}

export type SiteDraft = ReturnType<typeof useSiteDraft>;

export function SiteFields({ draft, size = "md", autoFocus = false }: { readonly draft: SiteDraft; readonly size?: "md" | "lg"; readonly autoFocus?: boolean }) {
  const zones = useMemo(() => timezoneOptions(draft.timezone), [draft.timezone]);
  const selectSize = size === "lg" ? "h-10 px-[13px] !text-14" : "h-9 px-3 !text-13";
  return (
    <div className="grid gap-4">
      <Field label={m("name")} htmlFor="site-name">
        <Input id="site-name" size={size} value={draft.name} onChange={(event) => draft.setName(event.target.value)} placeholder={m("namePlaceholder")} maxLength={80} required autoFocus={autoFocus} />
      </Field>
      <Field label={m("domain")} htmlFor="site-domain" error={draft.domainError}>
        <Input
          id="site-domain"
          size={size}
          prefix="https://"
          value={draft.domain}
          onChange={(event) => {
            draft.setDomain(event.target.value.replace(/^\s*[a-z]+:\/\//i, ""));
            draft.setDomainError(null);
          }}
          onBlur={(event) => draft.setDomain(hostnameOf(event.currentTarget.value))}
          placeholder="example.com"
          inputMode="url"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={draft.domainError ? true : undefined}
          required
        />
      </Field>
      <div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={m("timezone")}>
            <Select
              label={m("timezone")}
              value={draft.timezone}
              onChange={draft.setTimezone}
              options={zones.map((zone) => ({ value: zone.value, label: zone.city, hint: zone.offset }))}
              renderValue={(option) => (
                <>
                  <span className="mr-1.5 text-12.5 text-mute-2">{option?.hint}</span>
                  {option?.label}
                </>
              )}
              className={selectSize}
            />
          </Field>
          <Field label={m("currency")}>
            <Select
              label={m("currency")}
              value={draft.currency}
              onChange={draft.setCurrency}
              options={CURRENCIES.map((code) => ({ value: code, label: CURRENCY_NAMES[code], hint: code }))}
              renderValue={(option) => (
                <>
                  <span className="mr-1.5 text-12.5 text-mute-2">{option?.hint}</span>
                  {option?.label}
                </>
              )}
              className={selectSize}
            />
          </Field>
        </div>
        <p className="mt-2 text-12.5 leading-normal text-mute-2">{m("hint")}</p>
      </div>
    </div>
  );
}
