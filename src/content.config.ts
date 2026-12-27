import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    category: z.string(),
    publishedAt: z.string(),
    updatedAt: z.string(),
    author: z.string(),
    readingMinutes: z.number().int().positive(),
    sources: z.array(
      z.object({
        label: z.string(),
        url: z.string().url(),
      }),
    ),
    ctaLabel: z.string(),
    ctaHref: z.string(),
  }),
});

export const collections = { blog };
