// scripts/build-challenge-map-graphql.ts imports this file, and Node runs that
// script without a build step. Import only files that Node can run directly,
// and write their paths with the .ts extension.
import { CURRICULUM_GRAPHQL_ENDPOINT } from './constants.ts';

export function curriculumTimeoutMessage(timeoutMs: number): string {
  return `Curriculum GraphQL request timed out after ${timeoutMs / 1000}s (${CURRICULUM_GRAPHQL_ENDPOINT})`;
}

// AbortSignal.timeout rejects with a TimeoutError, both while waiting for the
// headers and while reading the body. An AbortError means something else
// aborted the request, so it is passed on as it is.
function isTimeoutError(error: unknown): boolean {
  return error instanceof Error && error.name === 'TimeoutError';
}

/**
 * Sends a query to the curriculum GraphQL API and returns the response's
 * `data`, unchecked. The caller checks its shape.
 */
export async function postCurriculumQuery(
  query: string,
  timeoutMs: number
): Promise<unknown> {
  const timedOut = (cause: unknown) =>
    new Error(curriculumTimeoutMessage(timeoutMs), { cause });

  let response: Response;
  try {
    response = await fetch(CURRICULUM_GRAPHQL_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({ query }),
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (error) {
    if (isTimeoutError(error)) throw timedOut(error);
    throw error;
  }

  if (!response.ok) {
    throw new Error(
      `GraphQL request failed: ${response.status} ${response.statusText}`
    );
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(`Unexpected GraphQL content type: ${contentType}`);
  }

  let result: { data?: unknown; errors?: unknown };
  try {
    result = await response.json();
  } catch (error) {
    if (isTimeoutError(error)) throw timedOut(error);
    throw new Error('Invalid JSON returned from curriculum GraphQL endpoint', {
      cause: error
    });
  }

  if (result.errors) {
    throw new Error(`GraphQL errors: ${JSON.stringify(result.errors)}`);
  }

  return result.data;
}
