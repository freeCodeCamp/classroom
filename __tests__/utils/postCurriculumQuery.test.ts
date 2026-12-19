const fetchMock = vi.fn();
global.fetch = fetchMock;

import { postCurriculumQuery } from '../../util/curriculum/postCurriculumQuery';

const TIMEOUT_MESSAGE =
  'Curriculum GraphQL request timed out after 10s (https://curriculum-db.freecodecamp.org/graphql)';

function timeoutError() {
  return new DOMException(
    'The operation was aborted due to timeout',
    'TimeoutError'
  );
}

function jsonResponse(json: () => Promise<unknown>) {
  return {
    ok: true,
    headers: { get: () => 'application/json' },
    json
  };
}

describe('postCurriculumQuery', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reports a timeout while waiting for the response', async () => {
    fetchMock.mockRejectedValueOnce(timeoutError());

    await expect(postCurriculumQuery('{}', 10_000)).rejects.toThrow(
      TIMEOUT_MESSAGE
    );
  });

  it('reports a timeout while reading the response body', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(async () => {
        throw timeoutError();
      })
    );

    await expect(postCurriculumQuery('{}', 10_000)).rejects.toThrow(
      TIMEOUT_MESSAGE
    );
  });

  it('reports a body that is not JSON as invalid JSON, not as a timeout', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(async () => {
        throw new SyntaxError('Unexpected token');
      })
    );

    await expect(postCurriculumQuery('{}', 10_000)).rejects.toThrow(
      'Invalid JSON returned from curriculum GraphQL endpoint'
    );
  });

  it('throws on a non-ok HTTP response', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 503,
      statusText: 'Service Unavailable'
    });

    await expect(postCurriculumQuery('{}', 10_000)).rejects.toThrow(
      'GraphQL request failed: 503 Service Unavailable'
    );
  });

  it('throws on an unexpected content type', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      headers: { get: () => 'text/html' }
    });

    await expect(postCurriculumQuery('{}', 10_000)).rejects.toThrow(
      'Unexpected GraphQL content type: text/html'
    );
  });

  it('throws on a GraphQL errors array in the response', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(async () => ({
        errors: [{ message: 'Cannot query field' }]
      }))
    );

    await expect(postCurriculumQuery('{}', 10_000)).rejects.toThrow(
      'GraphQL errors: [{"message":"Cannot query field"}]'
    );
  });
});
