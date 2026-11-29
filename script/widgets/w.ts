import { renderWidget, WIDGET_CSS, type WidgetLocale } from "../../embeds/render.js";
import { negotiateLocale } from "../../i18n/index.js";
import { EDGE_TTL_SECONDS, type WidgetPayload } from "../../embeds/types.js";

/**
 * The embed script (`t.gettallyo.com/w.js`, 分享與嵌入): every `<div data-tallyo="emb_...">` on the
 * page becomes its widget, drawn in a shadow root so the page's styles and the widget's do not
 * meet. Data comes from the collect Worker's `/w/<id>`, which answers from a cache shared by every
 * visitor, and refreshes as often as that cache does. The widget follows the page: dark behind a
 * dark background, Chinese for a Chinese reader. Elements added later (single-page apps) are found too.
 */

const ID = /^emb_[A-Za-z0-9]{6,32}$/;
const script = document.currentScript as HTMLScriptElement | null;
const ORIGIN = script?.src ? new URL(script.src).origin : "https://t.gettallyo.com";
const mounted = new WeakSet<Element>();

function locale(): WidgetLocale {
  return negotiateLocale(navigator.languages?.length ? navigator.languages : [navigator.language]);
}

/** Dark when the first opaque background behind the element is dark. */
function themeOf(element: Element): "light" | "dark" {
  for (let node: Element | null = element.parentElement; node; node = node.parentElement) {
    const match = /rgba?\(([^)]+)\)/.exec(getComputedStyle(node).backgroundColor);
    if (!match) continue;
    const [r, g, b, a = 1] = match[1]!.split(",").map((part) => Number.parseFloat(part));
    if (a < 0.5) continue;
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! < 128 ? "dark" : "light";
  }
  return "light";
}

/** The payload, or how long to wait before asking again: a minute when busy, five when the widget is gone. */
async function load(id: string): Promise<WidgetPayload | number> {
  const response = await fetch(`${ORIGIN}/w/${id}?path=${encodeURIComponent(location.pathname)}`, { credentials: "omit" });
  if (response.ok) return (await response.json()) as WidgetPayload;
  return response.status === 404 ? 5 * 60_000 : 60_000;
}

function mount(host: HTMLElement): void {
  const id = host.getAttribute("data-tallyo") ?? "";
  if (!ID.test(id) || mounted.has(host)) return;
  mounted.add(host);
  const root = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = WIDGET_CSS;
  const content = document.createElement("div");
  root.append(style, content);
  let last = "";
  const draw = async () => {
    const payload = await load(id).catch(() => 60_000);
    if (typeof payload !== "number") {
      const html = renderWidget(payload, {
        locale: locale(),
        theme: themeOf(host),
        markUrl: `${ORIGIN}/mark.png`,
        homeUrl: `https://gettallyo.com/?utm_source=embed&utm_medium=widget&utm_campaign=${encodeURIComponent(payload.site.domain)}`,
        now: new Date(),
        bare: true,
      });
      // Redraw only on change, so a feed animates a new item and nothing else flickers.
      if (html !== last) {
        content.innerHTML = html;
        last = html;
      }
      window.setTimeout(draw, Math.max(30, EDGE_TTL_SECONDS[payload.kind]) * 1000);
    } else {
      window.setTimeout(draw, payload);
    }
  };
  void draw();
}

function scan(): void {
  document.querySelectorAll<HTMLElement>("[data-tallyo]").forEach(mount);
}

scan();
new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
