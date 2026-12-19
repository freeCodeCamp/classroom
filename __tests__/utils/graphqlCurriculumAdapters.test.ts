const fetchMock = vi.fn();
global.fetch = fetchMock;

import {
  clearSuperblocksCache,
  fetchSuperblocksFromGraphQL,
  fetchSuperblocksWithBlocksFromGraphQL,
  fetchAllSuperblocksWithBlocksFromGraphQL
} from '../../util/curriculum/fetchSuperblocksFromGraphQL';
import { getAllTitlesAndDashedNamesSuperblockJSONArray } from '../../util/curriculum/getAllTitlesAndDashedNamesSuperblockJSONArray';
import { getDashedNamesURLs } from '../../util/legacy/getDashedNamesURLs';
import { getNonDashedNamesURLs } from '../../util/legacy/getNonDashedNamesURLs';
import { getSuperBlockJsons } from '../../util/legacy/getSuperBlockJsons';

function mockGraphQLBody(body: unknown) {
  fetchMock.mockResolvedValue({
    ok: true,
    headers: { get: () => 'application/json' },
    json: async () => body
  });
}

describe('GraphQL curriculum adapters', () => {
  const mockGraphQLResponse = {
    data: {
      superblocks: [
        {
          dashedName: 'responsive-web-design-v9',
          isCertification: true,
          title: 'Responsive Web Design',
          name: 'Responsive Web Design',
          blockObjects: [
            {
              dashedName: 'learn-html',
              name: 'Learn HTML',
              order: 0,
              challengeOrder: [{ id: 'a1', title: 'Challenge A1' }]
            }
          ]
        },
        {
          dashedName: 'javascript-v9',
          isCertification: true,
          title: null,
          name: 'JavaScript Algorithms and Data Structures',
          blockObjects: [
            {
              dashedName: 'learn-js',
              name: 'Learn JS',
              order: 1,
              challengeOrder: [{ id: 'b1', title: 'Challenge B1' }]
            }
          ]
        },
        {
          dashedName: 'the-odin-project',
          isCertification: false,
          title: 'The Odin Project',
          name: 'The Odin Project',
          blockObjects: []
        },
        {
          dashedName: 'dev-playground',
          isCertification: false,
          title: 'Dev Playground',
          name: 'Dev Playground',
          blockObjects: []
        }
      ]
    }
  };

  beforeEach(() => {
    vi.clearAllMocks();
    clearSuperblocksCache();
    fetchMock.mockResolvedValue({
      ok: true,
      headers: {
        get: () => 'application/json'
      },
      json: async () => mockGraphQLResponse
    });
  });

  it('maps superblocks from GraphQL into dashedName/title pairs', async () => {
    const result = await getAllTitlesAndDashedNamesSuperblockJSONArray();

    expect(result).toEqual([
      {
        dashedName: 'responsive-web-design-v9',
        title: 'Responsive Web Design'
      },
      {
        dashedName: 'javascript-v9',
        title: 'JavaScript Algorithms and Data Structures'
      },
      {
        dashedName: 'the-odin-project',
        title: 'The Odin Project'
      }
    ]);
  });

  it('returns dashed names from mixed certification inputs', async () => {
    const result = await getDashedNamesURLs([
      'responsive-web-design-v9',
      1,
      '0'
    ]);

    expect(result).toEqual([
      'responsive-web-design-v9',
      'javascript-v9',
      'responsive-web-design-v9'
    ]);
  });

  it('returns readable names from mixed certification inputs', async () => {
    const result = await getNonDashedNamesURLs(['responsive-web-design-v9', 1]);

    expect(result).toEqual([
      'Responsive Web Design',
      'JavaScript Algorithms and Data Structures'
    ]);
  });

  it('names the changed field when a superblock has an unexpected shape', async () => {
    mockGraphQLBody({
      data: {
        superblocks: [{ dashedName: 42, name: 'Broken', isCertification: true }]
      }
    });

    await expect(fetchSuperblocksFromGraphQL()).rejects.toThrow(
      'Curriculum GraphQL response has an unexpected shape: superblocks[0].dashedName: Invalid input: expected string, received number'
    );
  });

  it('reports a clear error when the response has no superblocks list', async () => {
    mockGraphQLBody({ data: { superBlocks: [] } });

    await expect(fetchSuperblocksFromGraphQL()).rejects.toThrow(
      'Curriculum GraphQL response has an unexpected shape: superblocks:'
    );
  });

  it('reports a clear error when the response has no data', async () => {
    mockGraphQLBody({});

    await expect(fetchAllSuperblocksWithBlocksFromGraphQL()).rejects.toThrow(
      'Curriculum GraphQL response has an unexpected shape: (root):'
    );
  });

  it('does not cache an empty superblocks list', async () => {
    mockGraphQLBody({ data: { superblocks: [] } });
    await expect(fetchSuperblocksFromGraphQL()).resolves.toEqual([]);

    mockGraphQLBody(mockGraphQLResponse);
    await expect(fetchSuperblocksFromGraphQL()).resolves.toHaveLength(3);
  });

  it('builds legacy-compatible block payload from GraphQL', async () => {
    const result = await getSuperBlockJsons(['responsive-web-design-v9']);

    expect(result).toEqual([
      {
        'responsive-web-design-v9': {
          blocks: {
            'learn-html': {
              challenges: {
                name: 'Learn HTML',
                order: 0,
                challengeOrder: ['a1']
              }
            }
          }
        }
      }
    ]);
  });

  it('gives every curriculum request a 10 second timeout', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');

    await fetchSuperblocksFromGraphQL();
    await fetchSuperblocksWithBlocksFromGraphQL();
    await fetchAllSuperblocksWithBlocksFromGraphQL();

    expect(fetchMock).toHaveBeenCalledTimes(3);
    for (const [, options] of fetchMock.mock.calls) {
      expect(options.signal).toBeInstanceOf(AbortSignal);
    }
    expect(timeoutSpy.mock.calls).toEqual([[10_000], [10_000], [10_000]]);
  });

  it('does not cache a failed request', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));

    await expect(fetchSuperblocksFromGraphQL()).rejects.toThrow('fetch failed');
    await expect(fetchSuperblocksFromGraphQL()).resolves.toHaveLength(3);
  });
});
