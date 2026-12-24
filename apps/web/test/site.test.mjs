import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const pages = readdirSync(root).filter((f) => f.endsWith('.html'));
const html = Object.fromEntries(pages.map((p) => [p, readFileSync(root + p, 'utf8')]));

test('the pages the stores and the app link to exist', () => {
  for (const p of ['index.html', 'privacy.html', 'terms.html', 'delete-account.html']) {
    assert.ok(pages.includes(p), `${p} is missing`);
  }
});

test('every page has a language, title, description and a way home', () => {
  for (const [name, s] of Object.entries(html)) {
    assert.match(s, /<html lang="en">/, name);
    assert.match(s, /<title>[^<]+<\/title>/, name);
    assert.match(s, /<meta\s+name="description"\s+content="[^"]{20,}"/, name);
    assert.match(s, /<main id="main"/, name);
    assert.match(s, /href="privacy\.html"/, `${name} links the privacy policy`);
  }
});

test('internal links and anchors resolve; no placeholder links', () => {
  for (const [name, s] of Object.entries(html)) {
    for (const [, href] of s.matchAll(/href="([^"]+)"/g)) {
      assert.notEqual(href, '#', `${name} has an empty link`);
      if (/^(https?:|mailto:)/.test(href)) continue;
      const [file, anchor] = href.split('#');
      const target = !file || file === './' ? (file === './' ? 'index.html' : name) : file;
      assert.ok(existsSync(root + target), `${name} links to missing ${target}`);
      if (anchor) {
        const page = target.endsWith('.html') ? readFileSync(root + target, 'utf8') : '';
        assert.match(
          page,
          new RegExp(`id="${anchor}"`),
          `${name}: #${anchor} not found in ${target}`,
        );
      }
    }
  }
});

test('every image and font the stylesheet uses exists', () => {
  const css = readFileSync(root + 'styles.css', 'utf8');
  for (const [, url] of css.matchAll(/url\('([^']+)'\)/g)) {
    assert.ok(existsSync(root + url), `missing ${url}`);
  }
});

test('the privacy policy names every provider and the rights in the app', () => {
  const p = html['privacy.html'];
  for (const name of [
    'Anthropic',
    'Deepgram',
    'Cartesia',
    'LiveKit',
    'RevenueCat',
    'Firebase',
    'Resend',
  ]) {
    assert.ok(p.includes(name), `privacy policy should name ${name}`);
  }
  assert.ok(p.includes('Email me a copy of my data'));
  assert.ok(p.includes('delete-account.html'));
});

test('the site makes no claims the app cannot back', () => {
  const all = Object.values(html).join('\n');
  for (const claim of [/40\+/, /free trial/i, /in weeks, not years/i, /for teams/i, /₹/]) {
    assert.doesNotMatch(all, claim);
  }
  assert.match(html['index.html'], /20 languages/);
});

test('the pages the app links to exist (served with clean URLs)', () => {
  const config = readFileSync(new URL('../../mobile/src/config/index.ts', import.meta.url), 'utf8');
  const urls = [...config.matchAll(/https:\/\/voxa\.app\/([a-z-]+)/g)].map((m) => m[1]);
  assert.ok(urls.length >= 2, 'expected the terms and privacy links in the app config');
  for (const path of urls)
    assert.ok(pages.includes(`${path}.html`), `voxa.app/${path} has no page`);
});
