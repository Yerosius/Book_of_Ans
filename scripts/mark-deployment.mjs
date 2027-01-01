import {readFile, writeFile} from 'node:fs/promises';

const [type, ...args] = process.argv.slice(2);
const [identifier, revision, indexPath] = type === 'preview'
  ? args
  : [undefined, ...args];

if (!['production', 'preview'].includes(type)) {
  throw new Error('Deployment type must be "production" or "preview".');
}

if (type === 'preview' && !/^[1-9]\d*$/.test(identifier ?? '')) {
  throw new Error('Preview deployment requires a valid pull request number.');
}

if (!/^[a-f\d]{7,40}$/i.test(revision ?? '')) {
  throw new Error('Deployment revision must be a commit SHA.');
}

if (!indexPath) {
  throw new Error('Path to the built index.html is required.');
}

const label = type === 'production'
  ? `正式版 · ${revision}`
  : `PR #${identifier} 预览版 · ${revision}`;
const marker = `<script>console.info(${JSON.stringify(`[答案之书] ${label}`)});</script>`;
const html = await readFile(indexPath, 'utf8');

if (!html.includes('</head>')) {
  throw new Error(`Could not add deployment marker: ${indexPath} has no </head> tag.`);
}

await writeFile(indexPath, html.replace('</head>', `${marker}</head>`));
