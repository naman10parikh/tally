/**
 * tally — PII masking at the edge (O4 · J3 · BTS-2 · P8).
 *
 * Mask-all-then-allowlist, fail closed BEFORE storage. PII is a one-way door —
 * once stored/exported "you cannot un-ring the bell." This drops/masks property
 * keys matching PII patterns unless explicitly allow-listed, and scrubs query
 * strings out of URL-shaped values (`$current_url` strips `?email=…&token=…`). In every other text an
 * e-mail address and the value of a `token=…` pair become `***`, whatever the property is called.
 *
 * No `any`, named exports only.
 */

/**
 * Property-key patterns that are PII unless explicitly allow-listed (P8). Any run of characters that
 * are not letters or digits may part two words: `first_name`, `First - Name` and `first.name` are one key.
 */
export const PII_KEY_PATTERN = /(email|(?<![a-z])e[\W_]+mail|phone|ssn|social[\W_]*security|card|cc[\W_]*number|password|passwd|secret|token|api[\W_]*key|dob|date[\W_]*of[\W_]*birth|first[\W_]*name|last[\W_]*name|full[\W_]*name|address|zip|post[\W_]*code)/i;

/** Result of masking a props bag. */
export interface MaskResult {
  /** The masked props safe to store. */
  masked: Record<string, unknown>;
  /** Keys that were dropped/masked (for the audit trail). */
  droppedKeys: string[];
}

/** A redaction marker so the event still has shape but no PII value. */
const REDACTED = "***";

/** An e-mail address, also as a URL spells it (`ann%40x.com`). */
const EMAIL = /[\p{L}\p{N}._%+'-]{1,64}(?:@|%40)(?:[\p{L}\p{N}-]{1,63}\.)+\p{L}{2,}/giu;

/** One `name=value` of a query or a connection text. */
const PAIR = /(?<![\w.%[\]-])([\w.%[\]-]{1,64})=[^&;\s"'<>]+/g;

/** A text without its e-mail addresses, the values of its PII-named pairs, and the logins and queries of its addresses. */
function maskText(value: string): string {
  return scrubUrl(value)
    .replace(PAIR, (pair, name: string) => (PII_KEY_PATTERN.test(name) ? `${name}=${REDACTED}` : pair))
    .replace(EMAIL, REDACTED);
}

/**
 * Mask a props bag: any key matching the PII pattern (and NOT in `allowlist`) is
 * redacted; URL-shaped string values have their query string stripped. The
 * default posture is mask — a key is kept verbatim only if it's not PII OR is
 * explicitly allow-listed.
 */
export function maskProps(
  props: Record<string, unknown>,
  allowlist: ReadonlySet<string> = new Set(),
): MaskResult {
  const masked: Record<string, unknown> = {};
  const droppedKeys: string[] = [];

  for (const [key, value] of Object.entries(props)) {
    const allowed = allowlist.has(key);
    // A map such as `{"ann@x.com": 3}` holds the address in its keys.
    const name = allowed ? key : key.replace(EMAIL, REDACTED);
    if (PII_KEY_PATTERN.test(key) && !allowed) {
      masked[name] = REDACTED;
      droppedKeys.push(name);
      continue;
    }
    if (name !== key) droppedKeys.push(name);
    masked[name] = maskValue(value, name, allowlist, droppedKeys, allowed);
  }

  return { masked, droppedKeys };
}

/** Mask one value, going into nested objects and arrays (dropped keys are recorded by path). */
function maskValue(
  value: unknown,
  path: string,
  allowlist: ReadonlySet<string>,
  droppedKeys: string[],
  allowed: boolean,
): unknown {
  if (typeof value === "string") {
    const scrubbed = scrubUrl(value);
    const kept = allowed ? scrubbed : maskText(value);
    if (kept !== scrubbed) droppedKeys.push(path);
    return kept;
  }
  if (Array.isArray(value)) {
    return value.map((v, i) => maskValue(v, `${path}[${i}]`, allowlist, droppedKeys, allowed));
  }
  if (typeof value === "object" && value !== null && !(value instanceof Date)) {
    const inner = maskProps(value as Record<string, unknown>, allowlist);
    droppedKeys.push(...inner.droppedKeys.map((k) => `${path}.${k}`));
    return inner.masked;
  }
  return value;
}

/** An address inside other text: `see https://x.com/a?t=1`, `jdbc:mysql://ann:pw@db/app`. */
const INNER_ADDRESS = /[a-z][a-z0-9+.-]{0,30}:\/\/[^\s"'<>`]+/gi;

/**
 * A login whose password holds a raw `#` or `?`, as in `postgres://ann:p#w@db/app`. Everything after that character
 * looks like a fragment, so the text before it would be kept, password and all. A real port or a `name=` is no login.
 */
const LOGIN_WITH_HASH = /^([^/\s]*\/\/)[^/:@?#\s]*:(?!\d{1,5}\/)[^@?#\s]*[?#][^=\s]*@.*$/s;

/**
 * Strip query string + fragment + login from a URL-shaped value (the `$current_url`
 * `before_send` scrub — `?email=a@b.com&token=…` is gone). Non-URL strings pass
 * through unchanged.
 */
export function scrubUrl(value: string): string {
  if (LOGIN_WITH_HASH.test(value)) return value.replace(LOGIN_WITH_HASH, `$1${REDACTED}`);
  // Any scheme counts: an app deep link (`myapp://reset?token=…`) carries PII the same way.
  if (!/^\s*[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    // So does an address with no scheme: a path (`/signup?email=…`), or any other one with a
    // `name=` after its `?` or `#`. Plain text such as "is this ok?" is kept, and so is text
    // that holds a character no address has, such as the quotes of JSON.
    const text = /^\s*(\/|[^\s?#"<>\\^`{}]*[?#]\S*=)/.test(value) ? value.split(/[?#]/, 1)[0] : value;
    return text.replace(INNER_ADDRESS, (address) => (/[?#@]/.test(address) ? scrubUrl(address) : address));
  }
  try {
    const u = new URL(value);
    // `u.origin` is the text "null" for an app scheme, so build it from the parts.
    return `${u.protocol}//${u.host}${u.pathname}`;
  } catch {
    // The parser rejects this one, such as `mongodb://ann:pw@db1:27017,db2:27017/app`. Cut it at the
    // first `?` or `#`, then drop the login up to the last `@`: a password can hold a raw `/`.
    return value.split(/[?#]/, 1)[0].replace(/^([^/]*\/\/).*@/, "$1");
  }
}

/** True if a property key would be treated as PII (used by audit-pii + the hook). */
export function isPiiKey(key: string, allowlist: ReadonlySet<string> = new Set()): boolean {
  return PII_KEY_PATTERN.test(key) && !allowlist.has(key);
}
