// tests/helpers/dom-inspector.mjs
// Lightweight, robust native HTML parser and DOM query helper for Meridian Stitchworks E2E test suite.
// Pure Node.js v22+ (zero external dependencies).

import fs from 'node:fs';
import path from 'node:path';

/**
 * Decode common HTML entities into plain text.
 */
export function decodeHtmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&bull;/g, '•')
    .replace(/&#38;/g, '&')
    .replace(/&rarr;/g, '→')
    .replace(/&larr;/g, '←')
    .replace(/&check;/g, '✓')
    .replace(/&copy;/g, '©')
    .replace(/&reg;/g, '®')
    .replace(/&trade;/g, '™')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Represents an HTML element in the parsed DOM tree.
 */
export class DOMElement {
  constructor(tagName = '', attributes = {}, parent = null) {
    this.tagName = tagName.toLowerCase();
    this.attributes = {};
    for (const [k, v] of Object.entries(attributes)) {
      this.attributes[k.toLowerCase()] = v;
    }
    this.children = [];
    this.parent = parent;
    this.textContentRaw = '';
    this.innerHTMLRaw = '';
    this.outerHTMLRaw = '';
  }

  get id() {
    return this.attributes['id'] || '';
  }

  get className() {
    return this.attributes['class'] || '';
  }

  getAttribute(name) {
    const val = this.attributes[name.toLowerCase()];
    return val !== undefined ? val : null;
  }

  hasAttribute(name) {
    return this.attributes[name.toLowerCase()] !== undefined;
  }

  hasClass(cls) {
    const classAttr = this.attributes['class'] || '';
    const classes = classAttr.split(/\s+/).filter(Boolean);
    return classes.includes(cls);
  }

  get textContent() {
    if (this.children.length === 0) {
      return decodeHtmlEntities(this.textContentRaw.trim());
    }
    let text = this.textContentRaw || '';
    for (const child of this.children) {
      text += ' ' + child.textContent;
    }
    return decodeHtmlEntities(text.replace(/\s+/g, ' ').trim());
  }

  get innerHTML() {
    return this.innerHTMLRaw;
  }

  get outerHTML() {
    return this.outerHTMLRaw;
  }

  /**
   * Find first child/descendant matching simple CSS selector.
   */
  querySelector(selector) {
    const all = this.querySelectorAll(selector);
    return all.length > 0 ? all[0] : null;
  }

  /**
   * Find all descendants matching CSS selector (supports tag, #id, .class, [attr], descendant space).
   */
  querySelectorAll(selector) {
    return querySelectorAllFrom([this], selector);
  }
}

/**
 * Represents the top-level parsed HTML document.
 */
export class DOMDocument {
  constructor(html = '', rootElements = []) {
    this.rawHtml = html;
    this.children = rootElements;
  }

  querySelector(selector) {
    const all = this.querySelectorAll(selector);
    return all.length > 0 ? all[0] : null;
  }

  querySelectorAll(selector) {
    return querySelectorAllFrom(this.children, selector);
  }

  get title() {
    const titleEl = this.querySelector('title');
    return titleEl ? titleEl.textContent : '';
  }

  get metaDescription() {
    const meta = this.querySelector('meta[name="description"]');
    return meta ? meta.getAttribute('content') : '';
  }

  get description() {
    return this.metaDescription;
  }

  get body() {
    return this.querySelector('body');
  }

  get textContent() {
    const b = this.body;
    return b ? b.textContent : this.children.map(c => c.textContent).join(' ');
  }

  get canonical() {
    const link = this.querySelector('link[rel="canonical"]');
    return link ? link.getAttribute('href') : '';
  }

  get metaRefresh() {
    const meta = this.querySelector('meta[http-equiv="refresh"]');
    return meta ? meta.getAttribute('content') : '';
  }

  get h1() {
    return this.querySelector('h1');
  }

  get h1s() {
    return this.querySelectorAll('h1');
  }

  get landmarks() {
    return {
      header: this.querySelectorAll('header'),
      nav: this.querySelectorAll('nav'),
      main: this.querySelectorAll('main'),
      footer: this.querySelectorAll('footer'),
    };
  }

  get jsonLd() {
    const scripts = this.querySelectorAll('script[type="application/ld+json"]');
    const results = [];
    for (const s of scripts) {
      try {
        const parsed = JSON.parse(s.textContentRaw.trim());
        results.push(parsed);
      } catch (err) {
        // Parse error recorded
        results.push({ __parseError: err.message, raw: s.textContentRaw });
      }
    }
    return results;
  }

  get links() {
    const linkEls = this.querySelectorAll('a');
    return linkEls.map(el => ({
      href: el.getAttribute('href') || '',
      text: el.textContent,
      element: el,
    }));
  }

  get forms() {
    return this.querySelectorAll('form');
  }

  get scripts() {
    return this.querySelectorAll('script').map(el => ({
      type: el.getAttribute('type') || 'text/javascript',
      src: el.getAttribute('src') || '',
      content: el.textContentRaw || '',
      element: el,
    }));
  }
}

// Void elements in HTML spec
const VOID_ELEMENTS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link',
  'meta', 'param', 'source', 'track', 'wbr', '!doctype'
]);

/**
 * Robust native HTML parser creating a DOM tree.
 */
export function parseHTML(html) {
  if (typeof html !== 'string') return new DOMDocument('', []);

  const rootElements = [];
  const stack = [];

  // Protect script and style tags by replacing or tracking them
  // Tokenizer regex matching tags or text
  const tagRegex = /<!--[\s\S]*?-->|<script\b([^>]*)>([\s\S]*?)<\/script>|<style\b([^>]*)>([\s\S]*?)<\/style>|<(\/)?([a-zA-Z0-9\-_:.]+)([^>]*)(\/?)>/gi;

  let lastIndex = 0;
  let match;

  while ((match = tagRegex.exec(html)) !== null) {
    const textBetween = html.slice(lastIndex, match.index);
    lastIndex = tagRegex.lastIndex;

    // Handle text between tags
    if (textBetween && stack.length > 0) {
      stack[stack.length - 1].textContentRaw += textBetween;
    }

    const fullMatch = match[0];

    // 1. Comment
    if (fullMatch.startsWith('<!--')) {
      continue;
    }

    // 2. <script>...</script>
    if (fullMatch.toLowerCase().startsWith('<script')) {
      const scriptAttrsRaw = match[1] || '';
      const scriptBody = match[2] || '';
      const scriptEl = new DOMElement('script', parseAttributes(scriptAttrsRaw), stack[stack.length - 1] || null);
      scriptEl.textContentRaw = scriptBody;
      scriptEl.innerHTMLRaw = scriptBody;
      scriptEl.outerHTMLRaw = fullMatch;
      if (stack.length > 0) {
        stack[stack.length - 1].children.push(scriptEl);
      } else {
        rootElements.push(scriptEl);
      }
      continue;
    }

    // 3. <style>...</style>
    if (fullMatch.toLowerCase().startsWith('<style')) {
      const styleAttrsRaw = match[3] || '';
      const styleBody = match[4] || '';
      const styleEl = new DOMElement('style', parseAttributes(styleAttrsRaw), stack[stack.length - 1] || null);
      styleEl.textContentRaw = styleBody;
      styleEl.innerHTMLRaw = styleBody;
      styleEl.outerHTMLRaw = fullMatch;
      if (stack.length > 0) {
        stack[stack.length - 1].children.push(styleEl);
      } else {
        rootElements.push(styleEl);
      }
      continue;
    }

    // 4. Normal tag: <(/)?([a-zA-Z0-9\-_:.]+)([^>]*)(\/?)>
    const isClosing = Boolean(match[5]);
    const tagName = (match[6] || '').toLowerCase();
    const attrsRaw = match[7] || '';
    const isSelfClosing = Boolean(match[8]) || VOID_ELEMENTS.has(tagName);

    if (isClosing) {
      // Find matching tag on stack
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].tagName === tagName) {
          // Pop everything up to matching tag
          stack.length = i;
          break;
        }
      }
    } else {
      const attrs = parseAttributes(attrsRaw);
      const parent = stack.length > 0 ? stack[stack.length - 1] : null;
      const el = new DOMElement(tagName, attrs, parent);
      el.outerHTMLRaw = fullMatch;

      if (parent) {
        parent.children.push(el);
      } else {
        rootElements.push(el);
      }

      if (!isSelfClosing) {
        stack.push(el);
      }
    }
  }

  return new DOMDocument(html, rootElements);
}

/**
 * Parses raw HTML attribute string into key-value map.
 */
function parseAttributes(raw) {
  const attrs = {};
  if (!raw) return attrs;

  const attrRegex = /([a-zA-Z0-9\-_:.]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let match;
  while ((match = attrRegex.exec(raw)) !== null) {
    const key = match[1].toLowerCase();
    const value = match[2] !== undefined ? match[2] :
                  match[3] !== undefined ? match[3] :
                  match[4] !== undefined ? match[4] : '';
    attrs[key] = decodeHtmlEntities(value);
  }
  return attrs;
}

/**
 * Evaluates a single selector atom (e.g., "div.btn#submit[type='button']") against an element.
 */
function matchesSelectorAtom(el, atom) {
  if (!atom || atom === '*') return true;

  // Split atom into parts: tag, #id, .class, [attr op val]
  const pattern = /([a-zA-Z0-9\-_]+)|#([a-zA-Z0-9\-_]+)|\.([a-zA-Z0-9\-_]+)|\[([a-zA-Z0-9\-_:.]+)(?:([*^$]?=)(?:"([^"]*)"|'([^']*)'|([^\]]+)))?\]/g;
  let match;
  let hasTag = false;

  while ((match = pattern.exec(atom)) !== null) {
    if (match[1]) {
      // Tag name
      hasTag = true;
      if (el.tagName !== match[1].toLowerCase()) return false;
    } else if (match[2]) {
      // ID
      if (el.id !== match[2]) return false;
    } else if (match[3]) {
      // Class
      if (!el.hasClass(match[3])) return false;
    } else if (match[4]) {
      // Attribute
      const attrName = match[4].toLowerCase();
      const op = match[5];
      const val = match[6] !== undefined ? match[6] :
                  match[7] !== undefined ? match[7] :
                  match[8] !== undefined ? match[8] : null;

      if (!el.hasAttribute(attrName)) return false;
      if (op && val !== null) {
        const attrVal = el.getAttribute(attrName);
        if (op === '=' && attrVal !== val) return false;
        if (op === '*=' && !attrVal.includes(val)) return false;
        if (op === '^=' && !attrVal.startsWith(val)) return false;
        if (op === '$=' && !attrVal.endsWith(val)) return false;
      }
    }
  }

  return true;
}

/**
 * Traverse DOM tree and collect matching elements.
 */
function querySelectorAllFrom(nodes, selector) {
  const trimmed = selector.trim();
  if (!trimmed) return [];

  // Support comma-separated selectors (e.g. "h1, h2")
  if (trimmed.includes(',')) {
    const parts = trimmed.split(',').map(s => s.trim()).filter(Boolean);
    const set = new Set();
    const result = [];
    for (const part of parts) {
      for (const el of querySelectorAllFrom(nodes, part)) {
        if (!set.has(el)) {
          set.add(el);
          result.push(el);
        }
      }
    }
    return result;
  }

  // Support descendant combinators (e.g. "header nav a")
  const parts = trimmed.split(/\s+/).filter(Boolean);

  let currentCandidates = getAllDescendants(nodes);

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const nextCandidates = [];

    for (const el of currentCandidates) {
      if (matchesSelectorAtom(el, part)) {
        if (i === parts.length - 1) {
          nextCandidates.push(el);
        } else {
          // For next level, get all descendants of this element
          const desc = getAllDescendants([el]);
          for (const d of desc) {
            if (!nextCandidates.includes(d)) {
              nextCandidates.push(d);
            }
          }
        }
      }
    }

    if (i === parts.length - 1) {
      return nextCandidates;
    }
    currentCandidates = nextCandidates;
  }

  return [];
}

function getAllDescendants(nodes) {
  const result = [];
  function traverse(node) {
    result.push(node);
    if (node.children) {
      for (const child of node.children) {
        traverse(child);
      }
    }
  }
  for (const n of nodes) {
    traverse(n);
  }
  return result;
}

/**
 * Load HTML string from a file path.
 */
export function loadHtml(filePath) {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  const content = fs.readFileSync(filePath, 'utf8');
  return parseHTML(content);
}

/**
 * Map route (e.g., "/quote/" or "/" or "/about") to dist/ HTML file path.
 */
export function resolveDistRoute(route, distDir = 'dist') {
  const clean = route.replace(/^\/+/, '').replace(/\/+$/, '');
  const workspaceRoot = process.cwd();
  let targetDir = distDir;
  if (targetDir === 'dist') {
    const clientDir = path.join(workspaceRoot, 'dist', 'client');
    if (fs.existsSync(clientDir)) {
      targetDir = clientDir;
    }
  }
  const base = path.isAbsolute(targetDir) ? targetDir : path.join(workspaceRoot, targetDir);

  if (clean === '') {
    return path.join(base, 'index.html');
  }
  return path.join(base, clean, 'index.html');
}

/**
 * Check if a route exists as static HTML in dist/.
 */
export function routeExists(route, distDir = 'dist') {
  const filePath = resolveDistRoute(route, distDir);
  return fs.existsSync(filePath);
}

/**
 * Load and parse route HTML from dist/.
 */
export function loadRoute(route, distDir = 'dist') {
  const filePath = resolveDistRoute(route, distDir);
  return loadHtml(filePath);
}

/**
 * Inspect inline script content on a page to verify event listeners, handlers, or contracts.
 */
export function inspectScriptLogic(doc, codeSubstring) {
  const scripts = doc.scripts;
  return scripts.some(s => s.content.includes(codeSubstring));
}
