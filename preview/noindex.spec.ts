import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, expect, test } from "vitest";

import { sendNoindex } from "./noindex.js";

let server: Server | undefined;

afterEach(() => new Promise<void>((done) => (server ? server.close(() => done()) : done())));

async function headersOf(handler: Parameters<typeof createServer>[1]): Promise<Headers> {
  server = createServer(handler);
  await new Promise<void>((done) => server!.listen(0, "127.0.0.1", done));
  const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
  await response.text();
  return response.headers;
}

test("every response of the process carries X-Robots-Tag: noindex, whatever headers it writes", async () => {
  const undo = sendNoindex();
  try {
    const headers = await headersOf((_request, response) => {
      response.writeHead(200, ["content-type", "text/html"]);
      response.end("<p>preview</p>");
    });
    expect([headers.get("x-robots-tag"), headers.get("content-type")]).toEqual(["noindex", "text/html"]);
  } finally {
    undo();
  }
});

test("without preview mode nothing is added", async () => {
  const headers = await headersOf((_request, response) => response.end("ok"));
  expect(headers.get("x-robots-tag")).toBeNull();
});
