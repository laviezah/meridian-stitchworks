import { defineConfig } from 'astro/config';
import tailwind from '@astrojs/tailwind';
import sitemap from '@astrojs/sitemap';

// https://astro.build/config
export default defineConfig({
  site: 'https://meridianstitchworks.com',
  trailingSlash: 'always',
  redirects: {
    '/quote': '/get-a-quote',
    '/terms': '/terms-and-conditions',
  },
  integrations: [
    tailwind({
      applyBaseStyles: false,
    }),
    sitemap({
      filter: (page) => {
        if (page.includes('/admin') || page.includes('/drafts')) return false;
        try {
          const pathname = new URL(page).pathname;
          if (pathname === '/quote/' || pathname === '/quote' || pathname === '/terms/' || pathname === '/terms') {
            return false;
          }
        } catch {
          if (page.endsWith('/quote/') || page.endsWith('/quote') || page.endsWith('/terms/') || page.endsWith('/terms')) {
            return false;
          }
        }
        return true;
      },
    }),
  ],
});
