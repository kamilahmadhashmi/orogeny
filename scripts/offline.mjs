import { readFileSync, writeFileSync } from 'node:fs';

const load = path => readFileSync('dist/' + path, 'utf8');
const html = load('index.html')
  .replace(/<link\s+[^>]*fonts\.(googleapis|gstatic)\.com[^>]*>/g, '')
  .replace(/<script type="module" crossorigin src="\/([^"]+)"><\/script>/,
    (_, path) => '<script type="module">' + load(path).replace(/<\/script/gi, '<\\/script') + '</script>')
  .replace(/<link rel="stylesheet" crossorigin href="\/([^"]+)">/,
    (_, path) => '<style>' + load(path) + '</style>');
if (!html.includes('<style>') || !html.includes('<script type="module">') || html.includes('src="/assets/')) {
  throw Error('Unexpected bundle format');
}
writeFileSync('dist/Orogeny.html', html);
