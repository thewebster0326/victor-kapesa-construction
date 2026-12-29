import { defineConfig } from 'vite';
import { globSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';

const SITE = 'https://thewebster0326.github.io/victor-kapesa-construction/';
const pages = ['index.html', ...globSync('{services,work,about,contact}/**/index.html')].map((p) => p.replaceAll('\\', '/'));
const partial = (n) => readFileSync(resolve('partials', `${n}.html`), 'utf8');

/** Drops the shared head, header and footer into each page and fills in links. */
const shared = {
  name: 'shared-partials',
  configureServer: (s) => { s.watcher.add(resolve('partials')); s.watcher.on('change', (f) => f.includes('partials') && s.ws.send({ type: 'full-reload' })); },
  transformIndexHtml: {
    order: 'pre',
    handler(html, { path }) {
      const dir = dirname(path.replace(/^\//, '').replace(/\/$/, '/index.html')), here = dir === '.' ? '' : `${dir}/`;
      const title = html.match(/<title>(.*?)<\/title>/)?.[1] ?? '', desc = html.match(/name="description" content="(.*?)"/)?.[1] ?? '';
      const root = here ? '../'.repeat(here.split('/').length - 1) : './';
      const section = here.split('/')[0];
      return html
        .replace(/<!-- @(\w+) -->/g, (_, n) => partial(n))
        .replace(`data-nav="${section}"`, `data-nav="${section}" aria-current="${here === `${section}/` ? 'page' : 'true'}"`)
        .replace(`data-page="${here}"`, `data-page="${here}" aria-current="page"`)
        .replaceAll('{{root}}', root).replaceAll('{{url}}', SITE + here).replaceAll('{{site}}', SITE)
        .replaceAll('{{title}}', title).replaceAll('{{desc}}', desc);
    },
  },
};

// Relative base so the build works on GitHub Pages and on a custom domain.
export default defineConfig({
  base: './',
  plugins: [shared],
  build: { chunkSizeWarningLimit: 900, rollupOptions: { input: Object.fromEntries(pages.map((p) => [p.replace(/\/?index\.html$/, '').replaceAll('/', '-') || 'home', resolve(p)])) } },
});
