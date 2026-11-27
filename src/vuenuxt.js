'use strict';
// Offline static parser and security hygiene analyzer for Vue, Nuxt and Vite config files.
// Zero network calls, zero eval/Function, zero subprocesses.

const SECRET_KEY_RE = /(secret|token|apikey|api_key|password|passwd|private_?key|jwt|signing|webhook|dsn|client_?secret|access_?key|auth_?key|db_?url|database_?url|stripe|openai)/i;
const HARDCODED_VAL_RE = /(sk_live_[A-Za-z0-9]{12,}|sk_test_[A-Za-z0-9]{12,}|ghp_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]+PRIVATE KEY-----|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})/;

function detectFormat(fileName, text) {
  const n = String(fileName || '').toLowerCase();
  if (n.includes('nuxt.config') || /defineNuxtConfig\s*\(/.test(text)) return 'Nuxt Config';
  if (n.includes('vite.config') || /defineConfig\s*\(/.test(text)) return 'Vite Config';
  if (n.includes('vue.config') || /defineConfig\s*\(/.test(text)) return 'Vue CLI Config';
  return 'Vue / Nuxt Config';
}

function stripCommentsPreserveLines(src) {
  let out = '';
  let i = 0;
  let inStr = null;
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];
    if (inStr) {
      out += ch;
      if (ch === '\\' && i + 1 < src.length) {
        out += src[i + 1];
        i += 2;
        continue;
      }
      if (ch === inStr) inStr = null;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inStr = ch;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < src.length && src[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function lineNumberAt(text, idx) {
  let line = 1;
  for (let i = 0; i < idx && i < text.length; i += 1) {
    if (text[i] === '\n') line += 1;
  }
  return line;
}

function extractBalancedBlock(text, openIdx, openChar, closeChar) {
  let depth = 0;
  let inStr = null;
  for (let i = openIdx; i < text.length; i += 1) {
    const ch = text[i];
    if (inStr) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inStr = ch;
      continue;
    }
    if (ch === openChar) depth += 1;
    else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) return { content: text.slice(openIdx + 1, i), end: i };
    }
  }
  return null;
}

function findPropertyBlock(text, propName, openChar, closeChar) {
  const re = new RegExp(`(?:^|[\\s,{])${propName}\\s*:\\s*\\${openChar}`, 'm');
  const m = re.exec(text);
  if (!m) return null;
  const openIdx = m.index + m[0].length - 1;
  const blk = extractBalancedBlock(text, openIdx, openChar, closeChar);
  if (!blk) return null;
  return { content: blk.content, start: openIdx, end: blk.end, line: lineNumberAt(text, m.index) };
}

function parseTopLevelEntries(objContent, baseLine) {
  const entries = [];
  let i = 0;
  let depth = 0;
  let inStr = null;
  let segStart = 0;

  function flush(endIdx) {
    const raw = objContent.slice(segStart, endIdx).trim();
    if (!raw) return;
    const colon = findTopLevelColon(raw);
    if (colon < 0) return;
    let key = raw.slice(0, colon).trim();
    const val = raw.slice(colon + 1).trim();
    key = key.replace(/^['"`]|['"`]$/g, '');
    if (!key) return;
    const line = baseLine + lineNumberAt(objContent, segStart) - 1;
    entries.push({ key, value: val, raw, line });
  }

  while (i < objContent.length) {
    const ch = objContent[i];
    if (inStr) {
      if (ch === '\\') { i += 2; continue; }
      if (ch === inStr) inStr = null;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; i += 1; continue; }
    if (ch === '{' || ch === '[' || ch === '(') depth += 1;
    else if (ch === '}' || ch === ']' || ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      flush(i);
      segStart = i + 1;
    }
    i += 1;
  }
  flush(objContent.length);
  return entries;
}

function findTopLevelColon(s) {
  let depth = 0;
  let inStr = null;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (inStr) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue; }
    if (ch === '{' || ch === '[' || ch === '(') depth += 1;
    else if (ch === '}' || ch === ']' || ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ':' && depth === 0) return i;
  }
  return -1;
}

function parseArrayItems(arrContent, baseLine) {
  const items = [];
  let i = 0;
  let depth = 0;
  let inStr = null;
  let segStart = 0;
  function flush(endIdx) {
    const raw = arrContent.slice(segStart, endIdx).trim();
    if (!raw) return;
    const line = baseLine + lineNumberAt(arrContent, segStart) - 1;
    items.push({ raw, line });
  }
  while (i < arrContent.length) {
    const ch = arrContent[i];
    if (inStr) {
      if (ch === '\\') { i += 2; continue; }
      if (ch === inStr) inStr = null;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; i += 1; continue; }
    if (ch === '{' || ch === '[' || ch === '(') depth += 1;
    else if (ch === '}' || ch === ']' || ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      flush(i);
      segStart = i + 1;
    }
    i += 1;
  }
  flush(arrContent.length);
  return items;
}

function cleanLiteral(val) {
  const v = String(val || '').trim();
  const m = v.match(/^['"`]([^'"`]*)['"`]$/);
  return m ? m[1] : v;
}

function isDynamicEnvExpr(val) {
  return /process\.env\.|import\.meta\.env\.|Deno\.env/.test(String(val || ''));
}

function parseVueNuxtConfig(buf, fileName = 'nuxt.config.ts') {
  const text = Buffer.isBuffer(buf) ? buf.toString('utf8') : String(buf || '');
  const clean = stripCommentsPreserveLines(text);
  const totalLines = text ? text.split(/\r?\n/).length : 0;
  const format = detectFormat(fileName, clean);

  const modules = [];
  const runtimeKeys = [];
  const routeRules = [];
  const proxies = [];
  const findings = [];
  const hygieneItems = [];

  const addFinding = (severity, category, rule, target, message, line = 1) => {
    findings.push({ severity, category, rule, target, message, line });
    hygieneItems.push({ target, check: rule, status: severity, detail: message });
  };

  // 1. Modules / buildModules / plugins
  for (const prop of ['modules', 'buildModules', 'plugins']) {
    const blk = findPropertyBlock(clean, prop, '[', ']');
    if (!blk) continue;
    const arr = parseArrayItems(blk.content, blk.line);
    for (const item of arr) {
      let name = cleanLiteral(item.raw);
      if (item.raw.startsWith('[')) {
        const strM = item.raw.match(/['"`]([^'"`]+)['"`]/);
        name = strM ? strM[1] : item.raw.slice(0, 48);
      } else if (/^[a-zA-Z0-9_$]+\s*\(/.test(item.raw)) {
        name = item.raw.replace(/\([\s\S]*$/, '()');
      }
      const kind = prop === 'plugins' ? 'plugin' : 'module';
      modules.push({ name, kind, scope: prop, line: item.line, raw: item.raw });
    }
  }

  // 2. runtimeConfig (private + public)
  const rcBlk = findPropertyBlock(clean, 'runtimeConfig', '{', '}');
  if (rcBlk) {
    const topEntries = parseTopLevelEntries(rcBlk.content, rcBlk.line);
    for (const entry of topEntries) {
      if (entry.key === 'public' && entry.value.startsWith('{')) {
        const inner = entry.value.slice(1, -1);
        const pubEntries = parseTopLevelEntries(inner, entry.line);
        for (const pe of pubEntries) {
          const valClean = cleanLiteral(pe.value);
          const dynamic = isDynamicEnvExpr(pe.value);
          runtimeKeys.push({ key: `public.${pe.key}`, scope: 'public', value: valClean, dynamic, line: pe.line, raw: pe.raw });
          if (SECRET_KEY_RE.test(pe.key)) {
            addFinding('error', 'Secrets', 'vuenuxt-public-secret', `runtimeConfig.public.${pe.key}`, 'Secret-named key inside runtimeConfig.public is serialized into the client bundle.', pe.line);
          }
          if (!dynamic && HARDCODED_VAL_RE.test(pe.value)) {
            addFinding('error', 'Secrets', 'vuenuxt-hardcoded-secret', `runtimeConfig.public.${pe.key}`, 'Hardcoded API key or token literal detected in runtimeConfig.public.', pe.line);
          }
        }
      } else {
        const valClean = cleanLiteral(entry.value);
        const dynamic = isDynamicEnvExpr(entry.value);
        runtimeKeys.push({ key: entry.key, scope: 'private', value: valClean, dynamic, line: entry.line, raw: entry.raw });
        if (!dynamic && (HARDCODED_VAL_RE.test(entry.value) || (SECRET_KEY_RE.test(entry.key) && /^['"`][^'"`]{8,}['"`]$/.test(entry.value)))) {
          addFinding('error', 'Secrets', 'vuenuxt-hardcoded-secret', `runtimeConfig.${entry.key}`, 'Hardcoded secret literal in runtimeConfig; load via process.env at runtime instead.', entry.line);
        }
      }
    }
  }

  // 3. routeRules (top-level or inside nitro)
  const rrBlk = findPropertyBlock(clean, 'routeRules', '{', '}');
  if (rrBlk) {
    const rrEntries = parseTopLevelEntries(rrBlk.content, rrBlk.line);
    for (const re of rrEntries) {
      const hasCors = /\bcors\s*:\s*true\b/i.test(re.value) || /Access-Control-Allow-Origin['"`]?\s*:\s*['"`]\*['"`]/i.test(re.value);
      const ssrOff = /\bssr\s*:\s*false\b/i.test(re.value);
      const prerender = /\bprerender\s*:\s*true\b/i.test(re.value);
      const swr = /\bswr\s*:/i.test(re.value) || /\bisr\s*:/i.test(re.value);
      const mode = prerender ? 'prerender' : (ssrOff ? 'SPA (ssr:false)' : (swr ? 'SWR/ISR' : 'SSR/default'));
      routeRules.push({ pattern: re.key, mode, cors: hasCors ? 'wildcard/enabled' : 'default', line: re.line, raw: re.raw });
      if (/Access-Control-Allow-Origin['"`]?\s*:\s*['"`]\*['"`]/i.test(re.value)) {
        addFinding('error', 'CORS', 'vuenuxt-wildcard-cors', `routeRules[${re.key}]`, 'Wildcard Access-Control-Allow-Origin (*) allows any origin to read responses.', re.line);
      } else if (/\bcors\s*:\s*true\b/i.test(re.value)) {
        addFinding('warning', 'CORS', 'vuenuxt-wildcard-cors', `routeRules[${re.key}]`, 'Unrestricted cors: true enabled on route rule; verify allowed origins.', re.line);
      }
    }
  }

  // 4. Proxies (devProxy, proxy)
  for (const prop of ['devProxy', 'proxy']) {
    const pBlk = findPropertyBlock(clean, prop, '{', '}');
    if (!pBlk) continue;
    const pEntries = parseTopLevelEntries(pBlk.content, pBlk.line);
    for (const pe of pEntries) {
      const targetM = pe.value.match(/target\s*:\s*['"`]([^'"`]+)['"`]/) || pe.value.match(/^['"`](https?:\/\/[^'"`]+)['"`]$/);
      const target = targetM ? targetM[1] : cleanLiteral(pe.value).slice(0, 60);
      const insecure = /secure\s*:\s*false/i.test(pe.value);
      const plainHttp = /^http:\/\//i.test(target) && !/^http:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])/i.test(target);
      proxies.push({ path: pe.key, target, secure: insecure ? 'false' : 'true', line: pe.line, raw: pe.raw });
      if (insecure) {
        addFinding('error', 'Transport', 'vuenuxt-insecure-proxy', `${prop}[${pe.key}]`, 'Proxy disables TLS certificate validation (secure: false).', pe.line);
      }
      if (plainHttp) {
        addFinding('warning', 'Transport', 'vuenuxt-insecure-proxy', `${prop}[${pe.key}]`, `Proxy targets remote plaintext HTTP endpoint (${target}).`, pe.line);
      }
    }
  }

  // 5. Global flags & security hygiene
  const ssrMatch = clean.match(/\bssr\s*:\s*(true|false)\b/);
  const ssrMode = ssrMatch ? (ssrMatch[1] === 'true' ? 'enabled' : 'disabled') : (format === 'Nuxt Config' ? 'enabled (default)' : 'n/a');
  const nitroPresetM = clean.match(/\bpreset\s*:\s*['"`]([^'"`]+)['"`]/);
  const nitroPreset = nitroPresetM ? nitroPresetM[1] : 'auto';

  const smMatch = clean.match(/\bsourcemap\s*:\s*(true|\{[^}]*client\s*:\s*true)/);
  if (smMatch) {
    addFinding('warning', 'Build', 'vuenuxt-prod-sourcemap', 'sourcemap', 'Client or production sourcemaps are enabled; verify they are not uploaded publicly.', lineNumberAt(clean, smMatch.index));
  }

  const dtMatch = clean.match(/\bdevtools\s*:\s*\{[^}]*enabled\s*:\s*true/);
  if (dtMatch && !/process\.env\.NODE_ENV/.test(dtMatch[0])) {
    addFinding('warning', 'Runtime', 'vuenuxt-devtools-prod', 'devtools.enabled', 'Nuxt DevTools enabled unconditionally without a NODE_ENV guard.', lineNumberAt(clean, dtMatch.index));
  }

  if (format === 'Nuxt Config') {
    const hasSecurityMod = modules.some((m) => /nuxt-security|security/i.test(m.name));
    const hasSecHeader = /Content-Security-Policy|Strict-Transport-Security|X-Frame-Options/i.test(clean);
    if (!hasSecurityMod && !hasSecHeader) {
      addFinding('warning', 'Headers', 'vuenuxt-missing-security-headers', 'security', 'No nuxt-security module or HTTP security headers (CSP, HSTS, X-Frame-Options) found in config.', 1);
    }
    if (ssrMode === 'disabled' && runtimeKeys.some((k) => k.scope === 'private')) {
      addFinding('warning', 'Architecture', 'vuenuxt-ssr-disabled-auth', 'ssr', 'SSR is disabled while private runtimeConfig keys are defined; verify server-only usage.', ssrMatch ? lineNumberAt(clean, ssrMatch.index) : 1);
    }
  }

  // Scan whole file for stray hardcoded secrets outside runtimeConfig
  const strayM = clean.match(HARDCODED_VAL_RE);
  if (strayM && !findings.some((f) => f.rule === 'vuenuxt-hardcoded-secret')) {
    addFinding('error', 'Secrets', 'vuenuxt-hardcoded-secret', fileName, 'Hardcoded token or credential literal detected in configuration file.', lineNumberAt(clean, strayM.index));
  }

  // Build unified rows for schema table
  const rows = [];
  let idx = 0;

  for (const m of modules) {
    rows.push({
      index: idx++,
      line: m.line,
      name: m.name,
      scope: m.scope,
      kind: 'module',
      value: m.kind,
      security: /security|pinia|auth/i.test(m.name) ? 'core/security' : 'extension',
      badge: m.kind.toUpperCase(),
      risk: 'ok',
      errorCount: 0,
      warningCount: 0,
      raw: m.raw,
      findings: [],
      attrs: [
        { key: 'Name', value: m.name },
        { key: 'Type', value: m.kind },
        { key: 'Section', value: m.scope },
        { key: 'Line', value: String(m.line) },
      ],
    });
  }

  for (const rk of runtimeKeys) {
    const itemFindings = findings.filter((f) => f.target === `runtimeConfig.${rk.key}`);
    const errC = itemFindings.filter((f) => f.severity === 'error').length;
    const warnC = itemFindings.filter((f) => f.severity === 'warning').length;
    rows.push({
      index: idx++,
      line: rk.line,
      name: rk.key,
      scope: `runtimeConfig (${rk.scope})`,
      kind: 'runtime',
      value: rk.dynamic ? 'env var' : (rk.value.length > 36 ? `${rk.value.slice(0, 36)}...` : rk.value),
      security: rk.scope === 'public' ? 'browser-exposed' : 'server-only',
      badge: rk.scope === 'public' ? 'PUBLIC' : 'PRIVATE',
      risk: errC > 0 ? `${errC} error(s)` : (warnC > 0 ? `${warnC} warning(s)` : 'ok'),
      errorCount: errC,
      warningCount: warnC,
      raw: rk.raw,
      findings: itemFindings,
      attrs: [
        { key: 'Key', value: rk.key },
        { key: 'Scope', value: rk.scope },
        { key: 'Source', value: rk.dynamic ? 'environment expression' : 'static literal' },
        { key: 'Line', value: String(rk.line) },
      ],
    });
  }

  for (const rr of routeRules) {
    const itemFindings = findings.filter((f) => f.target === `routeRules[${rr.pattern}]`);
    const errC = itemFindings.filter((f) => f.severity === 'error').length;
    const warnC = itemFindings.filter((f) => f.severity === 'warning').length;
    rows.push({
      index: idx++,
      line: rr.line,
      name: rr.pattern,
      scope: 'routeRules',
      kind: 'route',
      value: rr.mode,
      security: `CORS: ${rr.cors}`,
      badge: 'ROUTE',
      risk: errC > 0 ? `${errC} error(s)` : (warnC > 0 ? `${warnC} warning(s)` : 'ok'),
      errorCount: errC,
      warningCount: warnC,
      raw: rr.raw,
      findings: itemFindings,
      attrs: [
        { key: 'Pattern', value: rr.pattern },
        { key: 'Render Mode', value: rr.mode },
        { key: 'CORS', value: rr.cors },
        { key: 'Line', value: String(rr.line) },
      ],
    });
  }

  for (const px of proxies) {
    const itemFindings = findings.filter((f) => f.target.endsWith(`[${px.path}]`));
    const errC = itemFindings.filter((f) => f.severity === 'error').length;
    const warnC = itemFindings.filter((f) => f.severity === 'warning').length;
    rows.push({
      index: idx++,
      line: px.line,
      name: px.path,
      scope: 'proxy',
      kind: 'proxy',
      value: px.target,
      security: `secure=${px.secure}`,
      badge: 'PROXY',
      risk: errC > 0 ? `${errC} error(s)` : (warnC > 0 ? `${warnC} warning(s)` : 'ok'),
      errorCount: errC,
      warningCount: warnC,
      raw: px.raw,
      findings: itemFindings,
      attrs: [
        { key: 'Path', value: px.path },
        { key: 'Target', value: px.target },
        { key: 'TLS Verify', value: px.secure },
        { key: 'Line', value: String(px.line) },
      ],
    });
  }

  const findingErrors = findings.filter((f) => f.severity === 'error').length;
  const findingWarnings = findings.filter((f) => f.severity === 'warning').length;

  return {
    meta: { format, ssrMode, nitroPreset },
    totalLines,
    modules,
    runtimeKeys,
    routeRules,
    proxies,
    hygieneItems,
    findings,
    rows,
    stats: {
      rowCount: rows.length,
      moduleCount: modules.length,
      routeCount: routeRules.length,
      runtimeCount: runtimeKeys.length,
      proxyCount: proxies.length,
      hygieneCount: hygieneItems.length,
      findingErrors,
      findingWarnings,
    },
  };
}

function buildAuditMarkdown(entries) {
  const lines = ['# Vue & Nuxt Config Hygiene Audit', ''];
  for (const e of entries) {
    const p = e.parsed;
    lines.push(`## ${e.fileName}`);
    lines.push('');
    lines.push(`- Format: ${p.meta.format}`);
    lines.push(`- SSR: ${p.meta.ssrMode} | Nitro preset: ${p.meta.nitroPreset}`);
    lines.push(`- Modules/Plugins: ${p.stats.moduleCount} | Route Rules: ${p.stats.routeCount} | runtimeConfig Keys: ${p.stats.runtimeCount} | Proxies: ${p.stats.proxyCount}`);
    lines.push(`- Findings: ${p.stats.findingErrors} error(s), ${p.stats.findingWarnings} warning(s)`);
    lines.push('');
    if (p.findings.length) {
      lines.push('| Severity | Rule | Target | Message |');
      lines.push('| --- | --- | --- | --- |');
      for (const f of p.findings) {
        lines.push(`| ${f.severity.toUpperCase()} | \`${f.rule}\` | \`${f.target}\` | ${f.message} |`);
      }
      lines.push('');
    } else {
      lines.push('No hygiene findings detected.');
      lines.push('');
    }
  }
  return lines.join('\n');
}

function buildDiffMarkdown(leftName, leftParsed, rightName, rightParsed) {
  const lines = [`# Vue & Nuxt Config Diff: ${leftName} vs ${rightName}`, ''];
  const lMods = new Set(leftParsed.modules.map((m) => m.name));
  const rMods = new Set(rightParsed.modules.map((m) => m.name));
  const addedMods = [...rMods].filter((x) => !lMods.has(x));
  const removedMods = [...lMods].filter((x) => !rMods.has(x));

  lines.push('## Summary');
  lines.push('');
  lines.push('| Metric | Left | Right |');
  lines.push('| --- | ---: | ---: |');
  lines.push(`| Modules & Plugins | ${leftParsed.stats.moduleCount} | ${rightParsed.stats.moduleCount} |`);
  lines.push(`| Route Rules | ${leftParsed.stats.routeCount} | ${rightParsed.stats.routeCount} |`);
  lines.push(`| runtimeConfig Keys | ${leftParsed.stats.runtimeCount} | ${rightParsed.stats.runtimeCount} |`);
  lines.push(`| Proxies | ${leftParsed.stats.proxyCount} | ${rightParsed.stats.proxyCount} |`);
  lines.push(`| Errors | ${leftParsed.stats.findingErrors} | ${rightParsed.stats.findingErrors} |`);
  lines.push(`| Warnings | ${leftParsed.stats.findingWarnings} | ${rightParsed.stats.findingWarnings} |`);
  lines.push('');
  lines.push(`- Added modules: ${addedMods.length ? addedMods.join(', ') : 'none'}`);
  lines.push(`- Removed modules: ${removedMods.length ? removedMods.join(', ') : 'none'}`);
  lines.push('');
  return lines.join('\n');
}

function buildInventoryMarkdown(parsed, fileName) {
  const lines = [`# Vue & Nuxt Config Inventory: ${fileName}`, ''];
  lines.push('| Item | Scope | Kind | Value | Security | Status |');
  lines.push('| --- | --- | --- | --- | --- | --- |');
  for (const r of parsed.rows) {
    lines.push(`| \`${r.name}\` | ${r.scope} | ${r.kind} | \`${r.value}\` | ${r.security} | ${r.risk} |`);
  }
  lines.push('');
  return lines.join('\n');
}

function csvEsc(v) {
  const s = String(v == null ? '' : v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function buildInventoryCsv(parsed) {
  const header = ['name', 'scope', 'kind', 'value', 'security', 'risk', 'line'].join(',');
  const rows = parsed.rows.map((r) => [r.name, r.scope, r.kind, r.value, r.security, r.risk, r.line].map(csvEsc).join(','));
  return [header, ...rows].join('\n') + '\n';
}

module.exports = {
  parseVueNuxtConfig,
  buildAuditMarkdown,
  buildDiffMarkdown,
  buildInventoryMarkdown,
  buildInventoryCsv,
};
