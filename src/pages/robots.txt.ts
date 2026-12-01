import type { APIRoute } from 'astro';

const robotsTxt = `User-agent: *
Allow: /

Sitemap: https://meridianstitchworks.com/sitemap-index.xml
`;

export const GET: APIRoute = () => {
  return new Response(robotsTxt, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
    },
  });
};
