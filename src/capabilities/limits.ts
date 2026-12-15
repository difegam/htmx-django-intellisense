/** Maximum UTF-8 input accepted by deterministic capability transports. */
export const MAX_CAPABILITY_INPUT_BYTES = 2 * 1024 * 1024;
export const INPUT_LIMIT_LABEL = `${MAX_CAPABILITY_INPUT_BYTES / (1024 * 1024)} MiB`;

export function utf8ByteLength(text: string): number {
  return Buffer.byteLength(text, "utf8");
}

export function exceedsCapabilityInputLimit(text: string): boolean {
  return utf8ByteLength(text) > MAX_CAPABILITY_INPUT_BYTES;
}
