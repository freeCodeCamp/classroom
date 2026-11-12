import { z } from 'zod';
import { parseResponse } from './parseResponse';
import type {
  FccUserDataByUserId,
  FccUserDataResponse,
  FccUserIdResponse
} from '../types/student';

const MAX_USER_IDS_PER_REQUEST = 50;

// Shapes of the freeCodeCamp API responses that Classroom reads.
const userIdResponseSchema = z.object({
  // Empty string when the user has not opted into classroom mode.
  userId: z.string()
});

const userDataResponseSchema = z.object({
  data: z.record(
    z.string(),
    z.array(
      z.object({
        id: z.string(),
        challengeName: z.string().optional(),
        completedDate: z.number(),
        files: z.array(z.unknown()).optional()
      })
    )
  )
});

function getFccApiUrl(): string | undefined {
  return process.env.FCC_API_URL;
}

function getHeaders(): Record<string, string> {
  const token = process.env.TPA_API_BEARER_TOKEN;
  if (!token) {
    throw new Error('TPA_API_BEARER_TOKEN is not set');
  }
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`
  };
}

/**
 * Look up a freeCodeCamp user ID by email.
 * Only returns a userId for users who have opted into classroom mode.
 *
 * @param {string} email
 * @returns {Promise<{userId: string}>} userId is empty string if not found
 */
export async function fetchUserIdByEmail(
  email: string
): Promise<FccUserIdResponse> {
  const res = await fetch(`${getFccApiUrl()}/apps/classroom/get-user-id`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ email })
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    console.error(
      'get-user-id failed',
      res.status,
      body.error || res.statusText
    );
    throw new Error('Failed to look up fCC user ID');
  }

  return parseResponse(
    userIdResponseSchema,
    await res.json(),
    'freeCodeCamp API get-user-id'
  );
}

/**
 * Fetch challenge completion data for an array of fCC user IDs.
 * Automatically batches requests when there are more than 50 IDs.
 *
 * @param {string[]} userIds - Array of fCC user ObjectIDs
 * @returns {Promise<{data: Object.<string, Array<{id: string, completedDate: number}>>}>}
 */
export async function fetchUserData(
  userIds: string[] | null | undefined
): Promise<FccUserDataResponse> {
  if (!userIds || userIds.length === 0) {
    return { data: {} };
  }

  // Batch into chunks of 50
  const chunks: string[][] = [];
  for (let i = 0; i < userIds.length; i += MAX_USER_IDS_PER_REQUEST) {
    chunks.push(userIds.slice(i, i + MAX_USER_IDS_PER_REQUEST));
  }

  const results = await Promise.all(
    chunks.map(async (chunk): Promise<FccUserDataResponse> => {
      const res = await fetch(
        `${getFccApiUrl()}/apps/classroom/get-user-data`,
        {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify({ userIds: chunk })
        }
      );

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        console.error(
          'get-user-data failed',
          res.status,
          body.error || res.statusText
        );
        throw new Error('Failed to fetch student data from fCC API');
      }

      return parseResponse(
        userDataResponseSchema,
        await res.json(),
        'freeCodeCamp API get-user-data'
      );
    })
  );

  // Merge all batch results into a single data object
  const merged: FccUserDataByUserId = {};
  for (const result of results) {
    Object.assign(merged, result.data);
  }

  return { data: merged };
}
