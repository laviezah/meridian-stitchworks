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

const files = findHtmlFiles(DIST_DIR);
const allLinks = new Set();
const brokenLinks = [];

for (const f of files) {
  const content = fs.readFileSync(f, 'utf-8');
  const rel = path.relative(DIST_DIR, f).replace(/\\/g, '/');
  const matches = Array.from(content.matchAll(/<a\s+[^>]*href=["']([^"']+)["']/gi));
  
  for (const m of matches) {
    const href = m[1].trim();
    if (href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) continue;
    if (href.startsWith('http://') || href.startsWith('https://')) {
      if (!href.startsWith('https://meridianstitchworks.com')) continue;
    }
    
    let urlPath = href.replace('https://meridianstitchworks.com', '').split('#')[0].split('?')[0];
    if (!urlPath) continue;
    allLinks.add(urlPath);
    
    const clean = urlPath.replace(/^\//, '').replace(/\/$/, '');
    const targetIndex = path.join(DIST_DIR, clean, 'index.html');
    const targetHtml = path.join(DIST_DIR, `${clean}.html`);
    const rootIndex = path.join(DIST_DIR, 'index.html');
    
    const exists = (clean === '' && fs.existsSync(rootIndex)) || fs.existsSync(targetIndex) || fs.existsSync(targetHtml);
    if (!exists) {
      brokenLinks.push({ from: rel, href, urlPath });
    }
  }
}

console.log(`Total unique internal link destinations: ${allLinks.size}`);
console.log('Unique internal link paths:', Array.from(allLinks).sort());
console.log(`Total broken link occurrences: ${brokenLinks.length}`);
if (brokenLinks.length > 0) {
  console.log('Broken links:', brokenLinks);
}
