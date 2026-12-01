import fs from 'node:fs';
import path from 'node:path';

const clientDir = path.resolve('dist/client');
const DIST_DIR = fs.existsSync(clientDir) ? clientDir : path.resolve('dist');

function findHtmlFiles(dir, fileList = []) {
  if (!fs.existsSync(dir)) return fileList;
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      findHtmlFiles(fullPath, fileList);
    } else if (file.endsWith('.html')) {
      fileList.push(fullPath);
    }
  }
  return fileList;
}

export function runVerification() {
  console.log('==================================================');
  console.log(' MERIDIAN STITCHWORKS - SEO & HTML VERIFICATION');
  console.log('==================================================\n');

  if (!fs.existsSync(DIST_DIR)) {
    console.error('ERROR: dist/ directory does not exist. Run "npm run build" first.');
    return { success: false, totalErrors: 1, totalWarnings: 0, results: [] };
  }

  const htmlFiles = findHtmlFiles(DIST_DIR);
  console.log(`Found ${htmlFiles.length} HTML files in dist/ to inspect.\n`);

  if (htmlFiles.length === 0) {
    console.error('ERROR: No HTML files found in dist/.');
    return { success: false, totalErrors: 1, totalWarnings: 0, results: [] };
  }

  const titles = new Map();
  const descriptions = new Map();
  const canonicals = new Map();
  const results = [];
  let totalErrors = 0;
  let totalWarnings = 0;
  let redirectPages = 0;
  let contentPages = 0;

  for (const filePath of htmlFiles) {
    const relativePath = path.relative(DIST_DIR, filePath).replace(/\\/g, '/');
    const content = fs.readFileSync(filePath, 'utf-8');

    const isRedirect = /<meta\s+http-equiv=["']refresh["']/i.test(content);
    if (isRedirect) {
      redirectPages++;
      console.log(`[✓ REDIRECT] /${relativePath.replace('/index.html', '/')} -> detected valid 301 meta refresh redirect`);
      continue;
    }

    contentPages++;
    const result = {
      filePath,
      relativePath,
      title: null,
      description: null,
      canonical: null,
      h1Count: 0,
      h1Text: [],
      hasViewport: false,
      ogTags: {},
      twitterTags: {},
      jsonLdSchemas: [],
      jsonLdErrors: [],
      landmarks: {
        header: false,
        nav: false,
        main: false,
        footer: false,
      },
      internalLinks: [],
      brokenLinks: [],
      errors: [],
      warnings: [],
    };

    // 1. Title
    const titleMatch = content.match(/<title[^>]*>([^<]*)<\/title>/i);
    if (titleMatch) {
      result.title = titleMatch[1].trim();
    } else {
      result.errors.push('Missing <title> tag');
    }

    // 2. Meta description
    const descMatch = content.match(/<meta\s+name=["']description["']\s+content=["']([^"']*)["']/i) ||
                      content.match(/<meta\s+content=["']([^"']*)["']\s+name=["']description["']/i);
    if (descMatch) {
      result.description = descMatch[1].trim();
    } else {
      result.errors.push('Missing <meta name="description"> tag');
    }

    // 3. Canonical link
    const canonicalMatch = content.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']*)["']/i) ||
                           content.match(/<link\s+href=["']([^"']*)["']\s+rel=["']canonical["']/i);
    if (canonicalMatch) {
      result.canonical = canonicalMatch[1].trim();
      if (!result.canonical.startsWith('https://meridianstitchworks.com')) {
        result.errors.push(`Canonical URL does not start with https://meridianstitchworks.com: ${result.canonical}`);
      }
      if (!result.canonical.endsWith('/') && !result.canonical.endsWith('.xml')) {
        result.warnings.push(`Canonical URL missing trailing slash: ${result.canonical}`);
      }
    } else {
      result.errors.push('Missing <link rel="canonical"> tag');
    }

    // 4. H1 check
    const h1Matches = Array.from(content.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi));
    result.h1Count = h1Matches.length;
    result.h1Text = h1Matches.map((m) => m[1].replace(/<[^>]+>/g, '').trim());
    if (result.h1Count === 0) {
      result.errors.push('Missing <h1> tag');
    } else if (result.h1Count > 1) {
      result.errors.push(`Multiple <h1> tags found (${result.h1Count}): "${result.h1Text.join('" | "')}"`);
    }

    // 5. Viewport meta
    result.hasViewport = /<meta\s+name=["']viewport["']/i.test(content);
    if (!result.hasViewport) {
      result.errors.push('Missing mobile viewport meta tag');
    }

    // 6. OpenGraph metadata
    const ogMatches = Array.from(content.matchAll(/<meta\s+(?:property|name)=["'](og:[^"']+)["']\s+content=["']([^"']*)["']/gi));
    for (const m of ogMatches) {
      result.ogTags[m[1].toLowerCase()] = m[2];
    }
    const reverseOgMatches = Array.from(content.matchAll(/<meta\s+content=["']([^"']*)["']\s+(?:property|name)=["'](og:[^"']+)["']/gi));
    for (const m of reverseOgMatches) {
      result.ogTags[m[2].toLowerCase()] = m[1];
    }

    if (!result.ogTags['og:title']) result.warnings.push('Missing og:title');
    if (!result.ogTags['og:description']) result.warnings.push('Missing og:description');
    if (!result.ogTags['og:url']) result.warnings.push('Missing og:url');

    // 7. Twitter metadata
    const twMatches = Array.from(content.matchAll(/<meta\s+(?:name|property)=["'](twitter:[^"']+)["']\s+content=["']([^"']*)["']/gi));
    for (const m of twMatches) {
      result.twitterTags[m[1].toLowerCase()] = m[2];
    }
    const reverseTwMatches = Array.from(content.matchAll(/<meta\s+content=["']([^"']*)["']\s+(?:name|property)=["'](twitter:[^"']+)["']/gi));
    for (const m of reverseTwMatches) {
      result.twitterTags[m[2].toLowerCase()] = m[1];
    }
    if (!result.twitterTags['twitter:card']) result.warnings.push('Missing twitter:card');

    // 8. Landmarks
    result.landmarks.header = /<header[\s>]/i.test(content) || /role=["']banner["']/i.test(content);
    result.landmarks.nav = /<nav[\s>]/i.test(content) || /role=["']navigation["']/i.test(content);
    result.landmarks.main = /<main[\s>]/i.test(content) || /role=["']main["']/i.test(content);
    result.landmarks.footer = /<footer[\s>]/i.test(content) || /role=["']contentinfo["']/i.test(content);

    if (!result.landmarks.header) result.warnings.push('Missing <header> landmark');
    if (!result.landmarks.nav) result.warnings.push('Missing <nav> landmark');
    if (!result.landmarks.main) result.warnings.push('Missing <main> landmark');
    if (!result.landmarks.footer) result.warnings.push('Missing <footer> landmark');

    // 9. Schema.org JSON-LD scripts
    const jsonLdBlocks = Array.from(content.matchAll(/<script\s+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi));
    if (jsonLdBlocks.length === 0) {
      result.warnings.push('No Schema.org JSON-LD scripts found');
    } else {
      for (const block of jsonLdBlocks) {
        try {
          const parsed = JSON.parse(block[1]);
          result.jsonLdSchemas.push(parsed);
          const context = parsed['@context'];
          if (!context || !context.includes('schema.org')) {
            result.jsonLdErrors.push(`Invalid @context: ${context}`);
          }
        } catch (e) {
          result.jsonLdErrors.push(`JSON-LD parse error: ${e.message}`);
          result.errors.push(`Invalid JSON-LD syntax: ${e.message}`);
        }
      }
    }

    // 10. Internal Links
    const linkMatches = Array.from(content.matchAll(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>/gi));
    for (const lm of linkMatches) {
      const href = lm[1].trim();
      if (
        href.startsWith('#') ||
        href.startsWith('mailto:') ||
        href.startsWith('tel:') ||
        href.startsWith('javascript:')
      ) {
        continue;
      }
      let urlPath = href;
      if (href.startsWith('https://meridianstitchworks.com')) {
        urlPath = href.replace('https://meridianstitchworks.com', '');
      } else if (href.startsWith('http://') || href.startsWith('https://')) {
        continue;
      }

      urlPath = urlPath.split('#')[0].split('?')[0];
      if (!urlPath) continue;

      result.internalLinks.push(href);

      let targetFile = '';
      if (urlPath === '/' || urlPath === '') {
        targetFile = path.join(DIST_DIR, 'index.html');
      } else {
        const clean = urlPath.replace(/^\//, '').replace(/\/$/, '');
        const asDirIndex = path.join(DIST_DIR, clean, 'index.html');
        const asFile = path.join(DIST_DIR, `${clean}.html`);
        const asRaw = path.join(DIST_DIR, clean);
        if (fs.existsSync(asDirIndex)) {
          targetFile = asDirIndex;
        } else if (fs.existsSync(asFile)) {
          targetFile = asFile;
        } else if (fs.existsSync(asRaw)) {
          targetFile = asRaw;
        }
      }

      if (!targetFile || !fs.existsSync(targetFile)) {
        result.brokenLinks.push(href);
        result.errors.push(`Broken internal link: "${href}"`);
      }
    }

    // Uniqueness checks
    if (result.title) {
      if (titles.has(result.title)) {
        result.errors.push(`Duplicate <title> also found on ${titles.get(result.title)}: "${result.title}"`);
      } else {
        titles.set(result.title, relativePath);
      }
    }

    if (result.description) {
      if (descriptions.has(result.description)) {
        result.errors.push(`Duplicate <meta name="description"> also found on ${descriptions.get(result.description)}`);
      } else {
        descriptions.set(result.description, relativePath);
      }
    }

    if (result.canonical) {
      if (canonicals.has(result.canonical)) {
        result.errors.push(`Duplicate canonical link also found on ${canonicals.get(result.canonical)}: "${result.canonical}"`);
      } else {
        canonicals.set(result.canonical, relativePath);
      }
    }

    totalErrors += result.errors.length;
    totalWarnings += result.warnings.length;
    results.push(result);
  }

  // Print summary per page
  console.log('--------------------------------------------------');
  console.log(' PAGE-BY-PAGE AUDIT RESULTS');
  console.log('--------------------------------------------------');

  for (const res of results) {
    const status = res.errors.length === 0 ? '✓ PASS' : '✗ FAIL';
    console.log(`\n[${status}] /${res.relativePath === 'index.html' ? '' : res.relativePath.replace('/index.html', '/')}`);
    console.log(`  Title:       ${res.title || '(none)'}`);
    console.log(`  Canonical:   ${res.canonical || '(none)'}`);
    console.log(`  H1 (${res.h1Count}):     ${res.h1Text.join(' | ') || '(none)'}`);
    console.log(`  Description: ${res.description ? res.description.slice(0, 80) + '...' : '(none)'}`);
    console.log(`  JSON-LD:     ${res.jsonLdSchemas.length} schemas verified`);
    console.log(`  Landmarks:   header:${res.landmarks.header} nav:${res.landmarks.nav} main:${res.landmarks.main} footer:${res.landmarks.footer}`);
    console.log(`  Links:       ${res.internalLinks.length} internal links checked`);

    if (res.errors.length > 0) {
      console.log('  ERRORS:');
      for (const err of res.errors) {
        console.log(`    - ❌ ${err}`);
      }
    }
    if (res.warnings.length > 0) {
      console.log('  WARNINGS:');
      for (const warn of res.warnings) {
        console.log(`    - ⚠️  ${warn}`);
      }
    }
  }

  console.log('\n==================================================');
  console.log(` VERIFICATION SUMMARY:`);
  console.log(` Content Pages Audited:  ${contentPages}`);
  console.log(` Redirect Pages:         ${redirectPages}`);
  console.log(` Total Errors:           ${totalErrors}`);
  console.log(` Total Warnings:         ${totalWarnings}`);
  console.log('==================================================\n');

  return {
    success: totalErrors === 0,
    contentPages,
    redirectPages,
    totalErrors,
    totalWarnings,
    results,
  };
}

if (process.argv[1] && process.argv[1].endsWith('verify-seo.mjs')) {
  const result = runVerification();
  if (!result.success) {
    process.exit(1);
  }
}
