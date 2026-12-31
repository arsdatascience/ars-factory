export type ScrubCategory =
  | "secret_field"
  | "token_jwt_bearer"
  | "api_key_private_key"
  | "url_credentials"
  | "cpf"
  | "credit_card"
  | "email";

export interface ScrubFinding {
  location: string;
  category: ScrubCategory;
}

export interface ScrubResult<T> {
  value: T;
  totalRedactions: number;
  byCategory: Partial<Record<ScrubCategory, number>>;
  findings: ScrubFinding[];
}

const SENSITIVE_KEY_RE =
  /(^|[_.-])(password|passwd|pwd|secret|api[_-]?key|access[_-]?token|refresh[_-]?token|id[_-]?token|client[_-]?secret|private[_-]?key|authorization|cookie|set[_-]?cookie|bottoken|bot[_-]?token|session[_-]?token|database[_-]?url)($|[_.-])/i;

const PEM_BLOCK_RE = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;
const URL_CRED_RE = /\b([a-z][a-z0-9+.-]*:\/\/)([^/\s:@]+):([^/\s@]+)@/gi;
const BEARER_RE = /\b(Bearer\s+)[A-Za-z0-9._~+/-]{16,}=*/gi;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const API_KEY_PATTERNS: RegExp[] = [
  /\bsk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{18,}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{24,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{30,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{16,}\b/g,
  /\b\d{7,12}:[A-Za-z0-9_-]{30,}\b/g
];
const CPF_CANDIDATE_RE = /\b(\d{3}\.\d{3}\.\d{3}-\d{2}|\d{11})\b/g;
const CARD_CANDIDATE_RE = /\b(?:\d[ -]*?){13,19}\b/g;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

function isValidBrazilianCpf(raw: string): boolean {
  const digits = raw.replace(/\D/g, "");
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
  const calcDigit = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) {
      sum += Number(digits[i]) * (len + 1 - i);
    }
    const rem = (sum * 10) % 11;
    return rem === 10 ? 0 : rem;
  };
  return calcDigit(9) === Number(digits[9]) && calcDigit(10) === Number(digits[10]);
}

function isValidLuhnCard(raw: string): boolean {
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 13 || digits.length > 19 || /^(\d)\1+$/.test(digits)) return false;
  let sum = 0;
  let doubleIt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (doubleIt) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    doubleIt = !doubleIt;
  }
  return sum % 10 === 0;
}

/**
 * Strips embedded `user:password@` credentials from Git remote or database URLs without leaking secrets.
 */
export function stripUrlCredentials(rawUrl: string): string {
  if (!rawUrl) return "";
  return rawUrl.replace(URL_CRED_RE, "$1");
}

function recordFinding(
  findings: ScrubFinding[],
  byCategory: Partial<Record<ScrubCategory, number>>,
  location: string,
  category: ScrubCategory
): void {
  byCategory[category] = (byCategory[category] || 0) + 1;
  if (findings.length < 500) {
    findings.push({ location, category });
  }
}

export function scrubTextWithReport(input: string, location = "$"): ScrubResult<string> {
  const findings: ScrubFinding[] = [];
  const byCategory: Partial<Record<ScrubCategory, number>> = {};
  let total = 0;
  let out = input;

  out = out.replace(PEM_BLOCK_RE, () => {
    total++;
    recordFinding(findings, byCategory, location, "api_key_private_key");
    return "[REDACTED:PRIVATE_KEY]";
  });

  out = out.replace(URL_CRED_RE, (_m, scheme: string) => {
    total++;
    recordFinding(findings, byCategory, location, "url_credentials");
    return `${scheme}[REDACTED:URL_CRED]@`;
  });

  out = out.replace(BEARER_RE, (_m, prefix: string) => {
    total++;
    recordFinding(findings, byCategory, location, "token_jwt_bearer");
    return `${prefix}[REDACTED:TOKEN]`;
  });

  out = out.replace(JWT_RE, () => {
    total++;
    recordFinding(findings, byCategory, location, "token_jwt_bearer");
    return "[REDACTED:JWT]";
  });

  for (const pat of API_KEY_PATTERNS) {
    out = out.replace(pat, () => {
      total++;
      recordFinding(findings, byCategory, location, "api_key_private_key");
      return "[REDACTED:API_KEY]";
    });
  }

  out = out.replace(CPF_CANDIDATE_RE, (candidate) => {
    // Formatted CPFs (`000.000.000-00`) or valid 11-digit CPFs are redacted
    if (candidate.includes(".") || isValidBrazilianCpf(candidate)) {
      total++;
      recordFinding(findings, byCategory, location, "cpf");
      return "[REDACTED:CPF]";
    }
    return candidate;
  });

  out = out.replace(CARD_CANDIDATE_RE, (candidate) => {
    // Only redact 13-19 digit sequences with spaces/hyphens or standard BIN prefixes that pass Luhn
    const digits = candidate.replace(/\D/g, "");
    if ((/[ -]/.test(candidate) || /^[3456]/.test(digits)) && isValidLuhnCard(candidate)) {
      total++;
      recordFinding(findings, byCategory, location, "credit_card");
      return "[REDACTED:CARD]";
    }
    return candidate;
  });

  out = out.replace(EMAIL_RE, () => {
    total++;
    recordFinding(findings, byCategory, location, "email");
    return "[REDACTED:EMAIL]";
  });

  return { value: out, totalRedactions: total, byCategory, findings };
}

export function scrubText(input: string): string {
  if (!input) return input;
  return scrubTextWithReport(input).value;
}

/**
 * Recursively scrubs strings, arrays, and nested objects without ever exposing sensitive payloads in findings.
 */
export function scrubUnknown<T>(input: T, maxDepth = 12): ScrubResult<T> {
  const findings: ScrubFinding[] = [];
  const byCategory: Partial<Record<ScrubCategory, number>> = {};
  let total = 0;
  const seen = new WeakSet<object>();

  const mergeTextReport = (rep: ScrubResult<string>) => {
    total += rep.totalRedactions;
    for (const [cat, cnt] of Object.entries(rep.byCategory) as Array<[ScrubCategory, number]>) {
      byCategory[cat] = (byCategory[cat] || 0) + cnt;
    }
    for (const f of rep.findings) {
      if (findings.length < 500) findings.push(f);
    }
  };

  const walk = (val: unknown, loc: string, depth: number): unknown => {
    if (val === null || val === undefined) return val;
    if (typeof val === "string") {
      const rep = scrubTextWithReport(val, loc);
      mergeTextReport(rep);
      return rep.value;
    }
    if (typeof val !== "object") return val;
    if (seen.has(val as object) || depth > maxDepth) return "[TRUNCATED]";
    seen.add(val as object);

    if (Array.isArray(val)) {
      return val.map((item, idx) => walk(item, `${loc}[${idx}]`, depth + 1));
    }

    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      const childLoc = `${loc}.${k}`;
      if (SENSITIVE_KEY_RE.test(k) && v !== null && v !== undefined && v !== "") {
        total++;
        recordFinding(findings, byCategory, childLoc, "secret_field");
        out[k] = "[REDACTED:SECRET_FIELD]";
      } else {
        out[k] = walk(v, childLoc, depth + 1);
      }
    }
    return out;
  };

  const scrubbed = walk(input, "$", 0) as T;
  return { value: scrubbed, totalRedactions: total, byCategory, findings };
}
