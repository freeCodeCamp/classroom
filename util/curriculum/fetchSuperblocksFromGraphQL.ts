import {
  CURRICULUM_REQUEST_TIMEOUT_MS,
  LEGACY_SUPERBLOCK_DASHED_NAMES,
  INTERVIEW_PREP_SUPERBLOCK_DASHED_NAMES
} from './constants';
import { postCurriculumQuery } from './postCurriculumQuery';
import { superblocksQueryDataSchema } from './responseSchemas';
import { parseResponse } from '../parseResponse';
import type { Superblock, SuperblockWithTitle } from '../../types/curriculum';

const SUPERBLOCKS_QUERY = `
  query GetSuperblocksForClassroom {
    superblocks {
      dashedName
      name
      isCertification
    }
  }
`;

const SUPERBLOCKS_WITH_BLOCKS_QUERY = `
  query GetSuperblocksWithBlocksForClassroom {
    superblocks {
      dashedName
      name
      isCertification
      blockObjects {
        dashedName
        name
        challengeOrder {
          id
        }
      }
    }
  }
`;

let superblocksCache: SuperblockWithTitle[] | null = null;
let superblocksWithBlocksCache: SuperblockWithTitle[] | null = null;
let allSuperblocksWithBlocksCache: Superblock[] | null = null;

function removeLegacySuperblocks(
  superblocks: Superblock[]
): SuperblockWithTitle[] {
  return superblocks
    .filter(superblock => {
      if (LEGACY_SUPERBLOCK_DASHED_NAMES.has(superblock.dashedName)) {
        return false;
      }

      const isCertification = Boolean(superblock.isCertification);
      const isInterviewPrepException =
        INTERVIEW_PREP_SUPERBLOCK_DASHED_NAMES.has(superblock.dashedName);

      return isCertification || isInterviewPrepException;
    })
    .map(superblock => ({
      ...superblock,
      title: superblock.title || superblock.name || superblock.dashedName
    }));
}

async function requestSuperblocks(query: string): Promise<Superblock[]> {
  const data = await postCurriculumQuery(query, CURRICULUM_REQUEST_TIMEOUT_MS);
  return parseResponse(superblocksQueryDataSchema, data, 'Curriculum GraphQL')
    .superblocks;
}

export async function fetchSuperblocksFromGraphQL(): Promise<
  SuperblockWithTitle[]
> {
  if (superblocksCache) {
    return superblocksCache;
  }

  const superblocks = removeLegacySuperblocks(
    await requestSuperblocks(SUPERBLOCKS_QUERY)
  );
  // An empty list is cached only until the next request, so one bad
  // response does not hide the certifications until the server restarts.
  if (superblocks.length > 0) superblocksCache = superblocks;
  return superblocks;
}

export async function fetchSuperblocksWithBlocksFromGraphQL(): Promise<
  SuperblockWithTitle[]
> {
  if (superblocksWithBlocksCache) {
    return superblocksWithBlocksCache;
  }

  const superblocks = removeLegacySuperblocks(
    await requestSuperblocks(SUPERBLOCKS_WITH_BLOCKS_QUERY)
  );
  if (superblocks.length > 0) superblocksWithBlocksCache = superblocks;
  return superblocks;
}

/**
 * Fetches all superblocks with blocks from GraphQL without filtering legacy superblocks.
 * Used by the dashboard to fetch blocks for legacy superblocks that are merged
 * into v9 superblocks (e.g. back-end-development-and-apis into back-end-development-and-apis-v9).
 */
export async function fetchAllSuperblocksWithBlocksFromGraphQL(): Promise<
  Superblock[]
> {
  if (allSuperblocksWithBlocksCache) {
    return allSuperblocksWithBlocksCache;
  }

  const superblocks = await requestSuperblocks(SUPERBLOCKS_WITH_BLOCKS_QUERY);
  if (superblocks.length > 0) allSuperblocksWithBlocksCache = superblocks;
  return superblocks;
}

export function clearSuperblocksCache(): void {
  superblocksCache = null;
  superblocksWithBlocksCache = null;
  allSuperblocksWithBlocksCache = null;
}
