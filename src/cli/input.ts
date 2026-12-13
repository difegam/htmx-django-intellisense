import { constants } from "node:fs";
import { open, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import type { ErrorCode } from "../capabilities/contracts.js";
import { MAX_CAPABILITY_INPUT_BYTES } from "../capabilities/limits.js";

export const MAX_INPUT_BYTES = MAX_CAPABILITY_INPUT_BYTES;
const CHUNK_BYTES = 64 * 1024;

export class CliInputError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CliInputError";
  }
}

function abortIfNeeded(signal: AbortSignal): void {
  if (signal.aborted) throw new CliInputError("CANCELLED", "Input reading was cancelled.");
}

function mapFsError(error: unknown): CliInputError {
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
  if (code === "ENOENT") return new CliInputError("FILE_NOT_FOUND", "The template file was not found.");
  if (code === "EACCES" || code === "EPERM" || code === "ELOOP") {
    return new CliInputError("ACCESS_DENIED", "The template file cannot be accessed.");
  }
  return new CliInputError("INVALID_INPUT", "The template file could not be read.");
}

function assertContained(root: string, candidate: string): void {
  const relative = path.relative(root, candidate);
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new CliInputError("ACCESS_DENIED", "The template path must resolve inside the allowed root.");
  }
}

function decodeUtf8(buffer: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    throw new CliInputError("INVALID_INPUT", "Input must contain valid UTF-8 text.");
  }
}

export async function readFileInput(
  file: string,
  root: string,
  _languageId: "html" | "django-html",
  signal: AbortSignal,
): Promise<{ text: string; source: { kind: "file"; identity: string } }> {
  abortIfNeeded(signal);
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  try {
    const canonicalRoot = await realpath(root);
    const requested = path.resolve(canonicalRoot, file);
    assertContained(canonicalRoot, requested);
    const initialCanonical = await realpath(requested);
    assertContained(canonicalRoot, initialCanonical);
    handle = await open(requested, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
    const [openedInfo, canonicalInfo, confirmedCanonical] = await Promise.all([
      handle.stat(),
      stat(initialCanonical),
      realpath(requested),
    ]);
    assertContained(canonicalRoot, confirmedCanonical);
    if (
      !openedInfo.isFile() ||
      initialCanonical !== confirmedCanonical ||
      openedInfo.dev !== canonicalInfo.dev ||
      openedInfo.ino !== canonicalInfo.ino
    ) {
      throw new CliInputError("ACCESS_DENIED", "Only regular files inside the allowed root can be read.");
    }
    const chunks: Buffer[] = [];
    let total = 0;
    while (true) {
      abortIfNeeded(signal);
      const buffer = Buffer.allocUnsafe(Math.min(CHUNK_BYTES, MAX_INPUT_BYTES + 1 - total));
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > MAX_INPUT_BYTES)
        throw new CliInputError("INPUT_TOO_LARGE", "Input exceeds the 2 MiB limit.");
      chunks.push(buffer.subarray(0, bytesRead));
    }
    abortIfNeeded(signal);
    return {
      text: decodeUtf8(Buffer.concat(chunks, total)),
      source: { kind: "file", identity: pathToFileURL(initialCanonical).href },
    };
  } catch (error) {
    if (error instanceof CliInputError) throw error;
    throw mapFsError(error);
  } finally {
    await handle?.close().catch(() => undefined);
  }
}

export async function readStdinInput(
  stream: AsyncIterable<Uint8Array>,
  signal: AbortSignal,
): Promise<{ text: string; source: { kind: "stdin"; identity: "stdin" } }> {
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    for await (const chunk of stream) {
      abortIfNeeded(signal);
      const buffer = Buffer.from(chunk);
      total += buffer.byteLength;
      if (total > MAX_INPUT_BYTES)
        throw new CliInputError("INPUT_TOO_LARGE", "Input exceeds the 2 MiB limit.");
      chunks.push(buffer);
    }
    abortIfNeeded(signal);
    return { text: decodeUtf8(Buffer.concat(chunks, total)), source: { kind: "stdin", identity: "stdin" } };
  } catch (error) {
    if (error instanceof CliInputError) throw error;
    throw new CliInputError("INVALID_INPUT", "Standard input could not be read.");
  }
}
