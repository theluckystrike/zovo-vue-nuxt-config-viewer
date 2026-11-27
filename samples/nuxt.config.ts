// Sample Nuxt 3 configuration with runtimeConfig, Nitro routeRules and hygiene examples
export default defineNuxtConfig({
  ssr: true,
  devtools: { enabled: true },
  modules: [
    '@pinia/nuxt',
    '@nuxtjs/tailwindcss',
    '@vueuse/nuxt',
  ],
  runtimeConfig: {
    databaseUrl: process.env.DATABASE_URL || '',
    jwtSecret: 'hardcoded-dev-secret-value-12345',
    public: {
      apiBase: '/api/v1',
      stripeSecretKey: 'sk_live_sample_exposed_key_0001',
    },
  },
  sourcemap: {
    server: true,
    client: true,
  },
  nitro: {
    preset: 'node-server',
    devProxy: {
      '/legacy-api': {
        target: 'http://api.staging.internal:8080',
        changeOrigin: true,
        secure: false,
      },
    },
  },
  routeRules: {
    '/': { prerender: true },
    '/api/**': { cors: true, headers: { 'Access-Control-Allow-Origin': '*' } },
    '/admin/**': { ssr: false },
    '/blog/**': { swr: 3600 },
  },
});
