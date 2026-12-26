/**
 * Secret redaction for logs and error details (specs/07-security-and-testing.md
 * section 6). Registered secret values are replaced verbatim; common key shapes
 * and long high-entropy tokens are replaced by pattern.
 */
const PATTERNS: RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._\-]{12,}/gi,
  /\bsk-[A-Za-z0-9_\-]{16,}/g,
  /\bkey-[A-Za-z0-9_\-]{16,}/g,
  /\bAIza[0-9A-Za-z_\-]{20,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\b[A-Za-z0-9_\-]{40,}\b/g,
];

export class Redactor {
  private readonly secrets = new Set<string>();

  register(value: string | null | undefined): void {
    if (typeof value !== "string") return;
    const trimmed = value.trim();
    if (trimmed.length < 6) return;
    this.secrets.add(trimmed);
  }

  clear(): void {
    this.secrets.clear();
  }

  redact(input: string): string {
    let out = input;
    for (const secret of this.secrets) {
      if (secret.length > 0 && out.includes(secret)) out = out.split(secret).join("[redacted]");
    }
    for (const pattern of PATTERNS) out = out.replace(pattern, "[redacted]");
    return out;
  }
}

/** Pure helper for unit tests. */
export function redactText(input: string, secrets: string[] = []): string {
  const redactor = new Redactor();
  for (const secret of secrets) redactor.register(secret);
  return redactor.redact(input);
}