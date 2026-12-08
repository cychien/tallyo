const MAX_LENGTH = 2048;
const PROBE_ORIGIN = "http://preview.invalid";

/**
 * Where the preview sign-in may send the reviewer: a canonical path on this origin, or `/` when
 * none is given. Undefined for anything else, so no link can turn the route into an open
 * redirect: no scheme or host, no `//` in the path, no backslash, no control characters, no encoded slash,
 * backslash, dot or control character, and no `.` or `..` segment.
 */
export function sameOriginPath(next: string | null): string | undefined {
  if (next === null || next === "") return "/";
  if (next.length > MAX_LENGTH || !next.startsWith("/")) return undefined;
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return undefined;
  if (/%(?![0-9a-f]{2})|%(2f|5c|2e|[01][0-9a-f]|7f)/i.test(next)) return undefined;
  const path = next.split(/[?#]/, 1)[0]!;
  if (path.includes("//") || path.split("/").some((segment) => segment === "." || segment === "..")) return undefined;
  let url: URL;
  try {
    url = new URL(next, PROBE_ORIGIN);
  } catch {
    return undefined;
  }
  if (url.origin !== PROBE_ORIGIN) return undefined;
  const canonical = `${url.pathname}${url.search}${url.hash}`;
  return canonical === next ? next : undefined;
}
