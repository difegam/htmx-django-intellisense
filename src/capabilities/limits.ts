/** Maximum UTF-8 input accepted by deterministic capability transports. */
export const MAX_CAPABILITY_INPUT_BYTES = 2 * 1024 * 1024;

export function exceedsCapabilityInputLimit(text: string): boolean {
  return new TextEncoder().encode(text).byteLength > MAX_CAPABILITY_INPUT_BYTES;
}
