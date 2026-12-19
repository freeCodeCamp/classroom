const fetchMock = vi.fn();
global.fetch = fetchMock;

import { fetchCurriculumData } from '../../scripts/build-challenge-map-graphql';

describe('build-challenge-map-graphql script', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  it('gives the curriculum request a 60 second timeout', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    fetchMock.mockResolvedValueOnce({
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({ data: { superblocks: [] } })
    });

    await fetchCurriculumData();

    expect(timeoutSpy).toHaveBeenCalledWith(60_000);
  });

  it('reports a timeout with the limit and the endpoint', async () => {
    fetchMock.mockRejectedValueOnce(
      new DOMException(
        'The operation was aborted due to timeout',
        'TimeoutError'
      )
    );

    await expect(fetchCurriculumData()).rejects.toThrow(
      'Curriculum GraphQL request timed out after 60s (https://curriculum-db.freecodecamp.org/graphql)'
    );
  });
});
