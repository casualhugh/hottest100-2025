import { mkdir, copyFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const root = resolve(import.meta.dirname, '..', 'frontend');
const output = resolve(root, 'public/ocr');
await mkdir(`${output}/core`, { recursive: true }); await mkdir(`${output}/lang`, { recursive: true });
await copyFile(`${root}/node_modules/tesseract.js/dist/worker.min.js`, `${output}/worker.min.js`);
for (const name of await readdir(`${root}/node_modules/tesseract.js-core`)) {
  if (/\.wasm(\.js)?$/.test(name) || name.endsWith('.js')) await copyFile(`${root}/node_modules/tesseract.js-core/${name}`, `${output}/core/${name}`);
}
await copyFile(`${root}/node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz`, `${output}/lang/eng.traineddata.gz`);
console.log('Prepared same-origin OCR worker, WASM cores and English model.');
