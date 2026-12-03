import { createHash, X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type Server, type ServerResponse } from "node:https";
import type { AddressInfo } from "node:net";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  fetchPinnedJson,
  PinnedFetchError,
} from "../../../src/utils/announcements/pinnedFetch";
import { FEED_CA } from "../../../src/utils/announcements/source";

// A self-signed certificate made for these tests only (SAN IP:127.0.0.1),
// standing in for the telemetry proxy's.
const TLS_DIR = path.join(__dirname, "../../fixtures/tls");
const CERT = readFileSync(path.join(TLS_DIR, "feed-test.crt"));
const KEY = readFileSync(path.join(TLS_DIR, "feed-test.key"));
const PIN = createHash("sha256")
  .update(
    new X509Certificate(CERT).publicKey.export({ type: "spki", format: "der" }),
  )
  .digest("base64");
const OTHER_PIN = "RSQDQXCHCJcgQL+738dQJLMflrg0OMKZpGSmFpFkH+A=";
const OPTIONS = {
  ca: CERT.toString("utf8"),
  pin: PIN,
  timeoutMs: 2_000,
  maxBytes: 1_024,
};
const SLOW_TIMEOUT_MS = 200;
const BODY = { payload: "{}", signature: "0x00" };

let server: Server | undefined;
let requests: string[];

afterEach(async () => {
  server?.closeAllConnections();
  await new Promise((resolve) => server?.close(resolve) ?? resolve(undefined));
  server = undefined;
});

/** Serves `respond` over TLS on 127.0.0.1 and returns the feed URL. */
async function serve(respond: (res: ServerResponse) => void): Promise<string> {
  requests = [];
  server = createServer({ cert: CERT, key: KEY }, (req, res) => {
    requests.push(`${req.method} ${req.url} host=${req.headers.host}`);
    respond(res);
  });
  await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return `https://127.0.0.1:${port}/v1/announcements`;
}

function json(status: number, body: unknown) {
  return (res: ServerResponse) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
}

async function failure(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => expect.fail("the fetch succeeded"),
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(PinnedFetchError);
  return (error as Error).message;
}

describe("fetchPinnedJson", () => {
  it("returns the JSON body from a server whose key matches the pin", async () => {
    const url = await serve(json(200, BODY));

    await expect(fetchPinnedJson(url, OPTIONS)).resolves.toEqual(BODY);
    expect(requests).toEqual([
      `GET /v1/announcements host=${new URL(url).host}`,
    ]);
  });

  it("sends no request to a server whose key does not match the pin", async () => {
    const url = await serve(json(200, BODY));

    expect(
      await failure(fetchPinnedJson(url, { ...OPTIONS, pin: OTHER_PIN })),
    ).toMatch(/pin/);
    expect(requests).toEqual([]);
  });

  it("sends no request to a server whose certificate is not the trust anchor", async () => {
    const url = await serve(json(200, BODY));

    expect(
      await failure(fetchPinnedJson(url, { ...OPTIONS, ca: FEED_CA })),
    ).toMatch(/self-signed certificate/);
    expect(requests).toEqual([]);
  });

  it("sends no request to a host the certificate was not issued for", async () => {
    const url = (await serve(json(200, BODY))).replace(
      "127.0.0.1",
      "localhost",
    );

    expect(await failure(fetchPinnedJson(url, OPTIONS))).toMatch(
      /does not match certificate's altnames/,
    );
    expect(requests).toEqual([]);
  });

  it("refuses a plain http URL", async () => {
    expect(
      await failure(
        fetchPinnedJson("http://127.0.0.1:1/v1/announcements", OPTIONS),
      ),
    ).toMatch(/https/);
  });

  it("fails on a status other than 200", async () => {
    const url = await serve(json(502, { error: "bad gateway" }));
    expect(await failure(fetchPinnedJson(url, OPTIONS))).toMatch(/502/);
  });

  it("fails on a body larger than maxBytes", async () => {
    const url = await serve(json(200, { padding: "x".repeat(2_000) }));
    expect(await failure(fetchPinnedJson(url, OPTIONS))).toMatch(/1024 bytes/);
  });

  it("fails on a body that is not JSON", async () => {
    const url = await serve((res) => res.end("<html>"));
    expect(await failure(fetchPinnedJson(url, OPTIONS))).toMatch(/JSON/);
  });

  it("gives up after timeoutMs when the server never answers", async () => {
    const url = await serve(() => {});
    const started = Date.now();

    expect(
      await failure(
        fetchPinnedJson(url, { ...OPTIONS, timeoutMs: SLOW_TIMEOUT_MS }),
      ),
    ).toMatch(/timed out/);
    expect(Date.now() - started).toBeLessThan(OPTIONS.timeoutMs);
  });

  it("fails when nothing listens on the port", async () => {
    const url = await serve(json(200, BODY));
    server?.close();
    server = undefined;

    expect(await failure(fetchPinnedJson(url, OPTIONS))).toMatch(
      /ECONNREFUSED/,
    );
  });
});
