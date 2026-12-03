import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [svelte()],
  // TAURI_ENV_PLATFORM (set by the tauri CLI while it builds) lets a phone build leave out desktop-only weight
  envPrefix: ['VITE_', 'TAURI_ENV_PLATFORM'],
  // loaded on first use (Settings' QR code, a document's viewer): the dev server's scan of the code does not reach them, so
  // it found them only when first opened, bundled them then and reloaded the page under whatever was going on there
  optimizeDeps: { include: ['uqr', '@rhwp/core'] },
  // light-dark() kept as written: lowered, a token on :root took the page's theme for good and a block of its own
  // color-scheme (a dark code block on a light page) drew its words in the page's colours
  build: { cssTarget: ['safari17.5', 'chrome123'] },
})
