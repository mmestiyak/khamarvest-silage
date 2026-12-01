// Astro config for the khamarvest-silage migration.
// The goal is that `astro build` emits the same site Cloudflare serves today:
// same URLs, same HTML content, same files. See MIGRATION_NOTES.md.
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://silage.khamarvest.com',
  output: 'static',
  trailingSlash: 'ignore',
  // Keep the HTML close to the source so the build comparer sees the same DOM.
  compressHTML: false,
  build: {
    // 'preserve' is REQUIRED: about.astro -> about.html and blog/index.astro ->
    // blog/index.html. 'file' would turn blog/index.astro into blog.html and
    // break /blog/.
    format: 'preserve',
    // Every <style> is is:inline, so this never comes into play, but it keeps
    // Astro from ever hoisting one into a separate file.
    inlineStylesheets: 'never',
  },
});
