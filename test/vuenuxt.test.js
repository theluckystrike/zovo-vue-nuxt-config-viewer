'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {
  parseVueNuxtConfig,
  buildAuditMarkdown,
  buildDiffMarkdown,
  buildInventoryMarkdown,
  buildInventoryCsv,
} = require('../src/vuenuxt');
const { VueNuxtViewModel } = require('../src/view');
const { editorHtml, csp } = require('../src/html');

const sampleNuxt = fs.readFileSync(path.join(__dirname, '..', 'samples', 'nuxt.config.ts'), 'utf8');
const sampleVite = fs.readFileSync(path.join(__dirname, '..', 'samples', 'vite.config.ts'), 'utf8');

describe('Vue & Nuxt Config Inspector parser and hygiene checks', () => {
  it('parses sample nuxt.config.ts with modules, runtimeConfig, routeRules and proxies', () => {
    const parsed = parseVueNuxtConfig(sampleNuxt, 'nuxt.config.ts');
    assert.equal(parsed.meta.format, 'Nuxt Config');
    assert.equal(parsed.meta.ssrMode, 'enabled');
    assert.equal(parsed.meta.nitroPreset, 'node-server');
    assert.equal(parsed.stats.moduleCount, 3);
    assert.equal(parsed.stats.routeCount, 4);
    assert.equal(parsed.stats.runtimeCount, 4);
    assert.equal(parsed.stats.proxyCount, 1);
    assert.ok(parsed.stats.findingErrors >= 3);
    assert.ok(parsed.stats.findingWarnings >= 3);
  });

  it('flags secret key in runtimeConfig.public and hardcoded secret', () => {
    const parsed = parseVueNuxtConfig(sampleNuxt, 'nuxt.config.ts');
    const rules = new Set(parsed.findings.map((f) => f.rule));
    assert.ok(rules.has('vuenuxt-public-secret'));
    assert.ok(rules.has('vuenuxt-hardcoded-secret'));
    assert.ok(rules.has('vuenuxt-wildcard-cors'));
    assert.ok(rules.has('vuenuxt-prod-sourcemap'));
    assert.ok(rules.has('vuenuxt-devtools-prod'));
    assert.ok(rules.has('vuenuxt-insecure-proxy'));
    assert.ok(rules.has('vuenuxt-missing-security-headers'));
  });

  it('parses sample vite.config.ts cleanly', () => {
    const parsed = parseVueNuxtConfig(sampleVite, 'vite.config.ts');
    assert.equal(parsed.meta.format, 'Vite Config');
    assert.equal(parsed.stats.moduleCount, 1);
    assert.equal(parsed.stats.proxyCount, 1);
    const rules = new Set(parsed.findings.map((f) => f.rule));
    assert.ok(rules.has('vuenuxt-prod-sourcemap'));
    assert.ok(rules.has('vuenuxt-insecure-proxy'));
  });

  it('reports zero findings on hardened nuxt.config.ts', () => {
    const clean = `
      export default defineNuxtConfig({
        ssr: true,
        modules: ['@pinia/nuxt', 'nuxt-security'],
        runtimeConfig: {
          apiSecret: process.env.API_SECRET || '',
          public: {
            siteUrl: 'https://example.com',
          },
        },
        routeRules: {
          '/': { prerender: true },
        },
      });
    `;
    const parsed = parseVueNuxtConfig(clean, 'nuxt.config.ts');
    assert.equal(parsed.stats.findingErrors, 0);
    assert.equal(parsed.stats.findingWarnings, 0);
  });

  it('supports view model filtering, pagination and detail lookup', () => {
    const parsed = parseVueNuxtConfig(sampleNuxt, 'nuxt.config.ts');
    const vm = new VueNuxtViewModel(parsed, 'nuxt.config.ts', sampleNuxt.length);
    assert.equal(vm.totalCount(), parsed.rows.length);
    const fCount = vm.setFilter({ kind: 'findings' });
    assert.ok(fCount > 0 && fCount < vm.totalCount());
    const tCount = vm.setFilter({ text: 'pinia' });
    assert.equal(tCount, 1);
    const d = vm.detail(0);
    assert.ok(d && d.name);
  });

  it('generates audit, diff, inventory markdown and csv reports', () => {
    const p1 = parseVueNuxtConfig(sampleNuxt, 'nuxt.config.ts');
    const p2 = parseVueNuxtConfig(sampleVite, 'vite.config.ts');
    const audit = buildAuditMarkdown([{ fileName: 'nuxt.config.ts', parsed: p1 }]);
    assert.match(audit, /Vue & Nuxt Config Hygiene Audit/);
    assert.match(audit, /vuenuxt-public-secret/);
    const diff = buildDiffMarkdown('nuxt.config.ts', p1, 'vite.config.ts', p2);
    assert.match(diff, /Vue & Nuxt Config Diff/);
    const invMd = buildInventoryMarkdown(p1, 'nuxt.config.ts');
    assert.match(invMd, /Vue & Nuxt Config Inventory/);
    const invCsv = buildInventoryCsv(p1);
    assert.match(invCsv, /^name,scope,kind,value,security,risk,line/m);
  });

  it('builds strict CSP editor HTML', () => {
    const html = editorHtml({ cspSource: 'vscode-webview://x', script: 'a.js', styleUri: 'a.css', title: 'nuxt.config.ts', nonce: 'abc123' });
    assert.match(html, /default-src 'none'/);
    assert.match(html, /script-src 'nonce-abc123'/);
    assert.match(csp('vscode-webview://x', 'n1'), /style-src vscode-webview:\/\/x 'nonce-n1'/);
  });
});
