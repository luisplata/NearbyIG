#!/usr/bin/env node
/**
 * Deriva los SVG de marca desde los vectores oficiales del cliente.
 *
 * Fuente (byte a byte, nunca se edita a mano):
 *   demo/shared/assets/brand/source/nearby_icono.svg
 *   demo/shared/assets/brand/source/nearby_texto.svg
 *
 * Derivados:
 *   demo/shared/assets/brand/icon.svg      tile #09090B + glyph oficial centrado
 *   demo/shared/assets/brand/wordmark.svg  sólo el grupo `texto-nearby`, viewBox sin aire
 *
 * El glyph se envuelve en un transform calculado, no se redibuja: se preservan
 * los 6 paths oficiales y su `fill-rule`. El viewBox del wordmark sale de
 * escanear el alpha de un render a 4× (nada de márgenes a ojo).
 *
 * Es determinista: misma fuente + misma versión de resvg → mismos bytes. Sólo
 * escribe cuando el contenido cambia, así que dos corridas seguidas dejan el
 * árbol limpio.
 *
 * Flags:
 *   --check   no escribe: falla si un derivado quedó desactualizado (drift)
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BRAND = join(ROOT, 'demo', 'shared', 'assets', 'brand');
const SOURCE = join(BRAND, 'source');

/** Canvas del icono y zona que ocupa el glyph dentro de él (padding parejo). */
const ICON_CANVAS = 512;
const ICON_GLYPH_BOX = 400;
const ICON_TILE_RADIUS = 116;
const TILE_COLOR = '#09090B';
const GLYPH_COLOR = '#FECA31';

/** Precisión de render para medir el bbox del wordmark (4 px por unidad). */
const MEASURE_SCALE = 4;

const checkOnly = process.argv.slice(2).includes('--check');

const drift = [];
const counters = { written: 0, unchanged: 0 };

function displayPath(absolute) {
  return relative(ROOT, absolute).split('\\').join('/');
}

function fatal(message) {
  console.error(`ERROR: ${message}`);
  process.exit(1);
}

function readSource(name) {
  const absolute = join(SOURCE, name);
  if (!existsSync(absolute)) fatal(`falta la fuente oficial ${displayPath(absolute)}`);
  return readFileSync(absolute, 'utf8').replace(/\r\n/g, '\n');
}

/** Extrae el contenido de `<g id="...">` sin reindentar ni reescribir los paths. */
function extractGroup(svg, id) {
  const pattern = new RegExp(`^([ \\t]*)<g id="${id}"[^>]*>\\n([\\s\\S]*?)^\\1</g>`, 'm');
  const match = pattern.exec(svg);
  if (!match) fatal(`no se encontró el grupo id="${id}" en la fuente`);
  return match[2];
}

function viewBoxOf(svg) {
  const match = /viewBox="([^"]+)"/.exec(svg);
  if (!match) fatal('la fuente no declara viewBox');
  const values = match[1].trim().split(/[\s,]+/).map(Number);
  if (values.length !== 4 || values.some((value) => !Number.isFinite(value))) {
    fatal(`viewBox inválido en la fuente: "${match[1]}"`);
  }
  const [x, y, width, height] = values;
  return { x, y, width, height };
}

/** Redondeo estable: sin `-0`, sin notación científica. */
function num(value, digits) {
  const rounded = Number(value.toFixed(digits));
  return String(rounded === 0 ? 0 : rounded);
}

function writeIfChanged(absolute, content) {
  const desired = Buffer.from(content, 'utf8');
  const current = existsSync(absolute) ? readFileSync(absolute) : null;

  if (current && current.equals(desired)) {
    counters.unchanged += 1;
    console.log(`  unchanged ${displayPath(absolute)}`);
    return;
  }

  if (checkOnly) {
    drift.push(displayPath(absolute));
    return;
  }

  writeFileSync(absolute, desired);
  counters.written += 1;
  console.log(`  write     ${displayPath(absolute)}`);
}

/**
 * Icono: el glyph oficial dentro de un tile negro. `s` es el mayor escalado
 * uniforme que entra en la caja de 400 px; `tx`/`ty` centran la caja del glyph
 * (no su origen) en el canvas.
 */
function deriveIcon() {
  const source = readSource('nearby_icono.svg');
  const glyph = extractGroup(source, 'icono');
  const viewBox = viewBoxOf(source);

  const scale = Math.min(ICON_GLYPH_BOX / viewBox.width, ICON_GLYPH_BOX / viewBox.height);
  const tx = (ICON_CANVAS - viewBox.width * scale) / 2 - viewBox.x * scale;
  const ty = (ICON_CANVAS - viewBox.height * scale) / 2 - viewBox.y * scale;

  const paths = glyph
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('<path'))
    .map((line) => `    ${line}`)
    .join('\n');

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ICON_CANVAS} ${ICON_CANVAS}" width="${ICON_CANVAS}" height="${ICON_CANVAS}">`,
    `  <rect width="${ICON_CANVAS}" height="${ICON_CANVAS}" rx="${ICON_TILE_RADIUS}" fill="${TILE_COLOR}"/>`,
    `  <g transform="translate(${num(tx, 4)},${num(ty, 4)}) scale(${num(scale, 6)})" fill="${GLYPH_COLOR}">`,
    paths,
    '  </g>',
    '</svg>',
    '',
  ].join('\n');
}

/**
 * Wordmark: sólo `texto-nearby`, blanco y con el viewBox recortado al bbox real.
 * El bbox se mide renderizando el grupo a 4× y escaneando los píxeles con
 * alpha > 0; se redondea hacia afuera para no cortar el antialias.
 */
async function deriveWordmark() {
  const source = readSource('nearby_texto.svg');
  const group = extractGroup(source, 'texto-nearby');
  const viewBox = viewBoxOf(source);
  const paths = group
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('<path'))
    .map((line) => `    ${line}`)
    .join('\n');

  const measureWidth = Math.round(viewBox.width * MEASURE_SCALE);
  const measureHeight = Math.round(viewBox.height * MEASURE_SCALE);
  const measureSvg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}" width="${measureWidth}" height="${measureHeight}">`,
    '  <g fill="#FFFFFF">',
    paths,
    '  </g>',
    '</svg>',
  ].join('\n');

  let Resvg;
  let PNG;
  try {
    ({ Resvg } = await import('@resvg/resvg-js'));
    ({ PNG } = await import('pngjs'));
  } catch (error) {
    fatal(
      `se necesitan @resvg/resvg-js y pngjs para medir el wordmark (${error.message}).\n` +
        '       Corré `npm install` y volvé a intentar.',
    );
  }

  const png = PNG.sync.read(
    Buffer.from(
      new Resvg(Buffer.from(measureSvg), { fitTo: { mode: 'width', value: measureWidth } })
        .render()
        .asPng(),
    ),
  );

  let minX = png.width;
  let minY = png.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      if (png.data[(y * png.width + x) * 4 + 3] === 0) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) fatal('el grupo texto-nearby no renderizó ningún píxel opaco');

  const scaleX = viewBox.width / measureWidth;
  const scaleY = viewBox.height / measureHeight;
  const x = Math.floor(viewBox.x + minX * scaleX);
  const y = Math.floor(viewBox.y + minY * scaleY);
  const right = Math.ceil(viewBox.x + (maxX + 1) * scaleX);
  const bottom = Math.ceil(viewBox.y + (maxY + 1) * scaleY);
  const width = right - x;
  const height = bottom - y;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${width} ${height}" width="${width}" height="${height}">`,
    '  <g id="texto-nearby" fill="#FFFFFF">',
    paths,
    '  </g>',
    '</svg>',
    '',
  ].join('\n');
}

async function main() {
  console.log(`NearbyIG brand derive${checkOnly ? ' (check)' : ''}`);
  console.log(`  source    ${displayPath(SOURCE)}`);

  writeIfChanged(join(BRAND, 'icon.svg'), deriveIcon());
  writeIfChanged(join(BRAND, 'wordmark.svg'), await deriveWordmark());

  if (checkOnly) {
    if (drift.length > 0) {
      console.error(`\nDRIFT: ${drift.length} SVG derivado(s) desactualizado(s):`);
      for (const path of drift) console.error(`  - ${path}`);
      console.error('\nCorré `node scripts/derive-brand.mjs` y commiteá el resultado.');
      process.exit(1);
    }
    console.log(`\nOK (check): ${counters.unchanged} SVG al día, 0 drift.`);
    return;
  }

  console.log(`\nOK: ${counters.written} escrito(s), ${counters.unchanged} sin cambios.`);
}

main().catch((error) => {
  console.error(`ERROR: ${error.stack ?? error.message}`);
  process.exit(1);
});
