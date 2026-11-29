import { useActionQuery } from "@parlor/client/react";
import { keepPreviousData } from "@tanstack/react-query";
import { useEffect, useState } from "react";

const CODE = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;

/** A fresh short code, from an alphabet without look-alikes (no l, o, 0, 1). */
export function randomCode(): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => alphabet[byte % alphabet.length]).join("");
}

/** What precedes a short link's code as shown: `go.brand.com/`, `tallyo.link/senshop/`. */
export function shortPrefix(base: string): string {
  return `${base.replace(/^https?:\/\//, "")}/`;
}

/** A short URL without its code: where it lives. */
export function baseOf(shortUrl: string): string {
  return shortUrl.slice(0, shortUrl.lastIndexOf("/"));
}

export interface CodeCheck {
  readonly valid: boolean;
  /** Whether the code as typed is free, once the check for it answered; undefined while unknown. */
  readonly available: boolean | undefined;
}

/** Whether `code` is a well-formed code free on the site, asked 250 ms after typing stops. */
export function useCodeCheck(siteId: string, code: string, enabled = true): CodeCheck {
  const [checked, setChecked] = useState(code);
  useEffect(() => {
    const timer = setTimeout(() => setChecked(code), 250);
    return () => clearTimeout(timer);
  }, [code]);
  const valid = CODE.test(code);
  const answer = useActionQuery("checkLinkCode", { siteId, code: checked }, { enabled: enabled && valid && checked === code, placeholderData: keepPreviousData });
  return { valid, available: checked === code ? answer.data?.available : undefined };
}
