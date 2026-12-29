import { build, transform } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';

const mark = 'data:image/svg+xml;base64,' + (await readFile('public/cell-odyssey.svg', 'base64'));

async function view(file, id) {
  const html = await readFile(`dist/${file}`, 'utf8');
  const title = html.match(/<title>([^"<]+)<\/title>/)?.[1];
  const styles = [...html.matchAll(/<link rel="stylesheet" href="\.\/([^"]+)" \/>/g)];
  const body = html.match(/<body>([\s\S]*?)<\/body>/)?.[1];
  if (!title || !styles.length || !body)
    throw new Error(`Missing title, stylesheet or body in ${file}`);
  const sheets = await Promise.all(styles.map(([, file]) => readFile(`dist/${file}`, 'utf8')));
  let content = body
    .replaceAll('src="./cell-odyssey.svg"', 'src="' + mark + '"')
    .replaceAll('href="./cinema.html"', 'href="#cinema"')
    .replaceAll('href="./cinema.html#', 'href="#')
    .replaceAll('href="./#', 'href="#');
  if (!id) {
    // Each hosted entry already isolates its views in templates.
    styles.forEach(([tag], i) => {
      content = content.replace(tag, () => '<style>' + sheets[i] + '</style>');
    });
    return content;
  }
  const css = sheets.join('\n');
  return `<template id="view-${id}" data-title="${title}"><style>${css}</style>${content}</template>`;
}

export async function buildStandalone(workers, notices) {
  // Paint the same startup screen while the browser receives the embedded
  // previews, Wasm and script at the end of the portable document.
  const index = await readFile('dist/index.html', 'utf8');
  const share = index.match(/<!-- share -->([\s\S]*?)<!-- \/share -->/)?.[1];
  if (!share) throw new Error('Missing sharing metadata in index.html');
  const startupStyle = index.match(/<style id="startup-style">[\s\S]*?<\/style>/)?.[0];
  if (!startupStyle) throw new Error('Missing startup styles in index.html');
  const menu = await build({
    entryPoints: ['src/portable-menu.ts'],
    format: 'iife',
    globalName: 'VITA_MENU',
    bundle: true,
    write: false,
    minify: true,
    target: 'es2022',
  });
  // The preview only uses ATP synthase. Keep the remaining coordinate data
  // with the late payload, out of the menu's script and the preview worker.
  const source = await readFile('src/cinema/structures.ts', 'utf8');
  const { code } = await transform(source, { loader: 'ts', format: 'esm' });
  const { structures, transforms } = await import(
    'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
  );
  const { '7TK6': synthase, ...archive } = structures;
  if (!synthase) throw new Error('Missing ATP synthase preview coordinates');
  const coordinates = {
    name: 'portable-coordinates',
    setup(builder) {
      builder.onLoad({ filter: /[\\/]cinema[\\/]structures\.ts$/ }, () => ({
        contents: `export const structures = {
          '7TK6': ${JSON.stringify(synthase)},
          ...(typeof VITA_MODELS === 'undefined' ? {} : VITA_MODELS)
        };
        export const transforms = ${JSON.stringify(transforms)};`,
      }));
    },
  };
  // Workers run in separate scopes. Bundle their dependencies locally
  // so no worker needs to resolve a relative import against a blob: URL.
  const result = await build({
    entryPoints: { launch: 'src/portable.ts', lab: 'src/lab.ts', ...workers },
    plugins: [coordinates],
    outdir: 'dist',
    write: false,
    bundle: true,
    format: 'iife',
    define: { 'import.meta.url': 'self.location.href' },
    target: 'es2022',
    minify: true,
    metafile: true,
  });
  for (const [file, output] of Object.entries(result.metafile.outputs)) {
    if (output.imports.length)
      throw new Error(`Unbundled dependency in ${file}: ${output.imports[0].path}`);
  }
  const sources = Object.fromEntries(
    result.outputFiles.map(({ path, text }) => [basename(path), text]),
  );
  const wasm = await readFile('public/pkg/vita_wasm_bg.wasm', 'base64');
  async function write(name, entry, title, content, workerNames) {
    const scripts = Object.fromEntries(
      workerNames.map((key) => {
        const file = key + '.js';
        if (!sources[file]) throw new Error('Missing worker ' + file);
        return [file, sources[file]];
      }),
    );
    const launch = sources[entry + '.js'];
    // A classic script can start the menu while the browser is still
    // receiving the simulation payload. The renderer reuses this script
    // verbatim in a blob worker without copying any Wasm or worker bytes.
    let boot = '';
    if (entry === 'launch') {
      // The science page reuses the same inline still as the Cinema preview.
      content = content.replace('src="./previews/cinema.webp"', '');
      boot = `<script>${menu.outputFiles[0].text}</script>`;
      // Don't block the controls on four base64 image attributes. Deliver
      // each still as soon as it arrives, before the 3D bundle.
      for (const [attribute, id] of content.matchAll(/data-still="\.\/previews\/(\w+)\.webp"/g)) {
        const bytes = await readFile(`public/previews/${id}.webp`, 'base64');
        content = content.replace(attribute, '');
        boot += `
<script>VITA_MENU.still('${id}', 'data:image/webp;base64,${bytes}')</script>`;
      }
      boot += `
<script>${launch}</script>`;
    }
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#081119">
<link rel="icon" href="${mark}">
<title>${title}</title>
${entry === 'launch' ? share : ''}
${entry === 'launch' ? startupStyle : '<style>html { background: #040b14; }</style>'}
</head>
<body>
${content}
${boot}
<script${entry === 'lab' ? ' type="module"' : ''}>
${entry === 'launch' ? 'const VITA_MODELS=' + JSON.stringify(archive) + ';' : ''}
const VITA_WASM="${wasm}";
const VITA_WORKERS=${JSON.stringify(scripts).replaceAll('<', '\\u003c')};
${entry === 'lab' ? launch : ''}
</script>
<!-- ${notices.replaceAll('-->', '--&gt;')} -->
</body>
</html>
`;
    const path = 'dist/' + name + '.html';
    await writeFile(path, html);
    console.log(`Built ${path} (${(Buffer.byteLength(html) / 2 ** 20).toFixed(2)} MiB)`);
  }
  await write(
    'cell-odyssey',
    'launch',
    'A Cell Odyssey',
    (await view('index.html')) + (await view('cinema.html', 'cinema')),
    ['cell.worker', 'metabolism.worker'],
  );
  await write('cell-odyssey-lab', 'lab', 'A Cell Odyssey · Research Lab', await view('lab.html'), [
    'worker',
    'cell.worker',
    'field.worker',
  ]);
}
