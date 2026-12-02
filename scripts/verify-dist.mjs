import fs from 'node:fs';
import path from 'node:path';

const clientDir = path.resolve('dist/client');
const distDir = fs.existsSync(clientDir) ? clientDir : path.resolve('dist');

function serverRedirectDeclared(route, destination) {
  const serverDir = path.resolve('dist/server');
  if (!fs.existsSync(serverDir)) return false;
  const blob = fs.readdirSync(serverDir)
    .filter((name) => name.startsWith('manifest') && name.endsWith('.mjs'))
    .map((name) => fs.readFileSync(path.join(serverDir, name), 'utf8'))
    .join('\n');
  if (blob.includes(`"route":"${route}"`) && blob.includes(`"destination":"${destination}"`)) {
    return true;
  }
  // Page-level Astro.redirect(..., 301) is compiled into the SSR module.
  // The node adapter does not copy that status into routeData.redirect.
  const pagesDir = path.join(serverDir, 'pages');
  if (!fs.existsSync(pagesDir)) return false;
  const slashUrl = route.endsWith('/') ? route : `${route}/`;
  return fs.readdirSync(pagesDir)
    .filter((name) => name.endsWith('.mjs'))
    .some((name) => {
      const src = fs.readFileSync(path.join(pagesDir, name), 'utf8');
      return src.includes('const prerender = false')
        && src.includes(`const $$url = "${slashUrl}"`)
        && src.includes(`redirect("${destination}", 301)`);
    });
}

const checkPages = [
  'index.html',
  'get-a-quote/index.html',
  'embroidery-digitizing/index.html',
  'cap-digitizing/index.html',
  '3d-puff-digitizing/index.html',
  'left-chest-digitizing/index.html',
  'jacket-back-digitizing/index.html',
  'applique-digitizing/index.html',
  'chenille-digitizing/index.html',
  'patch-digitizing/index.html',
  'file-conversion-editing/index.html',
  'custom-patches/index.html',
  'embroidered-patches/index.html',
  'woven-patches/index.html',
  'chenille-patches/index.html',
  'pvc-patches/index.html',
  'wholesale-patches/index.html',
  'vector-art-services/index.html',
  'how-it-works/index.html',
  'pricing/index.html',
  'portfolio/index.html',
  'resources/index.html',
  'about/index.html',
  'contact/index.html',
  'privacy-policy/index.html',
  'terms-and-conditions/index.html',
  'fulfillment-policy/index.html'
];

let hasErrors = false;

for (const p of checkPages) {
  const fullPath = path.join(distDir, p);
  if (!fs.existsSync(fullPath)) {
    console.error(`MISSING FILE: ${p}`);
    hasErrors = true;
    continue;
  }
  const html = fs.readFileSync(fullPath, 'utf8');
  const h1Matches = html.match(/<h1[^>]*>[\s\S]*?<\/h1>/gi) || [];
  const titleMatch = html.match(/<title[^>]*>(.*?)<\/title>/i);
  const metaDescMatch = html.match(/<meta[^>]+name="description"[^>]+content="([^"]*)"/i);
  const canonicalMatch = html.match(/<link[^>]+rel="canonical"[^>]+href="([^"]*)"/i);
  const schemaMatches = html.match(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi) || [];

  const h1Text = h1Matches.length > 0 ? h1Matches[0].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : 'MISSING';
  const titleText = titleMatch ? titleMatch[1] : 'MISSING';
  const canonicalText = canonicalMatch ? canonicalMatch[1] : 'MISSING';

  if (h1Matches.length !== 1) {
    console.error(`[FAIL] ${p}: Expected 1 H1, found ${h1Matches.length}`);
    hasErrors = true;
  }
  if (!titleMatch) {
    console.error(`[FAIL] ${p}: Missing title tag`);
    hasErrors = true;
  }
  if (!metaDescMatch) {
    console.error(`[FAIL] ${p}: Missing meta description`);
    hasErrors = true;
  }
  if (!canonicalMatch) {
    console.error(`[FAIL] ${p}: Missing canonical tag`);
    hasErrors = true;
  }
  if (schemaMatches.length === 0) {
    console.error(`[FAIL] ${p}: Missing schema.org json-ld`);
    hasErrors = true;
  }

  // Validate JSON inside schemas
  for (const s of schemaMatches) {
    const jsonStr = s.replace(/<script[^>]*>/i, '').replace(/<\/script>/i, '').trim();
    try {
      JSON.parse(jsonStr);
    } catch (e) {
      console.error(`[FAIL] ${p}: Invalid JSON-LD schema:`, e.message);
      hasErrors = true;
    }
  }

  console.log(`[PASS] ${p} -> H1: "${h1Text.substring(0, 45)}..." | Title: "${titleText.substring(0, 35)}..." | Canonical: ${canonicalText} | Schemas: ${schemaMatches.length}`);
}

// Check redirect page for legacy /quote/ -> /get-a-quote/
const quoteRedirectFile = path.join(distDir, 'quote/index.html');
if (fs.existsSync(quoteRedirectFile)) {
  const redirectHtml = fs.readFileSync(quoteRedirectFile, 'utf8');
  if (redirectHtml.includes('url=/get-a-quote/')) {
    console.log('[PASS] quote/index.html properly configured as 301 alias redirect to /get-a-quote/');
  } else {
    console.error('[FAIL] quote/index.html missing redirect to /get-a-quote/');
    hasErrors = true;
  }
} else if (serverRedirectDeclared('/quote', '/get-a-quote/')) {
  console.log('[PASS] /quote/ is a server 301 to /get-a-quote/');
} else {
  console.error('[FAIL] /quote/ is neither an HTML redirect nor a server 301 to /get-a-quote/');
  hasErrors = true;
}

// Check redirect page for legacy /terms/ -> /terms-and-conditions/
const termsRedirectFile = path.join(distDir, 'terms/index.html');
if (fs.existsSync(termsRedirectFile)) {
  const redirectHtml = fs.readFileSync(termsRedirectFile, 'utf8');
  if (redirectHtml.includes('url=/terms-and-conditions/')) {
    console.log('[PASS] terms/index.html properly configured as 301 alias redirect to /terms-and-conditions/');
  } else {
    console.error('[FAIL] terms/index.html missing redirect to /terms-and-conditions/');
    hasErrors = true;
  }
} else if (serverRedirectDeclared('/terms', '/terms-and-conditions/')) {
  console.log('[PASS] /terms/ is a server 301 to /terms-and-conditions/');
} else {
  console.error('[FAIL] /terms/ is neither an HTML redirect nor a server 301 to /terms-and-conditions/');
  hasErrors = true;
}

// Check sitemap
const sitemap0Path = path.join(distDir, 'sitemap-0.xml');
if (fs.existsSync(sitemap0Path)) {
  const sitemapContent = fs.readFileSync(sitemap0Path, 'utf8');
  if (!sitemapContent.includes('/get-a-quote/')) {
    console.error('[FAIL] sitemap-0.xml missing canonical route /get-a-quote/');
    hasErrors = true;
  } else {
    console.log('[PASS] sitemap-0.xml correctly includes canonical route /get-a-quote/');
  }

  if (!sitemapContent.includes('/terms-and-conditions/')) {
    console.error('[FAIL] sitemap-0.xml missing canonical route /terms-and-conditions/');
    hasErrors = true;
  } else {
    console.log('[PASS] sitemap-0.xml correctly includes canonical route /terms-and-conditions/');
  }

  // Ensure legacy redirected routes are excluded
  const locs = (sitemapContent.match(/<loc>(.*?)<\/loc>/g) || []).map(l => l.replace(/<\/?loc>/g, ''));
  const hasLegacyQuote = locs.some(loc => {
    try {
      return new URL(loc).pathname === '/quote/';
    } catch {
      return loc.endsWith('/quote/');
    }
  });
  const hasLegacyTerms = locs.some(loc => {
    try {
      return new URL(loc).pathname === '/terms/';
    } catch {
      return loc.endsWith('/terms/');
    }
  });

  if (hasLegacyQuote) {
    console.error('[FAIL] sitemap-0.xml includes legacy redirected route /quote/');
    hasErrors = true;
  } else {
    console.log('[PASS] sitemap-0.xml correctly excludes legacy redirected route /quote/');
  }

  if (hasLegacyTerms) {
    console.error('[FAIL] sitemap-0.xml includes legacy redirected route /terms/');
    hasErrors = true;
  } else {
    console.log('[PASS] sitemap-0.xml correctly excludes legacy redirected route /terms/');
  }

  const uniqueLocs = new Set(locs);
  if (locs.length !== uniqueLocs.size) {
    console.error(`[FAIL] Duplicate URLs in sitemap! Total: ${locs.length}, Unique: ${uniqueLocs.size}`);
    hasErrors = true;
  } else {
    console.log(`[PASS] sitemap-0.xml contains ${uniqueLocs.size} unique commercial URLs with 0 duplicates.`);
  }
}

const robotsPath = path.join(distDir, 'robots.txt');
if (fs.existsSync(robotsPath)) {
  console.log('[PASS] robots.txt exists:\n' + fs.readFileSync(robotsPath, 'utf8').trim());
} else {
  console.error('[FAIL] robots.txt missing');
  hasErrors = true;
}

const sitemapPath = path.join(distDir, 'sitemap-index.xml');
if (fs.existsSync(sitemapPath)) {
  console.log('[PASS] sitemap-index.xml exists');
} else {
  console.error('[FAIL] sitemap-index.xml missing');
  hasErrors = true;
}

if (hasErrors) {
  process.exit(1);
} else {
  console.log('\n[SUCCESS] All distribution files, redirects, sitemaps, and schemas verified successfully!');
}
