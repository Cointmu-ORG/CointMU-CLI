import { createHash, X509Certificate } from "crypto";
import { request } from "http";
import { isIP } from "net";
import { connect, type TLSSocket } from "tls";

/**
 * GET over TLS that trusts one public key and nothing else: no system CAs, no
 * hostname rules. The telemetry proxy serving the feed has a self-signed
 * certificate, so its key's SPKI hash (the desktop's TELEMETRY_PINS) is the
 * whole trust decision. It is checked after the handshake and before a byte
 * of the request is written.
 */

const HTTPS_PORT = 443;
const HTTP_OK = 200;

export class PinnedFetchError extends Error {
  constructor(url: string, detail: string, options?: ErrorOptions) {
    super(`announcement fetch from ${url} failed: ${detail}`, options);
    this.name = "PinnedFetchError";
  }
}

export interface PinnedFetchOptions {
  /** base64 SHA-256 of the server key's DER SubjectPublicKeyInfo. */
  readonly pin: string;
  /** For the whole exchange: connect, handshake, request and body. */
  readonly timeoutMs: number;
  readonly maxBytes: number;
}

/**
 * The SPKI pin of the peer's key. Node's `cert.pubkey` is the raw EC point for
 * an EC key, not the SPKI, so the key is exported from the certificate.
 * @param socket - A socket whose handshake finished.
 * @returns base64 SHA-256 of its DER SubjectPublicKeyInfo.
 */
function peerPin(socket: TLSSocket): string {
  const { publicKey } = new X509Certificate(socket.getPeerCertificate().raw);
  const spki = publicKey.export({ type: "spki", format: "der" });
  return createHash("sha256").update(spki).digest("base64");
}

function readJson(
  socket: TLSSocket,
  url: URL,
  maxBytes: number,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        createConnection: () => socket,
        host: url.hostname,
        path: url.pathname + url.search,
        headers: { accept: "application/json", host: url.host },
      },
      (res) => {
        if (res.statusCode !== HTTP_OK) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            // Settled before destroy: the response still emits "end" after it.
            reject(new Error(`body over ${maxBytes} bytes`));
            req.destroy();
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
          } catch (error) {
            reject(new Error("body is not JSON", { cause: error }));
          }
        });
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.end();
  });
}

function openSocket(url: URL): TLSSocket {
  return connect({
    host: url.hostname,
    port: Number(url.port) || HTTPS_PORT,
    // SNI carries names only; an IP host sends none.
    servername: isIP(url.hostname) ? undefined : url.hostname,
    // The CA check is replaced, not skipped: checkPin decides.
    rejectUnauthorized: false,
  });
}

function checkPin(socket: TLSSocket, pin: string): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.once("error", reject);
    socket.once("secureConnect", () => {
      try {
        if (peerPin(socket) === pin) resolve();
        else reject(new Error("server key does not match the pin"));
      } catch (error) {
        reject(
          new Error("server sent no readable certificate", { cause: error }),
        );
      }
    });
  });
}

/**
 * @param feedUrl - An https URL.
 * @param options - Pin, timeout and body size cap.
 * @returns The parsed JSON body of a 200 response.
 * @throws {PinnedFetchError} On a non-https URL, a key that does not match the
 *   pin, a connection error, a timeout, a non-200 status, an oversized body
 *   or a body that is not JSON.
 */
export async function fetchPinnedJson(
  feedUrl: string,
  options: PinnedFetchOptions,
): Promise<unknown> {
  const url = URL.parse(feedUrl);
  if (url?.protocol !== "https:") {
    throw new PinnedFetchError(feedUrl, "not an https URL");
  }
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error(`timed out after ${options.timeoutMs} ms`)),
      options.timeoutMs,
    );
  });
  const socket = openSocket(url);
  const exchange = checkPin(socket, options.pin).then(() =>
    readJson(socket, url, options.maxBytes),
  );
  try {
    return await Promise.race([exchange, timeout]);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new PinnedFetchError(feedUrl, detail, { cause: error });
  } finally {
    clearTimeout(timer);
    // Also ends a connect still pending at the timeout (an unreachable host).
    socket.destroy();
  }
}
