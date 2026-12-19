import { z } from 'zod';

// Shapes of the curriculum GraphQL responses that Classroom reads.
// Fields we do not use are not listed, and zod drops them.
// This file only imports zod, so scripts run by Node can import it too.

const challengeOrderItemSchema = z.object({
  id: z.string(),
  title: z.string().optional()
});

const blockObjectSchema = z.object({
  dashedName: z.string(),
  name: z.string(),
  order: z.number().optional(),
  challengeOrder: z.array(challengeOrderItemSchema)
});

const superblockSchema = z.object({
  dashedName: z.string(),
  name: z.string(),
  // The API can return null here. The app treats null as missing.
  title: z
    .string()
    .nullish()
    .transform(title => title ?? undefined),
  isCertification: z.boolean(),
  blockObjects: z.array(blockObjectSchema).optional()
});

/** Response to the superblocks queries in fetchSuperblocksFromGraphQL.ts. */
export const superblocksQueryDataSchema = z.object({
  superblocks: z.array(superblockSchema)
});

/**
 * Response to the challenge map query in scripts/build-challenge-map-graphql.ts.
 * The map needs every block and every challenge title.
 */
export const challengeMapQueryDataSchema = z.object({
  superblocks: z.array(
    superblockSchema.extend({
      blockObjects: z.array(
        blockObjectSchema.extend({
          challengeOrder: z.array(
            challengeOrderItemSchema.extend({ title: z.string() })
          )
        })
      )
    })
  )
});
