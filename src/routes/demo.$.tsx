import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * Never rendered: the demo runs under the `/demo` basepath (main.tsx), which strips this prefix
 * before routing. Declaring the path makes Parlor's Worker answer `/demo/*` documents itself, as it
 * does every page, instead of waking the server for an unknown path on every demo load.
 */
export const Route = createFileRoute("/demo/$")({
  staticData: { description: "The public demo's address; the demo itself runs the site pages under it." },
  beforeLoad: () => {
    throw redirect({ to: "/", replace: true });
  },
});
