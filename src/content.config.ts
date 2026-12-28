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
    coverImage: z.string(),
    coverAlt: z.string(),
    sources: z.array(
      z.object({
        label: z.string(),
        url: z.string().url(),
      }),
    ),
    faqItems: z
      .array(
        z.object({
          question: z.string(),
          answer: z.string(),
        }),
      )
      .optional()
      .default([]),
    ctaLabel: z.string(),
    ctaHref: z.string(),
  }),
});

export const collections = { blog };
