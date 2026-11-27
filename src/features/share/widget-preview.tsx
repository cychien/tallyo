import { useEffect, useRef } from "react";

import { renderWidget, WIDGET_CSS, type WidgetLocale } from "../../../embeds/render.js";
import type { WidgetPayload } from "../../../embeds/types.js";
import { locale } from "../../i18n/index.js";

const MARK_URL = "/brand/mark-192.png";

/**
 * A widget exactly as the embed script draws it on a site: the same renderer and styles, in a
 * shadow root so the app's styles do not reach it.
 */
export function WidgetPreview({ payload, theme = "light" }: { readonly payload: WidgetPayload; readonly theme?: "light" | "dark" }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const root = element.shadowRoot ?? element.attachShadow({ mode: "open" });
    const html = renderWidget(payload, {
      locale: locale as WidgetLocale,
      theme,
      markUrl: MARK_URL,
      homeUrl: "https://gettallyo.com/",
      now: new Date(),
    });
    root.innerHTML = `<style>${WIDGET_CSS}</style>${html}`;
  }, [payload, theme]);
  return <div ref={host} className="max-w-full" />;
}
