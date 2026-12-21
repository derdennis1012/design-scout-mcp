import { z } from 'zod';

const KINDS = ['screens', 'flows', 'websites', 'components', 'images', 'styles', 'icons', 'fonts', 'palettes', 'code-components', 'design-systems', '3d-assets', 'emoji'] as const;

export const licenseSchema = z
  .object({
    id: z.string().optional().describe('Short id, for example "by-sa" or "cc0".'),
    name: z.string().describe('License name, for example "CC BY-SA 4.0".'),
    url: z.string().optional().describe('http(s) link to the license text.'),
    commercial_use: z.union([z.boolean(), z.literal('unknown')]).optional().describe('"unknown" means the license is not known well enough to decide: do not assume it is allowed.'),
    attribution_required: z.boolean().optional(),
  })
  .describe('Normalized license of the item.');

export const itemSchema = z.looseObject({
  source: z.string(),
  kind: z.enum(KINDS),
  title: z.string(),
  url: z.string().describe('Original page on the source.'),
  image_url: z.string().optional(),
  thumbnail_url: z.string().optional(),
  attribution: z.string().describe('Credit text to show next to the result.'),
  license: licenseSchema.optional(),
  tags: z.array(z.string()),
  platform: z.string().optional(),
  description: z.string().optional(),
  id: z.string().optional(),
  also_in: z.array(z.string()).optional().describe('Other sources that returned the same item.'),
  extra: z.record(z.string(), z.unknown()).optional().describe('Source-specific fields.'),
});

export const sourceReportSchema = z.object({
  ok: z.boolean(),
  count: z.number(),
  error: z.string().optional(),
  filtered_out: z.number().optional().describe('Results dropped by the license filter (only while a license filter is active).'),
  license_filter: z.enum(['upstream+local', 'local']).optional().describe('"local" means the source cannot filter by license itself.'),
});

/** Shape of every fan-out search answer (search_inspiration, search_images, search_icons and the other search tools). */
export const searchOutputShape = {
  notice: z.string(),
  query: z.string(),
  kind: z.enum([...KINDS, 'any']),
  results: z.array(itemSchema),
  sources: z.record(z.string(), sourceReportSchema),
  skipped: z.array(z.object({ id: z.string(), state: z.string(), reason: z.string().optional() })),
  deduplicated: z.number(),
  filtered_out: z.number().optional().describe('Results dropped by the license filter, over all sources (only while a license filter is active).'),
  hint: z.string().optional(),
};
