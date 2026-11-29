import type { Locale } from "../../i18n/index.js";

const WEBSITE_ID = "42deecc9-03e4-441e-9503-5bdd3337f462";
const CRISP_LOCALES: Readonly<Record<Locale, string>> = { "zh-TW": "zh-tw", "zh-CN": "zh", en: "en" };

type CrispCommand = readonly unknown[];

declare global {
  interface Window {
    $crisp?: CrispCommand[];
    CRISP_WEBSITE_ID?: string;
    CRISP_RUNTIME_CONFIG?: { locale: string };
  }
}

export interface CrispVisitor {
  readonly email: string;
  readonly name: string | null;
}

/** Loads Crisp once per page; commands pushed before its script arrives run when it does. */
export function loadCrisp(locale: Locale): CrispCommand[] {
  if (window.$crisp) return window.$crisp;
  const queue: CrispCommand[] = [];
  window.$crisp = queue;
  window.CRISP_WEBSITE_ID = WEBSITE_ID;
  window.CRISP_RUNTIME_CONFIG = { locale: CRISP_LOCALES[locale] };
  const script = document.createElement("script");
  script.src = "https://client.crisp.chat/l.js";
  script.async = true;
  document.head.appendChild(script);
  return queue;
}

/** Loads Crisp on first use and opens the chat; the bubble shows only while a conversation is open or a reply arrives. */
export function openSupportChat(locale: Locale, visitor: CrispVisitor | null): void {
  const firstUse = !window.$crisp;
  const crisp = loadCrisp(locale);
  if (firstUse) {
    const hide = () => window.$crisp?.push(["do", "chat:hide"]);
    const show = () => window.$crisp?.push(["do", "chat:show"]);
    crisp.push(["on", "chat:closed", hide]);
    crisp.push(["on", "message:received", show]);
  }
  if (visitor) {
    crisp.push(["set", "user:email", [visitor.email]]);
    if (visitor.name) crisp.push(["set", "user:nickname", [visitor.name]]);
  }
  crisp.push(["do", "chat:show"]);
  crisp.push(["do", "chat:open"]);
}
