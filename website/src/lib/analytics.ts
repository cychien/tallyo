/** The site's own events, sent through the Tallyo script loaded in layouts/Base.astro; nothing is sent when it is blocked. */
type Properties = Readonly<Record<string, string | number | boolean>>;

declare global {
  interface Window {
    tallyo?: { track(event: string, properties?: Properties): void };
  }
}

export function track(event: string, properties?: Properties): void {
  window.tallyo?.track(event, properties);
}

/** `data-track="event"` names the event; each `data-track-<key>` becomes a property. */
function propertiesOf(element: HTMLElement): Properties {
  const properties: Record<string, string> = {};
  for (const [key, value] of Object.entries(element.dataset)) {
    if (key.length > "track".length && key.startsWith("track") && value !== undefined) properties[key.charAt(5).toLowerCase() + key.slice(6)] = value;
  }
  return properties;
}

/** Clicks on marked links and buttons, and submits of marked forms. */
export function trackMarkedActions(): void {
  const send = (element: HTMLElement | null) => {
    const event = element?.dataset["track"];
    if (element && event) track(event, propertiesOf(element));
  };
  document.addEventListener("click", (event) => send((event.target as Element | null)?.closest<HTMLElement>("a[data-track], button[data-track]") ?? null), true);
  document.addEventListener("submit", (event) => send(event.target as HTMLFormElement), true);
}

/** `section_view` once per page for each `data-section` block, once it fills 40% of the screen or half of it is in view. */
export function trackSectionViews(): void {
  const sections = document.querySelectorAll<HTMLElement>("[data-section]");
  if (sections.length === 0) return;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const seen = entry.intersectionRect.height >= Math.min(innerHeight * 0.4, entry.boundingClientRect.height * 0.5);
        if (!entry.isIntersecting || !seen) continue;
        const section = (entry.target as HTMLElement).dataset["section"];
        if (section) track("section_view", { section });
        observer.unobserve(entry.target);
      }
    },
    { threshold: Array.from({ length: 21 }, (_, step) => step / 20) },
  );
  for (const section of sections) observer.observe(section);
}
