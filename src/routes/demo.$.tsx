import { PresentationBarChart02Icon } from "@hugeicons/core-free-icons";
import { createFileRoute, redirect } from "@tanstack/react-router";

import { ButtonLink } from "../components/ui/button.js";
import { EmptyState } from "../components/ui/feedback.js";
import { messages } from "../i18n/index.js";
import { PREVIEW, previewOff } from "../lib/preview.js";

const m = messages({ "zh-TW": { home: "回到 Tallyo" }, "zh-CN": { home: "返回 Tallyo" }, en: { home: "Back to Tallyo" } });

/**
 * Never rendered outside a preview: the demo runs under the `/demo` basepath (main.tsx), which strips
 * this prefix before routing. Declaring the path makes Parlor's Worker answer `/demo/*` documents itself,
 * as it does every page, instead of waking the server for an unknown path on every demo load. A preview
 * has no demo (src/demo.ts), so there it says so.
 */
export const Route = createFileRoute("/demo/$")({
  staticData: { description: "The public demo's address; the demo itself runs the site pages under it." },
  beforeLoad: () => {
    if (!PREVIEW) throw redirect({ to: "/", replace: true });
  },
  component: DemoOffInPreview,
});

function DemoOffInPreview() {
  return (
    <main className="grid min-h-dvh place-items-center px-6">
      <EmptyState
        icon={PresentationBarChart02Icon}
        title={previewOff("demo")}
        action={
          <ButtonLink to="/" variant="secondary">
            {m("home")}
          </ButtonLink>
        }
      />
    </main>
  );
}
