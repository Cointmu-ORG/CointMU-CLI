import { createHash, X509Certificate } from "crypto";
import { request } from "https";
import { checkServerIdentity, type PeerCertificate } from "tls";

/**
 * GET over TLS that trusts one certificate and one key, nothing else. The
 * telemetry proxy serving the feed has a self-signed certificate: it is the
 * only trust anchor (`ca`, so no system CA is trusted), TLS verification and
 * the hostname check stay on, and the key's SPKI hash (the desktop's
 * TELEMETRY_PINS) must match too. A server that fails any check gets no
 * request.
 */

const HTTP_OK = 200;

export class PinnedFetchError extends Error {
  constructor(url: string, detail: string, options?: ErrorOptions) {
    super(`announcement fetch from ${url} failed: ${detail}`, options);
    this.name = "PinnedFetchError";
  }
}

export interface PinnedFetchOptions {
  /** PEM of the server's certificate: the only trust anchor. */
  readonly ca: string;
  /** base64 SHA-256 of the server key's DER SubjectPublicKeyInfo. */
  readonly pin: string;
  /** For the whole exchange: connect, handshake, request and body. */
  readonly timeoutMs: number;
  readonly maxBytes: number;
}

/**
 * The SPKI pin of a certificate's key. Node's `cert.pubkey` is the raw EC
 * point for an EC key, not the SPKI, so the key is exported from the
 * certificate itself.
 * @param certDer - The certificate, DER.
 * @returns base64 SHA-256 of its DER SubjectPublicKeyInfo.
 */
function spkiPin(certDer: Buffer): string {
  const { publicKey } = new X509Certificate(certDer);
  const spki = publicKey.export({ type: "spki", format: "der" });
  return createHash("sha256").update(spki).digest("base64");
}

/**
 * Runs after the certificate verified against `ca`: Node's hostname (or IP)
 * check, then the pin.
 */
function verifyServer(pin: string) {
  return (host: string, cert: PeerCertificate): Error | undefined => {
    const hostError = checkServerIdentity(host, cert);
    if (hostError) return hostError;
    return spkiPin(cert.raw) === pin
      ? undefined
      : new Error("server key does not match the pin");
  };
}

function getJson(url: string, options: PinnedFetchOptions): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        ca: options.ca,
        checkServerIdentity: verifyServer(options.pin),
        // A fresh connection: a pooled socket would skip both checks.
        agent: false,
        headers: { accept: "application/json" },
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
          if (size > options.maxBytes) {
            // Settled before destroy: the response still emits "end" after it.
            reject(new Error(`body over ${options.maxBytes} bytes`));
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
    // Also ends a connect still pending (an unreachable host off campus).
    const timer = setTimeout(
      () => req.destroy(new Error(`timed out after ${options.timeoutMs} ms`)),
      options.timeoutMs,
    );
    req.on("close", () => clearTimeout(timer));
    req.on("error", reject);
    req.end();
  });
}

/**
 * @param feedUrl - An https URL.
 * @param options - Trust anchor, pin, timeout and body size cap.
 * @returns The parsed JSON body of a 200 response.
 * @throws {PinnedFetchError} On a non-https URL, a certificate that does not
 *   verify against `ca`, a host it was not issued for, a key that does not
 *   match the pin, a connection error, a timeout, a non-200 status, an
 *   oversized body or a body that is not JSON.
 */
export async function fetchPinnedJson(
  feedUrl: string,
  options: PinnedFetchOptions,
): Promise<unknown> {
  try {
    // https.request itself refuses any other protocol and an invalid URL.
    return await getJson(feedUrl, options);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new PinnedFetchError(feedUrl, detail, { cause: error });
  }
}
