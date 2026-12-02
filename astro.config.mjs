// @ts-check
import { defineConfig, envField } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import svelte from '@astrojs/svelte';

export default defineConfig({
  site: 'https://tonehub.app',
  output: 'server',
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  adapter: cloudflare({ imageService: 'passthrough' }),
  session: false,
  integrations: [svelte()],
  // onnxruntime-web finds its wasm next to its own module (new URL(..., import.meta.url)); pre-bundling breaks that.
  // BUILD_ID keys the page cache (src/middleware.ts) so a deploy never serves pages that point at old asset hashes.
  vite: { optimizeDeps: { exclude: ['onnxruntime-web'] }, define: { 'import.meta.env.BUILD_ID': JSON.stringify(String(Date.now())) } },
  // CritPicks uses 4330/4340, Leitwave 4350.
  server: { port: 4360 },
  env: {
    schema: {
      // MusicKit developer token (lib/apple.ts). Key in 1Password: "ToneHub MusicKit Key (3MK9895U2V)".
      APPLE_TEAM_ID: envField.string({ context: 'server', access: 'secret', optional: true }),
      MUSICKIT_KEY_ID: envField.string({ context: 'server', access: 'secret', optional: true }),
      MUSICKIT_PRIVATE_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
      // Key and tempo (lib/songdata.ts); same key as the app's Config/Secrets.xcconfig. Needs a visible link back.
      // The Guitars Supabase project (the app's): the site reads catalog.* through public SECURITY DEFINER functions.
      SUPABASE_URL: envField.string({ context: 'server', access: 'secret', optional: true }),
      SUPABASE_PUBLISHABLE_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
      GETSONGBPM_API_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
    },
  },
});
