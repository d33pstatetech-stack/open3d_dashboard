/**
 * Argv construction (specs/01-architecture.md section 10.1).
 * Pure: builds the exact array that would be handed to `spawn(binary, argv,
 * { shell: false })`. No quoting, no interpolation, long flags only.
 */
import { ApiError } from "../http/errors.js";

export interface ArgvFlag {
  flag: string;
  /** null for a switch (emitted without a value) */
  values: string[] | null;
  repeatable?: boolean;
}

export interface ArgvInput {
  binary: string;
  argsPrefix?: string[];
  command: string;
  positionals: string[];
  flags: ArgvFlag[];
}

const LONG_FLAG = /^--[a-z0-9][a-z0-9-]*$/;

export function assertSafeFlag(flag: string): void {
  if (!LONG_FLAG.test(flag)) {
    throw new ApiError("internal_error", "capabilities flag is not a safe long flag", {
      reason: "unsafe_flag",
    });
  }
}

export function assertSafeArgvElement(value: string, where: string): void {
  if (value.includes("\u0000")) {
    throw new ApiError("internal_error", "argv element contains NUL", { where });
  }
}

export function buildArgv(input: ArgvInput): string[] {
  const argv: string[] = [input.binary];
  for (const element of input.argsPrefix ?? []) {
    assertSafeArgvElement(element, "argsPrefix");
    argv.push(element);
  }
  assertSafeArgvElement(input.command, "command");
  argv.push(input.command);
  for (const positional of input.positionals) {
    assertSafeArgvElement(positional, "positional");
    argv.push(positional);
  }
  for (const entry of input.flags) {
    assertSafeFlag(entry.flag);
    if (entry.values === null) {
      argv.push(entry.flag);
      continue;
    }
    if (!entry.repeatable) argv.push(entry.flag);
    for (const value of entry.values) {
      assertSafeArgvElement(value, entry.flag);
      if (entry.repeatable) argv.push(entry.flag);
      argv.push(value);
    }
  }
  return argv;
}

/** Display-only rendering for the UI. Never used to spawn anything. */
export function argvDisplay(argv: string[]): string {
  return argv
    .map((element) => (/^[A-Za-z0-9_@%+=:,./\\-]+$/.test(element) ? element : `"${element.replace(/(["\\])/g, "\\$1")}"`))
    .join(" ");
}