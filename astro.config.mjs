import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

export default defineConfig({
  site: 'https://festi.satortenet.com',
  output: 'static',
  trailingSlash: 'never',
  integrations: [react()],
  build: {
    format: 'directory',
  },
});
