import { DEFAULT_LOCALE, HTML_LANG, isChinese, type Locale } from "../i18n/index.js";

/**
 * Every email Tallyo sends, as content: a heading and blocks, rendered once to HTML (D-style: white,
 * the head mark, one forest-green button) and to the plain-text part from the same content.
 */
export type Run = string | { readonly bold: string };

export type Block =
  | { readonly paragraph: readonly Run[] }
  | { readonly code: string }
  | { readonly facts: readonly (readonly [label: string, value: string])[] }
  | { readonly highlight: Highlight }
  | { readonly button: string; readonly href: string };

/** A dark panel with one big figure, a bar per day and a few stats: what Tallyo did for them. */
export interface Highlight {
  readonly title: string;
  readonly lead: readonly Run[];
  readonly figure: string;
  readonly caption: string;
  /** Heights from 0 to 1, oldest first. */
  readonly bars: readonly number[];
  /** The bar drawn in the accent color. */
  readonly accent: number;
  readonly axis: readonly [first: string, last: string];
  readonly stats: readonly (readonly [label: string, value: string])[];
}

export interface Email {
  /** The language it is written in; Traditional Chinese unless said. */
  readonly locale?: Locale;
  readonly subject: string;
  /** The inbox's preview line. */
  readonly preview: string;
  readonly heading: string;
  readonly blocks: readonly Block[];
}

export interface RenderedEmail {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

export const bold = (text: string): Run => ({ bold: text });
export const paragraph = (...runs: readonly Run[]): Block => ({ paragraph: runs });
export const button = (label: string, href: string): Block => ({ button: label, href });

export function renderEmail(email: Email, origin: string): RenderedEmail {
  return { subject: email.subject, text: renderText(email, origin), html: renderHtml(email, origin) };
}

function renderText(email: Email, origin: string): string {
  const colon = isChinese(email.locale ?? DEFAULT_LOCALE) ? "：" : ": ";
  const blocks = email.blocks.map((block) => {
    if ("paragraph" in block) return plain(block.paragraph);
    if ("code" in block) return block.code;
    if ("facts" in block) return block.facts.map(([label, value]) => `${label}${colon}${value}`).join("\n");
    if ("highlight" in block) {
      const { title, lead, figure, caption, stats } = block.highlight;
      return [title, plain(lead), `${figure} ${caption}`, ...stats.map(([label, value]) => `${label}${colon}${value}`)].join("\n");
    }
    return `${block.button}${colon}${block.href}`;
  });
  return `${[email.heading, ...blocks].join("\n\n")}\n\n--\nTallyo · ${origin}\n`;
}

function plain(runs: readonly Run[]): string {
  return runs.map((run) => (typeof run === "string" ? run : run.bold)).join("");
}

const CJK_FONTS: Readonly<Record<Locale, string>> = {
  "zh-TW": "'PingFang TC','Noto Sans TC','Microsoft JhengHei'",
  "zh-CN": "'PingFang SC','Noto Sans SC','Microsoft YaHei'",
  en: "'PingFang TC','Noto Sans TC','Microsoft JhengHei'",
};
const font = (locale: Locale) => `-apple-system,BlinkMacSystemFont,'Segoe UI',${CJK_FONTS[locale]},Helvetica,Arial,sans-serif`;
const MONO = `'SF Mono',ui-monospace,Menlo,Consolas,monospace`;
const INK = "#171717";
const BODY = "#262626";
const MUTED = "#737373";
const LINE = "#EAEAEA";
const BRAND = "#2F6B55";
const PANEL = "#121212";
const BAR = "#3A3A3A";
const ACCENT = "#6FBF98";
const BAR_HEIGHT = 72;

function renderHtml(email: Email, origin: string): string {
  const rows = email.blocks.map((block) => `<tr><td style="padding-top:${"button" in block ? 26 : "paragraph" in block ? 14 : 20}px">${renderBlock(block)}</td></tr>`).join("");
  const footer = `<a href="${escape(origin)}" style="color:${MUTED};text-decoration:underline">Tallyo</a> · ${escape(new URL(origin).host)}`;
  return `<!doctype html>
<html lang="${HTML_LANG[email.locale ?? DEFAULT_LOCALE]}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escape(email.subject)}</title>
</head>
<body style="margin:0;padding:0;background:#ffffff">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${escape(email.preview)}${"&#8199;&#65279;&#847;".repeat(40)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff">
<tr><td align="center" style="padding:40px 20px 48px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;font-family:${font(email.locale ?? DEFAULT_LOCALE)};font-size:15px;line-height:1.7;color:${BODY}">
<tr><td><img src="${escape(origin)}/brand/mark-192.png" width="32" height="32" alt="Tallyo" style="display:block;border:0;outline:none"></td></tr>
<tr><td style="padding-top:40px;font-size:17px;line-height:1.5;font-weight:700;color:${INK}">${escape(email.heading)}</td></tr>
${rows}
<tr><td style="padding-top:40px"><div style="border-top:1px solid ${LINE};height:0;line-height:0;font-size:0">&nbsp;</div></td></tr>
<tr><td style="padding-top:22px;font-size:13px;line-height:1.7;color:${MUTED}">${footer}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`;
}

function renderBlock(block: Block): string {
  if ("paragraph" in block) return `<p style="margin:0">${block.paragraph.map(renderRun).join("")}</p>`;
  if ("code" in block) {
    return `<div style="background:#F4F4F3;border-radius:10px;padding:18px 0;text-align:center;font-family:${MONO};font-size:30px;line-height:1.2;font-weight:600;letter-spacing:.3em;color:${INK}">${escape(block.code)}</div>`;
  }
  if ("facts" in block) {
    const rows = block.facts
      .map(
        ([label, value], index) =>
          `<tr><td valign="top" style="padding:11px 16px;${index > 0 ? `border-top:1px solid ${LINE};` : ""}color:${MUTED};white-space:nowrap">${escape(label)}</td><td align="right" style="padding:11px 16px;${index > 0 ? `border-top:1px solid ${LINE};` : ""}font-weight:600;color:${INK}">${escape(value)}</td></tr>`,
      )
      .join("");
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${LINE};border-radius:10px;border-collapse:separate;font-size:14px;line-height:1.6">${rows}</table>`;
  }
  if ("highlight" in block) return renderHighlight(block.highlight);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-radius:8px;background:${BRAND}"><a href="${escape(block.href)}" style="display:inline-block;padding:11px 20px;border-radius:8px;font-size:15px;line-height:1.4;font-weight:600;color:#ffffff;text-decoration:none">${escape(block.button)}</a></td></tr></table>`;
}

function renderHighlight(highlight: Highlight): string {
  const bars = highlight.bars
    .map((height, index) => {
      const px = Math.max(2, Math.round(height * BAR_HEIGHT));
      return `<td valign="bottom" style="padding:0 2px;height:${BAR_HEIGHT}px"><div style="height:${px}px;line-height:${px}px;font-size:0;background:${index === highlight.accent ? ACCENT : BAR};border-radius:2px 2px 0 0">&nbsp;</div></td>`;
    })
    .join("");
  const stats = highlight.stats
    .map(([label, value]) => `<td valign="top" style="padding:0 12px 0 0"><div style="font-size:12px;line-height:1.5;color:#9A9A9A">${escape(label)}</div><div style="padding-top:4px;font-size:16px;line-height:1.4;font-weight:600;color:#ffffff">${escape(value)}</div></td>`)
    .join("");
  const lead = highlight.lead.map((run) => (typeof run === "string" ? escape(run) : `<strong style="font-weight:600;color:#ffffff">${escape(run.bold)}</strong>`)).join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${PANEL};border-radius:12px"><tr><td style="padding:28px 26px 26px;color:#ffffff">
<div style="font-size:19px;line-height:1.4;font-weight:600;color:#ffffff">${escape(highlight.title)}</div>
<div style="padding-top:8px;font-size:14px;line-height:1.65;color:#D4D4D4">${lead}</div>
<div style="padding-top:22px;font-size:56px;line-height:1;font-weight:600;letter-spacing:-2px;color:#ffffff">${escape(highlight.figure)}</div>
<div style="padding-top:10px;font-size:13px;line-height:1.5;color:#9A9A9A">${escape(highlight.caption)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:22px;border-bottom:1px solid #2A2A2A"><tr>${bars}</tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:6px"><tr><td style="font-size:12px;color:#8A8A8A">${escape(highlight.axis[0])}</td><td align="right" style="font-size:12px;color:#8A8A8A">${escape(highlight.axis[1])}</td></tr></table>
${stats ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:22px"><tr>${stats}</tr></table>` : ""}
</td></tr></table>`;
}

function renderRun(run: Run): string {
  return typeof run === "string" ? escape(run) : `<strong style="font-weight:600;color:${INK}">${escape(run.bold)}</strong>`;
}

function escape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
