import { subscribe, unsubscribe } from "node:diagnostics_channel";
import type { ServerResponse } from "node:http";

const REQUEST_START = "http.server.request.start";

/**
 * Marks every response of this Node process `X-Robots-Tag: noindex`: the app's, and the documents
 * and static files the node-server host answers without asking the app. A preview is public, so
 * no search engine may index it. Returns the undo.
 */
export function sendNoindex(): () => void {
  const mark = (message: unknown) => (message as { readonly response: ServerResponse }).response.setHeader("x-robots-tag", "noindex");
  subscribe(REQUEST_START, mark);
  return () => void unsubscribe(REQUEST_START, mark);
}
