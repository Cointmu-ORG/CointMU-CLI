import * as crypto from "crypto";
import { existsSync } from "fs";
import { chmod, readFile, rename, rm, writeFile } from "fs/promises";
import { describeSessionFile, getSessionFilePath } from "./sessionLocation";

export { getSessionFilePath } from "./sessionLocation";

const ALGORITHM = "aes-256-gcm";
const SALT_BYTES = 16;
const IV_BYTES = 12; // 96-bit IV is the standard nonce size for AES-GCM
const KEY_LENGTH = 32;
const DIGEST = "sha256";
const JSON_SPACES = 2;

/** Owner read/write only. The session file holds an encrypted private key. */
export const SESSION_FILE_MODE = 0o600;

/**
 * PBKDF2-HMAC-SHA256 work factor for new sessions. 600k is the OWASP 2023
 * floor for this digest. The value used is persisted in the session file
 * (`iterations`), so it can be raised again later without breaking sessions
 * written with a smaller factor.
 */
export const DEFAULT_PBKDF2_ITERATIONS = 600000;

/**
 * Work factor for sessions written before the `iterations` field existed.
 * Those files must keep decrypting; they simply used this fixed value.
 */
export const LEGACY_PBKDF2_ITERATIONS = 100000;

/** Minimum length for a new session password. */
export const MIN_PASSWORD_LENGTH = 12;

const COMMON_WEAK_PASSWORDS = new Set([
  "password",
  "passw0rd",
  "password1234",
  "letmein12345",
  "123456789012",
  "qwertyuiop12",
  "administrator",
  "changeme1234",
]);

export interface SessionData {
  address: string;
  activeNetwork: string;
  encryptedKey?: string;
  salt?: string;
  iv?: string;
  authTag?: string;
  /** PBKDF2 iterations used for this session. Absent = legacy (100k). */
  iterations?: number;
}

export interface EncryptedKey {
  encryptedKey: string;
  salt: string;
  iv: string;
  authTag: string;
  iterations: number;
}

/** What readSession() throws for a session file that is not valid JSON. */
export class UnparseableSessionError extends Error {}

/**
 * The parsed session in effect - this folder's .cmu-session, else
 * ~/.cmu-session - or null when there is none.
 *
 * The one read every caller shares: existsSync + readFile + JSON.parse used to
 * be copied into each command that needed the session. Malformed JSON still
 * throws rather than coming back as null - a session file that exists but
 * cannot be read is not the same thing as no session, and only `wallet use`
 * treats it as recoverable.
 *
 * @param {string} [sessionFile] - The file to read; defaults to the one in
 *   effect (see getSessionFilePath()).
 * @returns {Promise<SessionData | null>} The session, or null if absent.
 * @throws {UnparseableSessionError} When the file is not valid JSON.
 */
export async function readSession(
  sessionFile: string = getSessionFilePath(),
): Promise<SessionData | null> {
  if (!existsSync(sessionFile)) return null;
  const text = await readFile(sessionFile, "utf8");
  try {
    return JSON.parse(text);
  } catch {
    // No `cause`: V8's JSON error quotes the text around the fault, ciphertext
    // included, and --verbose would print it.
    throw new UnparseableSessionError(
      `could not read ${describeSessionFile(sessionFile)}: it is not valid JSON.\n` +
        "\x1b[2mhint:\x1b[0m fix it by hand, or run `cmu wallet use <name>` to write a fresh one.",
    );
  }
}

/**
 * readSession() for the commands that cannot run without one: "no session"
 * becomes an error saying how to get one, instead of a null every caller
 * checked for itself.
 *
 * @param {string} [hint] - What to do about a missing session, for callers
 *   where logging in is not the whole answer.
 * @returns {Promise<SessionData>} The parsed session.
 * @throws {Error} When the project has no session.
 */
export async function requireSession(
  hint = "run `cmu wallet use <name>` first, or `cmu wallet create --save <name>` and then `cmu wallet use <name>`.",
): Promise<SessionData> {
  const session = await readSession();
  if (!session) {
    throw new Error(`no active session.\n\x1b[2mhint:\x1b[0m ${hint}`);
  }
  return session;
}

/**
 * Proportional strength check for a local CLI session password. Not a
 * passphrase-manager replacement: it only rejects the obviously weak
 * choices (too short, single character class, known common passwords).
 * Returns `true` when acceptable, or a message string for inquirer.
 */
export function validatePasswordStrength(password: string): true | string {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `password must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
  }
  if (COMMON_WEAK_PASSWORDS.has(password.toLowerCase())) {
    return "password is too common - choose something less predictable.";
  }
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) =>
    re.test(password),
  ).length;
  if (classes < 2) {
    return "password must mix at least two of: lowercase, uppercase, digits, symbols.";
  }
  return true;
}

/**
 * Replaces the session file atomically with owner-only permissions (0600).
 *
 * Written to a temp file next to it and renamed over it, like the wallets
 * file: a process killed mid-write leaves the old session - and the key in it -
 * intact rather than a truncated file. rename() replaces the inode, so a file
 * that already existed with looser permissions ends up 0600 too.
 */
export async function writeSessionFile(
  filePath: string,
  data: SessionData,
): Promise<void> {
  const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  try {
    // Trailing newline: what fs-extra's writeJson wrote, and what every other
    // tool expects of a text file.
    await writeFile(tmpPath, `${JSON.stringify(data, null, JSON_SPACES)}\n`, {
      mode: SESSION_FILE_MODE,
      flag: "wx",
    });
    // The mode above is filtered through the umask; this is not.
    await chmod(tmpPath, SESSION_FILE_MODE);
    await rename(tmpPath, filePath);
  } catch (error) {
    await rm(tmpPath, { force: true });
    throw error;
  }
}

/** In-memory cache of the decrypted key for the lifetime of one CLI process. */
let cachedKey: string | undefined;

/** Resets the in-memory decrypted-key cache. Exposed for tests. */
export function clearCachedKey(): void {
  cachedKey = undefined;
}

/** Derives the AES key from a password + salt using PBKDF2-HMAC-SHA256. */
function deriveKey(password: string, salt: Buffer, iterations: number): Buffer {
  return crypto.pbkdf2Sync(password, salt, iterations, KEY_LENGTH, DIGEST);
}

/**
 * Encrypts a private key for storage in .cmu-session using AES-256-GCM.
 * The returned authTag must be persisted and verified on decrypt so a
 * tampered session file is rejected instead of silently mis-decrypting.
 */
export function encryptSessionKey(
  password: string,
  privateKey: string,
  iterations: number = DEFAULT_PBKDF2_ITERATIONS,
): EncryptedKey {
  const salt = crypto.randomBytes(SALT_BYTES);
  const iv = crypto.randomBytes(IV_BYTES);
  const key = deriveKey(password, salt, iterations);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  let encryptedKey = cipher.update(privateKey, "utf8", "hex");
  encryptedKey += cipher.final("hex");

  return {
    encryptedKey,
    salt: salt.toString("hex"),
    iv: iv.toString("hex"),
    authTag: cipher.getAuthTag().toString("hex"),
    iterations,
  };
}

/**
 * Re-derives the AES key and decrypts the private key stored in a session.
 * Any crypto failure (wrong password or tampered file, caught by the GCM
 * auth tag) is surfaced as a single clear error rather than a raw crypto
 * exception. Its message and hint speak about .cmu-session; a caller
 * decrypting a saved wallet replaces them with its own (see `wallet use`).
 *
 * @param {string} password - The session password.
 * @param {Partial<EncryptedKey>} session - The parsed .cmu-session contents,
 *   or a saved wallet, which stores its key in the same shape.
 * @returns {string} The decrypted private key.
 */
export function decryptSessionKey(
  password: string,
  session: Partial<EncryptedKey>,
): string {
  if (
    !session.encryptedKey ||
    !session.salt ||
    !session.iv ||
    !session.authTag
  ) {
    throw new Error(
      "the session file does not contain an encrypted key.\n" +
        "\x1b[2mhint:\x1b[0m run `cmu wallet use <name>` to create one.",
    );
  }

  try {
    const iterations = session.iterations ?? LEGACY_PBKDF2_ITERATIONS;
    const key = deriveKey(
      password,
      Buffer.from(session.salt, "hex"),
      iterations,
    );
    const decipher = crypto.createDecipheriv(
      ALGORITHM,
      key,
      Buffer.from(session.iv, "hex"),
    );
    decipher.setAuthTag(Buffer.from(session.authTag, "hex"));

    let decrypted = decipher.update(session.encryptedKey, "hex", "utf8");
    decrypted += decipher.final("utf8");
    return decrypted;
  } catch {
    throw new Error(
      "Invalid session password, or .cmu-session is from an older version or has been tampered with.\n" +
        "\x1b[2mhint:\x1b[0m check the password. To start a fresh session, run `cmu wallet use <name>`.",
    );
  }
}

/**
 * Resolves a usable private key for the current CLI run.
 *
 * Priority: process.env.PRIVATE_KEY wins (env override, fully backward
 * compatible). Otherwise, if the session in effect (this folder's
 * .cmu-session, else ~/.cmu-session) holds an encrypted key, prompt once
 * for its password, decrypt, and cache the result in memory for the rest of
 * the process. Returns undefined when neither source is available so callers
 * can keep their existing "not defined" error behavior.
 *
 * @param {object} [options]
 * @param {boolean} [options.prompt=true] - Set false to skip the password
 *   prompt (used for `deploy --config` / `deploy --ping` dry runs).
 * @returns {Promise<string | undefined>} The resolved private key, if any.
 * @throws {Error} When the password would be needed but stdin is not a TTY.
 */
export async function resolvePrivateKey(
  options: { prompt?: boolean } = {},
): Promise<string | undefined> {
  return process.env.PRIVATE_KEY || resolveSessionKey(options);
}

/**
 * resolvePrivateKey() without the PRIVATE_KEY override: only the session in
 * effect, for callers that must sign with the wallet `cmu wallet use` chose.
 *
 * @param {object} [options]
 * @param {boolean} [options.prompt=true] - Set false to skip the password prompt.
 * @returns {Promise<string | undefined>} The session key, if any.
 * @throws {Error} When the password would be needed but stdin is not a TTY.
 */
export async function resolveSessionKey(
  options: { prompt?: boolean } = {},
): Promise<string | undefined> {
  if (cachedKey) {
    return cachedKey;
  }

  const session = await readSession();
  if (!session?.encryptedKey) {
    return undefined;
  }
  if (options.prompt === false) {
    return undefined;
  }
  // inquirer cannot read a masked answer from a pipe: an open one hangs forever.
  if (!process.stdin.isTTY) {
    throw new Error(
      "cannot prompt for the session password in a non-interactive session.\n" +
        "\x1b[2mhint:\x1b[0m run this in a terminal, or set PRIVATE_KEY.",
    );
  }

  const inquirer = (await import("inquirer")).default;
  const { password } = await inquirer.prompt([
    {
      type: "password",
      name: "password",
      message: `Session password for ${session.address}:`,
      mask: "*",
    },
  ]);

  cachedKey = decryptSessionKey(password, session);
  return cachedKey;
}
