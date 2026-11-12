import type { z } from 'zod';

const MAX_REPORTED_ISSUES = 5;

function formatPath(path: PropertyKey[]): string {
  if (path.length === 0) return '(root)';
  return path
    .map((key, index) =>
      typeof key === 'number'
        ? `[${key}]`
        : `${index === 0 ? '' : '.'}${String(key)}`
    )
    .join('');
}

/**
 * Checks a response body from an outside service against a schema.
 * Throws an error that names the service and the fields that changed,
 * so a change in the upstream API shows up as one clear log line.
 * This file only imports zod, so scripts run by Node can import it too.
 */
export function parseResponse<Schema extends z.ZodType>(
  schema: Schema,
  body: unknown,
  source: string
): z.output<Schema> {
  const result = schema.safeParse(body);
  if (result.success) {
    return result.data;
  }

  const { issues } = result.error;
  const details = issues
    .slice(0, MAX_REPORTED_ISSUES)
    .map(issue => `${formatPath(issue.path)}: ${issue.message}`)
    .join('; ');
  const more =
    issues.length > MAX_REPORTED_ISSUES
      ? ` (and ${issues.length - MAX_REPORTED_ISSUES} more)`
      : '';

  throw new Error(
    `${source} response has an unexpected shape: ${details}${more}`
  );
}
