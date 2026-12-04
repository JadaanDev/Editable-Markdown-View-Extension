const esbuild = require('esbuild');

async function build() {
  // 1. Extension host bundle (Node / CommonJS)
  await esbuild.build({
    entryPoints: ['src/extension.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node18',
    outfile: 'dist/extension.js',
    external: ['vscode'],
    sourcemap: false,
    minify: true,
  });

  // 2. Webview WYSIWYG editor bundle (Browser / IIFE)
  await esbuild.build({
    entryPoints: ['src/webview/index.ts'],
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'es2020',
    outfile: 'media/webview.js',
    sourcemap: false,
    minify: true,
  });

  console.log('Built dist/extension.js and media/webview.js');
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
