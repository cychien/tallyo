import { Fragment, type ReactNode } from "react";

import { cx } from "../../lib/cx.js";
import { CODE } from "./feedback.js";

export interface TagToken {
  readonly kind: "punct" | "tag" | "attr" | "value" | "text";
  readonly text: string;
  /** The value of an attribute named in `emphasize`, such as a site's key. */
  readonly key?: boolean;
}

const ELEMENT = /^<([a-z][\w-]*)((?:\s+[^\s=>]+(?:="[^"]*")?)*)\s*>([\s\S]*)<\/\1>$/i;
const ATTRIBUTE = /\s+([^\s=>]+)(?:="([^"]*)")?/g;

/**
 * One HTML element (a script tag to paste) as highlighted lines: each attribute named in
 * `breakBefore` starts a new line, indented by `indent`. Anything else comes back as plain text.
 */
export function tagLines(
  html: string,
  { breakBefore = [], emphasize = [], indent = "  " }: { readonly breakBefore?: readonly string[] | undefined; readonly emphasize?: readonly string[] | undefined; readonly indent?: string | undefined } = {},
): TagToken[][] {
  const match = ELEMENT.exec(html.trim());
  if (!match) return [[{ kind: "text", text: html }]];
  const [, name, attributes = "", body = ""] = match;
  const lines: TagToken[][] = [[{ kind: "punct", text: "<" }, { kind: "tag", text: name! }]];
  for (const [, attr, value] of attributes.matchAll(ATTRIBUTE)) {
    if (breakBefore.includes(attr!)) lines.push([{ kind: "text", text: indent }]);
    else lines.at(-1)!.push({ kind: "text", text: " " });
    const line = lines.at(-1)!;
    line.push({ kind: "attr", text: attr! });
    if (value !== undefined) line.push({ kind: "punct", text: "=" }, { kind: "value", text: '"' }, { kind: "value", text: value, key: emphasize.includes(attr!) }, { kind: "value", text: '"' });
  }
  lines.at(-1)!.push({ kind: "punct", text: ">" }, ...(body ? [{ kind: "text" as const, text: body }] : []), { kind: "punct", text: "</" }, { kind: "tag", text: name! }, { kind: "punct", text: ">" });
  return lines;
}

const COLORS: Readonly<Record<TagToken["kind"], string | undefined>> = { punct: CODE.punct, tag: CODE.tag, attr: CODE.attr, value: undefined, text: undefined };

export function TagTokens({ tokens }: { readonly tokens: readonly TagToken[] }) {
  return (
    <>
      {tokens.map((token, i) => (
        <span key={i} className={cx(COLORS[token.kind], token.key && "-mx-[3px] rounded-[4px] bg-[#fbf3e6] px-[3px] py-px")}>
          {token.text}
        </span>
      ))}
    </>
  );
}

/** Highlighted lines for a `<pre>`: `<pre><Snippet html={...} /></pre>`. */
export function Snippet({ html, breakBefore, emphasize }: { readonly html: string; readonly breakBefore?: readonly string[] | undefined; readonly emphasize?: readonly string[] | undefined }): ReactNode {
  const lines = tagLines(html, { breakBefore, emphasize });
  return lines.map((tokens, i) => (
    <Fragment key={i}>
      {i > 0 ? "\n" : null}
      <TagTokens tokens={tokens} />
    </Fragment>
  ));
}
