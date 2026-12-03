/**
 * Where the CLI reads announcements from, and whose signature it accepts.
 * Campus/ZeroTier only for now: the telemetry proxy on server104, behind its
 * self-signed certificate (Cointmu-ORG/CointMU-Telemetry#58).
 */

/** Inlined by tsup from CMU_ANNOUNCE_SIGNER at build time (tsup.config.ts). */
declare const __CMU_ANNOUNCE_SIGNER__: string | undefined;

export const FEED_URL = "https://10.64.24.104/v1/announcements";
/**
 * The proxy's public self-signed certificate (CN=cointmu-telemetry, SAN
 * IP:10.64.24.104, until 2029-01-26), the only trust anchor for the feed: no
 * system CA is trusted. The same certificate as the mobile app's
 * GLITCHTIP_CERT_PEM.
 */
export const FEED_CA = [
  "-----BEGIN CERTIFICATE-----",
  "MIIBnjCCAUSgAwIBAgIUDVIXR5Fy68iUj3frIWqq9rTTPTkwCgYIKoZIzj0EAwIw",
  "HDEaMBgGA1UEAwwRY29pbnRtdS10ZWxlbWV0cnkwHhcNMjYxMDI0MTgzNjEzWhcN",
  "MjkwMTI2MTgzNjEzWjAcMRowGAYDVQQDDBFjb2ludG11LXRlbGVtZXRyeTBZMBMG",
  "ByqGSM49AgEGCCqGSM49AwEHA0IABA/1xL5d3CjNhoJSy/GkjWZTLlwDn3roegw8",
  "R4IIHcy+shi8R+VALgyOJ/u5o9SWN+CfCdF3m2qAP1cGdOVZY3KjZDBiMB0GA1Ud",
  "DgQWBBSf8jjPka7UE8vUpzWQlS9SeXziPjAfBgNVHSMEGDAWgBSf8jjPka7UE8vU",
  "pzWQlS9SeXziPjAPBgNVHRMBAf8EBTADAQH/MA8GA1UdEQQIMAaHBApAGGgwCgYI",
  "KoZIzj0EAwIDSAAwRQIgYG3XH9y2+tIz3b0dmbnt6YsShHd9Lh+rSmqd1M6nJVMC",
  "IQDDu52Cl/75oJiMb0TeioiFECX5C4URMwyyMl/zT/xCjg==",
  "-----END CERTIFICATE-----",
].join("\n");
/** SPKI pin of the proxy's key; the same value as the desktop's TELEMETRY_PINS. */
export const FEED_PIN = "RSQDQXCHCJcgQL+738dQJLMflrg0OMKZpGSmFpFkH+A=";
/** The background refresh's whole budget; nothing waits on it. */
export const FETCH_TIMEOUT_MS = 5_000;
/** The bot's feed is a few KiB; anything far larger is not the feed. */
export const MAX_FEED_BYTES = 256 * 1_024;

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

/**
 * @param {string} [value] - The signer set at build time.
 * @returns {string | null} The signer address, or null when the build has
 *   none (announcements are then off).
 */
export function embeddedSigner(
  value: string | undefined = typeof __CMU_ANNOUNCE_SIGNER__ === "undefined"
    ? undefined
    : __CMU_ANNOUNCE_SIGNER__,
): string | null {
  return value !== undefined && ADDRESS_RE.test(value) ? value : null;
}
