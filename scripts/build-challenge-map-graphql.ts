import { writeFile, mkdir } from 'fs/promises';
import { dirname } from 'path';
import { fileURLToPath } from 'url';
import type {
  ChallengeMap,
  ChallengeMapQueryData
} from '../types/challengeMap.ts';
import { CURRICULUM_GRAPHQL_ENDPOINT } from '../util/curriculum/constants.ts';
import { postCurriculumQuery } from '../util/curriculum/postCurriculumQuery.ts';
import { challengeMapQueryDataSchema } from '../util/curriculum/responseSchemas.ts';
import { parseResponse } from '../util/parseResponse.ts';

/**
 * Build challenge map from freeCodeCamp GraphQL Curriculum Database
 *
 * This script fetches the complete curriculum structure from the GraphQL API
 * and generates a flat lookup map for challenge resolution.
 *
 * Output format:
 * {
 *   "challengeId": {
 *     "superblocks": ["superblock-dashed-name", ...],
 *     "blocks": ["block-dashed-name", ...],
 *     "name": "Challenge Title"
 *   }
 * }
 *
 * Notes:
 * - Challenges may appear in multiple superblocks/blocks; the script records
 *   all occurrences as arrays. Consumers that need a single canonical
 *   superblock/block (e.g., dashboard grouping) should use the first array
 *   element as the canonical value.
 */

// This query returns every challenge, so it gets more time than the app's
// 10 second limit. Without a limit, a stalled server holds CI for ~5 minutes.
export const REQUEST_TIMEOUT_MS = 60_000;
const OUTPUT_PATH = fileURLToPath(
  new URL('../data/challengeMap.json', import.meta.url)
);

const CHALLENGE_MAP_QUERY = `
  query GetChallengeMap {
    superblocks {
      dashedName
      name
      isCertification
      blockObjects {
        dashedName
        name
        challengeOrder {
          id
          title
        }
      }
    }
  }
`;

/**
 * Fetch curriculum data from GraphQL API
 */
export async function fetchCurriculumData(): Promise<ChallengeMapQueryData> {
  console.log('🔄 Fetching curriculum from GraphQL API...');
  console.log(`   Endpoint: ${CURRICULUM_GRAPHQL_ENDPOINT}`);

  const data = await postCurriculumQuery(
    CHALLENGE_MAP_QUERY,
    REQUEST_TIMEOUT_MS
  );
  return parseResponse(challengeMapQueryDataSchema, data, 'Curriculum GraphQL');
}

/**
 * Transform GraphQL response into flat challenge map
 *
 * Structure:
 * {
 *   "challengeId": {
 *     "superblocks": ["superblock-dashed-name", ...],
 *     "blocks": ["block-dashed-name", ...],
 *     "name": "Challenge Title"
 *   }
 * }
 *
 * Note: Challenges may appear in multiple superblocks/blocks, so every
 * association is recorded. Consumers that need a single location treat the
 * first element of each array as canonical
 * (see util/challengeMapHelpers.js).
 */
function buildChallengeMap(data: ChallengeMapQueryData): ChallengeMap {
  console.log('🔨 Building challenge map...');

  const challengeMap: ChallengeMap = {};
  let totalChallenges = 0;
  let certificationCount = 0;
  let nonCertificationCount = 0;
  let duplicateCount = 0;

  for (const superblock of data.superblocks) {
    const superblockDashedName = superblock.dashedName;
    const isCertification = superblock.isCertification;

    if (isCertification) {
      certificationCount++;
    } else {
      nonCertificationCount++;
    }

    for (const block of superblock.blockObjects) {
      const blockDashedName = block.dashedName;

      for (const challenge of block.challengeOrder) {
        const challengeId = challenge.id;

        if (challengeMap[challengeId]) {
          // Add superblock if not already present
          if (
            !challengeMap[challengeId].superblocks.includes(
              superblockDashedName
            )
          ) {
            challengeMap[challengeId].superblocks.push(superblockDashedName);
          }
          // Add block if not already present
          if (!challengeMap[challengeId].blocks.includes(blockDashedName)) {
            challengeMap[challengeId].blocks.push(blockDashedName);
          }
          duplicateCount++;
        } else {
          // First time seeing this challenge - create new entry
          challengeMap[challengeId] = {
            superblocks: [superblockDashedName],
            blocks: [blockDashedName],
            name: challenge.title
          };
        }

        totalChallenges++;
      }
    }
  }

  const uniqueChallenges = Object.keys(challengeMap).length;

  console.log(`   ✅ Processed ${data.superblocks.length} superblocks`);
  console.log(`      - ${certificationCount} certifications`);
  console.log(`      - ${nonCertificationCount} non-certifications`);
  console.log(`   ✅ Processed ${totalChallenges} challenge occurrences`);
  console.log(`      - ${uniqueChallenges} unique challenges`);
  console.log(`      - ${duplicateCount} shared across multiple superblocks`);

  return challengeMap;
}

/**
 * Main execution
 */
async function buildChallengeMapFromGraphQL(): Promise<void> {
  try {
    console.log('🚀 Starting challenge map build from GraphQL...\n');

    // Fetch data from GraphQL API
    const data = await fetchCurriculumData();

    // Transform into flat challenge map
    const challengeMap = buildChallengeMap(data);

    // Ensure output directory exists
    await mkdir(dirname(OUTPUT_PATH), { recursive: true });

    // Write to file
    console.log(`\n💾 Writing challenge map to ${OUTPUT_PATH}...`);
    await writeFile(OUTPUT_PATH, JSON.stringify(challengeMap, null, 2));

    console.log('✅ Challenge map successfully generated!\n');
    console.log(`   File: ${OUTPUT_PATH}`);
    console.log(`   Size: ${Object.keys(challengeMap).length} challenges`);
  } catch (err) {
    console.error('❌ Error building challenge map:', err);
    process.exit(1);
  }
}

// Run only when Node runs this file, not when a test imports it.
if (import.meta.main) {
  buildChallengeMapFromGraphQL();
}
