import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://seo-livre.clarinsantista.workers.dev',
  integrations: [sitemap()],
  build: { inlineStylesheets: 'auto' },
});
