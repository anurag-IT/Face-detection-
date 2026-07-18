// Downloads the three face-api model sets SENTINEL needs into /public/models,
// so they are served from our own origin (no CDN hot-linking in production).
//
//   npm run download-models
//
// Source: @vladmandic/face-api model weights (Apache-2.0).
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE =
  'https://raw.githubusercontent.com/vladmandic/face-api/master/model/';

// Only the nets SENTINEL loads at runtime.
const MODELS = [
  'tiny_face_detector_model',
  'face_landmark_68_model',
  'face_recognition_model',
];

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, '..', 'public', 'models');

async function fetchBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

async function download(name) {
  const manifestName = `${name}-weights_manifest.json`;
  const manifestUrl = BASE + manifestName;
  console.log(`\n• ${name}`);

  // 1. Manifest
  const manifestBuf = await fetchBuffer(manifestUrl);
  await writeFile(join(OUT_DIR, manifestName), manifestBuf);
  console.log(`  ✓ ${manifestName}`);

  // 2. Every weight shard the manifest references
  const manifest = JSON.parse(manifestBuf.toString('utf8'));
  const paths = new Set();
  for (const group of manifest) {
    for (const p of group.paths || []) paths.add(p);
  }
  for (const p of paths) {
    const buf = await fetchBuffer(BASE + p);
    // manifest paths can include subdirs; preserve them under OUT_DIR
    const dest = join(OUT_DIR, p);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, buf);
    console.log(`  ✓ ${p} (${(buf.length / 1024).toFixed(0)} KB)`);
  }
}

async function main() {
  if (!existsSync(OUT_DIR)) await mkdir(OUT_DIR, { recursive: true });
  console.log(`Downloading face-api models → ${OUT_DIR}`);
  for (const m of MODELS) {
    try {
      await download(m);
    } catch (err) {
      console.error(`  ✗ ${m}: ${err.message}`);
      process.exitCode = 1;
    }
  }
  console.log('\nDone. Models are in /public/models');
}

main();
