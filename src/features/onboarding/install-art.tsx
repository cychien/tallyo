import { PlusIcon } from "@hugeicons/core-free-icons";

import { HTML_LANG } from "../../../i18n/index.js";
import { Mark, Wordmark } from "../../components/brand.js";
import { Icon } from "../../components/icon.js";
import { initialOf } from "../../components/ui/avatar.js";
import { type TagToken, TagTokens, tagLines } from "../../components/ui/snippet.js";
import { locale, messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { ArtStage, Glass, GridArt } from "./art.js";

const m = messages({
  "zh-TW": { pasteHere: "貼在這裡", visitor: "訪客", realtime: "每一次造訪都會即時送到 Tallyo" },
  "zh-CN": { pasteHere: "粘贴到这里", visitor: "访客", realtime: "每一次访问都会实时发送到 Tallyo" },
  en: { pasteHere: "Paste here", visitor: "Visitor", realtime: "Every visit reaches Tallyo in real time" },
});

const t = (kind: TagToken["kind"], text: string): TagToken => ({ kind, text });
const open = (name: string, ...attrs: TagToken[]): TagToken[] => [t("punct", "<"), t("tag", name), ...attrs, t("punct", ">")];

/** Where the snippet goes in a page's HTML, and the visits it then sends to Tallyo. */
export function InstallArt({ siteName, domain, snippet }: { readonly siteName: string; readonly domain: string; readonly snippet: string }) {
  const [scriptOpen = [], scriptRest = []] = tagLines(snippet, { breakBefore: ["data-site"], indent: "      " });
  const lines: { readonly tokens: TagToken[]; readonly look?: "dim" | "add" }[] = [
    { tokens: [t("punct", "<!"), t("tag", "doctype"), t("text", " html"), t("punct", ">")], look: "dim" },
    { tokens: open("html", t("text", " "), t("attr", "lang"), t("punct", "="), t("text", `"${HTML_LANG[locale]}"`)), look: "dim" },
    { tokens: open("head") },
    { tokens: [t("text", "  "), ...open("meta", t("text", " "), t("attr", "charset"), t("punct", "="), t("text", '"utf-8"'))], look: "dim" },
    { tokens: [t("text", "  "), ...open("title"), t("text", siteName), t("punct", "</"), t("tag", "title"), t("punct", ">")], look: "dim" },
    { tokens: [t("text", "  "), ...scriptOpen], look: "add" },
    { tokens: [t("text", "  "), ...scriptRest], look: "add" },
    { tokens: [t("punct", "</"), t("tag", "head"), t("punct", ">")] },
    { tokens: open("body"), look: "dim" },
  ];
  return (
    <GridArt>
      <ArtStage width={520}>
        <Glass>
          <div className="overflow-hidden rounded-dialog bg-white shadow-[0_0_0_1px_rgb(28_27_25/0.06)]">
            <div className="flex h-9 items-center gap-1.5 border-b border-line-2 bg-sunk px-3.5">
              {[0, 1, 2].map((dot) => (
                <i key={dot} className="size-[9px] rounded-full bg-[#e6e2da]" />
              ))}
              <span className="ml-2 truncate text-11.5 text-mute">{domain} · index.html</span>
            </div>
            <div className="relative overflow-hidden pt-3 pb-3.5 font-mono text-12 leading-6">
              {lines.map(({ tokens, look }, i) => (
                <div
                  key={i}
                  className={cx("grid grid-cols-[40px_1fr] whitespace-pre text-ink-2", look === "dim" && "text-faint", look === "add" && "bg-brand-soft shadow-[inset_3px_0_0_var(--color-brand)]")}
                >
                  <b className={cx("pr-4 text-right font-normal", look === "add" ? "text-brand" : "text-ghost")}>{i + 1}</b>
                  <span className={cx(look === "dim" && "[&_span]:!text-faint")}>
                    <TagTokens tokens={tokens} />
                  </span>
                </div>
              ))}
              <span className="absolute top-[157px] right-3.5 flex h-[22px] items-center gap-[5px] rounded-full bg-brand px-[9px] font-sans text-11 font-medium text-white shadow-[0_4px_10px_-4px_rgb(47_107_85/0.6)]">
                <Icon icon={PlusIcon} size={11} strokeWidth={2.6} />
                {m("pasteHere")}
              </span>
            </div>
          </div>
        </Glass>
        <div className="mt-[18px] flex items-center gap-3 px-1.5">
          <Glass className="!rounded-dialog !p-[5px]">
            <div className="flex items-center gap-2 rounded-[11px] bg-white py-[7px] pr-3 pl-[7px] text-12.5 font-medium whitespace-nowrap shadow-[0_0_0_1px_rgb(28_27_25/0.06)]">
              <span className="grid size-6 place-items-center rounded-[7px] bg-tone-green-bg text-11 text-tone-green-fg">{initialOf(siteName)}</span>
              {m("visitor")}
              <small className="max-w-[160px] truncate text-11 font-normal text-mute-2">{domain}</small>
            </div>
          </Glass>
          <div className="relative h-0.5 flex-1 [clip-path:inset(-4px_0)] bg-[repeating-linear-gradient(90deg,#c9c1b3_0_4px,transparent_4px_8px)]">
            <i className="absolute -top-px left-0 h-[3px] w-10 animate-wire rounded-[2px] bg-[linear-gradient(90deg,rgb(47_107_85/0),var(--color-brand))]" />
          </div>
          <Glass className="!rounded-dialog !p-[5px]">
            <div className="flex items-center gap-[7px] rounded-[11px] bg-white py-[7px] pr-3 pl-[7px] shadow-[0_0_0_1px_rgb(28_27_25/0.06)]">
              <Mark className="size-6" />
              <Wordmark className="h-[19px]" />
            </div>
          </Glass>
        </div>
        <p className="mt-2.5 text-center text-12 text-mute-2">{m("realtime")}</p>
      </ArtStage>
    </GridArt>
  );
}
