#!/usr/bin/env node
/**
 * Sincroniza el contrato compartido hacia las apps y la landing.
 *
 * 1. lee fixtures/copy/design-tokens/photos
 * 2. calcula el datasetId del contenido
 * 3. verifica los hashes de PROVENANCE (marca y fuentes)
 * 4. rasteriza icon.svg a 192/512/1024 PNG, el foreground adaptativo y
 *    wordmark.svg a wordmark.png 900 px (resvg; el 1024 va opaco, colorType 2)
 * 5. copia marca, fuentes, golden y los PNG nativos a cada app existente
 * 6. escribe los generados (5 por app + dataset de la landing)
 *
 * Es idempotente: misma entrada → mismos bytes (LF, claves ordenadas, sin timestamps).
 * Los targets que todavía no existen se informan como `skipped`, no son un error.
 *
 * Flags:
 *   --target <all|expo|landing>
 *   --no-raster        usa los PNG ya commiteados
 *   --check            no escribe: falla si algo quedó desactualizado (drift)
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { datasetIdOf } from './lib/canonical.mjs';
import { assertCopyEnParity } from './lib/copy-en.mjs';
import { buildGeneratedFiles } from './lib/generators.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHARED = join(ROOT, 'demo', 'shared');

const args = process.argv.slice(2);
const checkOnly = args.includes('--check');
const noRaster = args.includes('--no-raster');

const targetArg = (() => {
  const inline = args.find((arg) => arg.startsWith('--target='));
  if (inline) return inline.slice('--target='.length);
  const index = args.indexOf('--target');
  if (index >= 0 && args[index + 1]) return args[index + 1];
  return 'all';
})();

const TARGETS = {
  expo: { root: join(ROOT, 'demo', 'expo-demo'), label: 'demo/expo-demo' },
  landing: { root: join(ROOT, 'demo', 'landing'), label: 'demo/landing' },
};

const BRAND_ASSETS = [
  { source: join(SHARED, 'assets/brand/icon.svg'), target: 'assets/brand/icon.svg' },
  { source: join(SHARED, 'assets/brand/icon-192.png'), target: 'assets/brand/icon-192.png' },
  { source: join(SHARED, 'assets/brand/icon-512.png'), target: 'assets/brand/icon-512.png' },
  { source: join(SHARED, 'assets/brand/wordmark.svg'), target: 'assets/brand/wordmark.svg' },
  { source: join(SHARED, 'assets/brand/wordmark.png'), target: 'assets/brand/wordmark.png' },
];

const FONT_ASSETS = [
  { source: join(SHARED, 'assets/fonts/Inter-Regular.ttf'), target: 'assets/fonts/Inter-Regular.ttf' },
  { source: join(SHARED, 'assets/fonts/Inter-SemiBold.ttf'), target: 'assets/fonts/Inter-SemiBold.ttf' },
  { source: join(SHARED, 'assets/fonts/OFL.txt'), target: 'assets/fonts/OFL.txt' },
];

/**
 * Sólo la app nativa los consume: el icono de 1024 (iOS y splash) y el
 * foreground del icono adaptativo de Android. La landing sigue con 192/512:
 * ningún bundle web los importa, así que el artefacto no engorda.
 */
const NATIVE_BRAND_ASSETS = [
  { source: join(SHARED, 'assets/brand/icon-1024.png'), target: 'assets/brand/icon-1024.png' },
  {
    source: join(SHARED, 'assets/brand/adaptive-foreground.png'),
    target: 'assets/brand/adaptive-foreground.png',
  },
];

/** La landing necesita el icono (favicon) y las fuentes para no pedir nada externo. */
const TARGET_ASSETS = {
  expo: [...BRAND_ASSETS, ...FONT_ASSETS, ...NATIVE_BRAND_ASSETS],
  landing: [...BRAND_ASSETS, ...FONT_ASSETS],
};

const TARGET_GOLDEN = {
  expo: true,
  landing: false,
};

const counters = { written: 0, unchanged: 0 };
const drift = [];
const skipped = [];
const notes = [];

function log(message) {
  console.log(message);
}

function warn(message) {
  console.warn(`WARN: ${message}`);
}

function fatal(message) {
  console.error(`ERROR: ${message}`);
  process.exit(1);
}

function displayPath(absolute) {
  return relative(ROOT, absolute).split('\\').join('/');
}

function writePlanned(absolutePath, content) {
  const desired = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
  const current = existsSync(absolutePath) ? readFileSync(absolutePath) : null;

  if (current && current.equals(desired)) {
    counters.unchanged += 1;
    return;
  }

  if (checkOnly) {
    drift.push({ path: displayPath(absolutePath), reason: current ? 'contenido distinto' : 'no existe' });
    return;
  }

  mkdirSync(dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, desired);
  counters.written += 1;
  log(`  write     ${displayPath(absolutePath)}`);
}

function readJson(relativePath) {
  const absolute = join(ROOT, relativePath);
  try {
    return JSON.parse(readFileSync(absolute, 'utf8'));
  } catch (error) {
    fatal(`${relativePath}: no se pudo leer o parsear (${error.message})`);
  }
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

/** Verifica que los hashes registrados en PROVENANCE.md coincidan con los archivos. */
function verifyProvenance(provenancePath, assetDir) {
  const text = readFileSync(provenancePath, 'utf8');
  const entries = [];
  for (const line of text.split(/\r?\n/)) {
    const match = /^sha256\s+(\S+)\s+([0-9a-f]{64})$/.exec(line.trim());
    if (match) entries.push({ name: match[1], hash: match[2] });
  }

  if (entries.length === 0) {
    fatal(`${displayPath(provenancePath)}: no tiene líneas "sha256 <archivo> <hash>"`);
  }

  for (const entry of entries) {
    const absolute = join(assetDir, entry.name);
    if (!existsSync(absolute)) {
      fatal(`${displayPath(provenancePath)}: registra "${entry.name}" pero el archivo no existe`);
    }
    const actual = sha256(readFileSync(absolute));
    if (actual !== entry.hash) {
      fatal(
        `${entry.name}: sha256 no coincide con ${displayPath(provenancePath)}.\n` +
          `       registrado: ${entry.hash}\n       actual:     ${actual}\n` +
          `       Si el cambio es intencional, actualizá el hash en PROVENANCE.md y volvé a correr el sync.`,
      );
    }
  }

  return entries.length;
}

async function loadRasterizers() {
  try {
    const [{ Resvg }, pngjs] = await Promise.all([
      import('@resvg/resvg-js'),
      import('pngjs'),
    ]);
    return { Resvg, PNG: pngjs.PNG ?? pngjs.default?.PNG };
  } catch (error) {
    return { error };
  }
}

/** Compone RGBA sobre un color sólido y re-encoda a RGB (colorType 2, sin alpha). */
function toOpaqueRgb(pngBuffer, background, PNG) {
  const image = PNG.sync.read(pngBuffer);
  const hex = /^#?([0-9a-f]{6})$/i.exec(background);
  const fill = hex
    ? [parseInt(hex[1].slice(0, 2), 16), parseInt(hex[1].slice(2, 4), 16), parseInt(hex[1].slice(4, 6), 16)]
    : [0, 0, 0];

  for (let index = 0; index < image.data.length; index += 4) {
    const alpha = image.data[index + 3] / 255;
    if (alpha >= 1) {
      image.data[index + 3] = 255;
      continue;
    }
    for (let channel = 0; channel < 3; channel += 1) {
      image.data[index + channel] = Math.round(
        image.data[index + channel] * alpha + fill[channel] * (1 - alpha),
      );
    }
    image.data[index + 3] = 255;
  }

  return Buffer.from(PNG.sync.write(image, { colorType: 2, inputColorType: 6 }));
}

/**
 * El tile del icono ya viene en el SVG, pero resvg siempre escribe RGBA.
 * El App Store exige el icono de 1024 sin canal alpha, así que ese tamaño se
 * aplana sobre el color del tile y se escribe como RGB.
 */
async function rasterizeBrand() {
  const svgPath = join(SHARED, 'assets/brand/icon.svg');
  const sizes = [
    { width: 192, file: join(SHARED, 'assets/brand/icon-192.png') },
    { width: 512, file: join(SHARED, 'assets/brand/icon-512.png') },
    // 1024 es el mínimo que acepta el App Store y lo que pide el icono nativo.
    { width: 1024, file: join(SHARED, 'assets/brand/icon-1024.png') },
  ];

  if (noRaster) {
    for (const size of sizes) {
      if (!existsSync(size.file)) {
        fatal(`--no-raster requiere ${displayPath(size.file)}; corré el sync sin --no-raster una vez`);
      }
    }
    notes.push('--no-raster: se reutilizan los PNG de marca ya commiteados');
    return sizes.map((size) => ({ ...size, buffer: readFileSync(size.file) }));
  }

  const { Resvg, PNG, error } = await loadRasterizers();
  if (!Resvg || !PNG) {
    for (const size of sizes) {
      if (!existsSync(size.file)) {
        fatal(
          `no se pudieron cargar @resvg/resvg-js y pngjs (${error?.message}) y falta ${displayPath(size.file)}.\n` +
            '       Corré `npm install` (o el sync con --no-raster si los PNG ya existen).',
        );
      }
    }
    warn(`no se pudieron cargar @resvg/resvg-js y pngjs (${error?.message}); se usan los PNG existentes`);
    return sizes.map((size) => ({ ...size, buffer: readFileSync(size.file) }));
  }

  const svg = readFileSync(svgPath);
  const tile = /<rect[^>]*fill="(#[0-9a-fA-F]{6})"/.exec(svg.toString('utf8'))?.[1] ?? '#09090B';

  return sizes.map((size) => {
    const png = new Resvg(svg, {
      fitTo: { mode: 'width', value: size.width },
      background: tile,
    })
      .render()
      .asPng();
    const buffer = Buffer.from(png);
    // 192/512 conservan alpha (favicon y app web); 1024 es el icono nativo iOS.
    return { ...size, buffer: size.width === 1024 ? toOpaqueRgb(buffer, tile, PNG) : buffer };
  });
}

/** Wordmark blanco sobre transparente, 900 px de ancho, derivado del SVG. */
async function rasterizeWordmark() {
  const svgPath = join(SHARED, 'assets/brand/wordmark.svg');
  const file = join(SHARED, 'assets/brand/wordmark.png');
  const width = 900;

  if (noRaster) {
    if (!existsSync(file)) {
      fatal(`--no-raster requiere ${displayPath(file)}; corré el sync sin --no-raster una vez`);
    }
    notes.push('--no-raster: se reutiliza wordmark.png');
    return { file, buffer: readFileSync(file) };
  }

  const { Resvg, error } = await loadRasterizers();
  if (!Resvg) {
    if (!existsSync(file)) {
      fatal(
        `no se pudo cargar @resvg/resvg-js (${error?.message}) y falta ${displayPath(file)}.\n` +
          '       Corré `npm install` (o el sync con --no-raster si el PNG ya existe).',
      );
    }
    warn(`no se pudo cargar @resvg/resvg-js (${error?.message}); se usa el wordmark existente`);
    return { file, buffer: readFileSync(file) };
  }

  const svg = readFileSync(svgPath);
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng();
  return { file, buffer: Buffer.from(png) };
}

/**
 * Foreground del icono adaptativo de Android: el glifo al 75 % de un canvas
 * transparente de 1024 px. Fuera de esa zona segura el recorte del launcher
 * (círculo, squircle, gota) se come el arte. Se anida el SVG de marca en vez de
 * duplicar el dibujo: un solo original, dos derivados.
 */
async function rasterizeAdaptive() {
  const svgPath = join(SHARED, 'assets/brand/icon.svg');
  const file = join(SHARED, 'assets/brand/adaptive-foreground.png');
  const size = 1024;
  const inset = size / 8;

  if (noRaster) {
    if (!existsSync(file)) {
      fatal(`--no-raster requiere ${displayPath(file)}; corré el sync sin --no-raster una vez`);
    }
    return { file, buffer: readFileSync(file) };
  }

  let Resvg;
  try {
    ({ Resvg } = await import('@resvg/resvg-js'));
  } catch (error) {
    if (!existsSync(file)) {
      fatal(
        `no se pudo cargar @resvg/resvg-js (${error.message}) y falta ${displayPath(file)}.\n` +
          '       Corré `npm install` (o el sync con --no-raster si el PNG ya existe).',
      );
    }
    warn(`no se pudo cargar @resvg/resvg-js (${error.message}); se usa el foreground existente`);
    return { file, buffer: readFileSync(file) };
  }

  const source = readFileSync(svgPath, 'utf8');
  const viewBox = /viewBox="([^"]+)"/.exec(source)?.[1] ?? '0 0 512 512';
  // El tag raíz se reescribe entero: el width/height="100%" del original no
  // aplica adentro de otro canvas y el viewBox tiene que seguir siendo el suyo.
  const nested = source.replace(
    /^<svg[^>]*>/,
    `<svg x="${inset}" y="${inset}" width="${size - inset * 2}" height="${size - inset * 2}" viewBox="${viewBox}">`,
  );
  const canvas = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${nested}</svg>`;

  const png = new Resvg(Buffer.from(canvas), { fitTo: { mode: 'width', value: size } })
    .render()
    .asPng();
  return { file, buffer: Buffer.from(png) };
}

async function main() {
  log(`NearbyIG demo sync${checkOnly ? ' (check)' : ''}`);

  const fixtures = readJson('demo/shared/fixtures.json');
  const copy = readJson('demo/shared/copy.json');
  /**
   * Catálogo EN: hermano de `copy.json`, **fuera** de `datasetBasis`. Si existe,
   * el sync valida la paridad y lo emite en `src/generated/copy.ts`. No entra en
   * el hash: `datasetId` y golden quedan congelados.
   */
  const copyEnPath = join(SHARED, 'copy.en.json');
  const copyEn = existsSync(copyEnPath) ? readJson('demo/shared/copy.en.json') : null;
  if (copyEn !== null) {
    try {
      assertCopyEnParity(copy, copyEn);
    } catch (error) {
      fatal(error.message);
    }
  }
  const tokens = readJson('demo/shared/design-tokens.json');
  const photos = readJson('demo/shared/photos.json');
  const demoVersion = readJson('package.json').version;

  const datasetId = datasetIdOf({ fixtures, copy, designTokens: tokens, photos });
  log(`  dataset   ${datasetId}`);

  const brandHashes = verifyProvenance(
    join(SHARED, 'assets/brand/PROVENANCE.md'),
    join(SHARED, 'assets/brand'),
  );
  const fontHashes = verifyProvenance(
    join(SHARED, 'assets/fonts/PROVENANCE.md'),
    join(SHARED, 'assets/fonts'),
  );
  log(`  provenance ${brandHashes + fontHashes} hash(es) verificados`);

  const rendered = await rasterizeBrand();
  for (const size of rendered) {
    writePlanned(size.file, size.buffer);
  }

  const adaptive = await rasterizeAdaptive();
  writePlanned(adaptive.file, adaptive.buffer);

  const wordmark = await rasterizeWordmark();
  writePlanned(wordmark.file, wordmark.buffer);

  const selectedTargets =
    targetArg === 'all' ? Object.keys(TARGETS) : [targetArg];
  for (const target of selectedTargets) {
    if (!(target in TARGETS)) {
      fatal(`--target desconocido: ${target} (válidos: all, ${Object.keys(TARGETS).join(', ')})`);
    }
  }

  const generated = buildGeneratedFiles({
    fixtures,
    copy,
    copyEn,
    tokens,
    photos,
    datasetId,
    demoVersion,
  });

  for (const target of selectedTargets) {
    const { root, label } = TARGETS[target];
    if (!existsSync(root)) {
      skipped.push(`${label} (target inexistente)`);
      continue;
    }

    for (const asset of TARGET_ASSETS[target]) {
      if (!existsSync(asset.source)) {
        fatal(`falta el asset fuente ${displayPath(asset.source)}`);
      }
      writePlanned(join(root, asset.target), readFileSync(asset.source));
    }

    if (TARGET_GOLDEN[target]) {
      for (const file of readdirSync(join(SHARED, 'golden')).sort()) {
        const absolute = join(SHARED, 'golden', file);
        if (!statSync(absolute).isFile()) continue;
        writePlanned(join(root, 'test/golden', file), readFileSync(absolute));
      }
    }

    const files = generated[target] ?? {};
    for (const relativePath of Object.keys(files).sort()) {
      writePlanned(join(root, relativePath), files[relativePath]);
    }
  }

  for (const note of notes) {
    log(`  note      ${note}`);
  }
  for (const entry of skipped) {
    log(`  skipped   ${entry}`);
  }

  if (checkOnly) {
    if (drift.length > 0) {
      console.error(`\nDRIFT: ${drift.length} archivo(s) generado(s) desactualizado(s):`);
      for (const entry of drift) {
        console.error(`  - ${entry.path} (${entry.reason})`);
      }
      console.error('\nCorré `node scripts/sync-demo-assets.mjs` y commiteá el resultado.');
      process.exit(1);
    }
    log(`\nOK (check): ${counters.unchanged} archivo(s) al día, 0 drift.`);
    return;
  }

  log(`\nOK: ${counters.written} archivo(s) escrito(s), ${counters.unchanged} sin cambios, ${skipped.length} target(s) omitido(s).`);
}

main().catch((error) => {
  console.error(`ERROR: ${error.stack ?? error.message}`);
  process.exit(1);
});
