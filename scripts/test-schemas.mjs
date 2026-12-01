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
console.log(`Checking ${files.length} HTML files...`);

const schemaTypes = new Set();
let errorCount = 0;

for (const f of files) {
  const rel = path.relative(DIST_DIR, f).replace(/\\/g, '/');
  const content = fs.readFileSync(f, 'utf-8');
  const matches = Array.from(content.matchAll(/<script\s+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi));
  
  for (const m of matches) {
    try {
      const obj = JSON.parse(m[1]);
      if (Array.isArray(obj)) {
        for (const item of obj) {
          if (item['@type']) schemaTypes.add(item['@type']);
        }
      } else if (obj['@type']) {
        schemaTypes.add(obj['@type']);
      }
    } catch (e) {
      console.error(`JSON-LD error in ${rel}: ${e.message}`);
      errorCount++;
    }
  }
}

console.log('Schemas found across site:', Array.from(schemaTypes).sort());
console.log(`Total JSON-LD parse errors: ${errorCount}`);
