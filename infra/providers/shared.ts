/**
 * Cloud-agnostic helpers shared across provider modules.
 */

export function labelsToCsv(labels: readonly string[]): string {
  return labels.join(",");
}

export function assertNonEmpty(value: string, fieldName: string): string {
  if (!value || value.trim() === "") {
    throw new Error(`${fieldName} must be a non-empty string`);
  }
  return value;
}
