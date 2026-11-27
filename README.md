# Vue & Nuxt Config Inspector for VS Code

Inspect `nuxt.config.ts`, `nuxt.config.js`, `vite.config.ts` and `vue.config.js` files in VS Code with zero network calls. Frontend config files often hide private secrets inside `runtimeConfig.public`, hardcoded API keys, wildcard CORS rules, production sourcemaps, enabled devtools and insecure dev proxies. This extension parses Vue, Nuxt and Vite configs statically in plain JavaScript without running user code or cloud services.

![Vue & Nuxt Config Inspector showing parsed modules, Nitro route rules, runtimeConfig keys and hygiene findings](https://github.com/theluckystrike/zovo-vue-nuxt-config-viewer/raw/HEAD/images/screenshot.png)

## What it opens

- Nuxt 3 and Nuxt 4 configuration files (`nuxt.config.ts`, `nuxt.config.js`, `nuxt.config.mjs`).
- Vite configuration files for Vue apps (`vite.config.ts`, `vite.config.js`, `vite.config.mjs`).
- Vue CLI configuration files (`vue.config.js`, `vue.config.ts`).

## The free part

- Summary bar: shows total modules, route rules, runtimeConfig keys, proxies and static hygiene findings.
- Config table: lists every parsed module, Pinia/Nuxt plugin, Nitro route rule, runtimeConfig entry and proxy target with scope and risk status.
- Modules & Plugins view: lists Nuxt modules, Vite plugins and Pinia or security integrations.
- Routes & Nitro view: lists Nitro `routeRules`, SSR mode, caching, CORS headers and proxy targets.
- Hygiene & Findings view: flags secret keys in `runtimeConfig.public`, hardcoded credentials, wildcard CORS, production sourcemaps, unguarded devtools, insecure proxy settings and missing security headers.

## The Pro tools, with 1 free try

Pro adds the audit, diff and export steps: generate a Markdown runtimeConfig and security hygiene audit for one config or a folder, compare two Vue, Nuxt or Vite configs in Markdown, or export Markdown and CSV config inventories locally. Your first try of each Pro tool is free. Zovo Pro is USD 19 once, and the team licence is USD 59.

## Why not plain text

Nested TypeScript and JavaScript config objects hide exposed public runtime keys, wildcard CORS headers and proxy overrides across hundreds of lines. A local Vue and Nuxt config inspector puts modules, Nitro routes, runtimeConfig exposure and security findings on one screen without executing build scripts.

## More tools by Zovo

See full docs and install options at [vscode.zovo.one/extensions/zovo-vue-nuxt-config-viewer/](https://vscode.zovo.one/extensions/zovo-vue-nuxt-config-viewer/), browse Open VSX builds at [vscode.zovo.one/open-vsx/](https://vscode.zovo.one/open-vsx/), view all Zovo extensions at [vscode.zovo.one](https://vscode.zovo.one/), or check [Zovo Pro](https://vscode.zovo.one/pro/).

Related offline Zovo tools: [Large JSON Viewer](https://open-vsx.org/extension/zovo/zovo-json-tree-viewer), [Tailwind Config Viewer](https://open-vsx.org/extension/zovo/zovo-tailwind-config-viewer), [Next.js & Vercel Config Viewer](https://open-vsx.org/extension/zovo/zovo-nextjs-vercel-viewer).
