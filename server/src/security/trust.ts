/**
 * Session trust tracking for untrusted-content confirmation
 * (specs/07-security-and-testing.md section 4). Files this app wrote in the
 * current session, and files inside app-owned roots, count as trusted.
 */
export class SessionTrust {
  private readonly paths = new Set<string>();

  mark(canonicalPath: string): void {
    this.paths.add(canonicalPath);
  }

  has(canonicalPath: string): boolean {
    return this.paths.has(canonicalPath);
  }

  clear(): void {
    this.paths.clear();
  }
}