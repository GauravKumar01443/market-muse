/* node build.mjs           public/app.js, for Netlify and local use
   node build.mjs --serve   the same, rebuilt on every change
   node build.mjs --pages   dist/, a copy for a static host: no accounts, no AI */
import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import * as esbuild from 'esbuild';

const pages = process.argv.includes('--pages');
const options = {
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  sourcemap: true,
  target: 'es2022',
  logLevel: 'info',
  outfile: pages ? 'dist/app.js' : 'public/app.js',
  define: {
    BUILD_AI: String(!pages && process.env.ASK_AI?.trim().toLowerCase() === 'on'),
    BUILD_ACCOUNTS: String(!pages),
  },
};

if (process.argv.includes('--serve')) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  await ctx.serve({ servedir: 'public' });
} else {
  if (pages) {
    await rm('dist', { recursive: true, force: true });
    await cp('public', 'dist', { recursive: true, filter: (f) => !/app\.js(\.map)?$/.test(f) });
    /* A static host cannot send the headers in netlify.toml, so the page carries the policy. */
    const policy = (await readFile('netlify.toml', 'utf8'))
      .match(/Content-Security-Policy = "(.+)"/)[1]
      .replace(/frame-ancestors [^;]+; /, '');
    const html = await readFile('dist/index.html', 'utf8');
    const tag = `<meta http-equiv="Content-Security-Policy" content="${policy}" />`;
    await writeFile('dist/index.html', html.replace(/(<meta charset[^>]*>)/, `$1\n    ${tag}`));
    await writeFile('dist/.nojekyll', '');
  }
  await esbuild.build(options);
}
