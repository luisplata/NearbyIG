import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import pngjs from 'pngjs';

/**
 * Gate de los assets de marca oficiales.
 *
 * La marca es del cliente: la fuente vive en `source/` byte a byte y los SVG de
 * trabajo los deriva `scripts/derive-brand.mjs`. Este test fija lo que el
 * remedio no puede volver a romper:
 *  - el icono es el glyph oficial sobre el tile `#09090B` (no la reconstrucción
 *    propia con `#FFC61A` ni los trazos con `stroke-linecap`);
 *  - el wordmark no arrastra el slogan (lo pone la app con copy propio);
 *  - cada PNG declara el tamaño y el modo de color que exige su plataforma
 *    (iOS: 1024 opaco; Android: foreground con alpha; wordmark: 900 px).
 */

const { PNG } = pngjs;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BRAND = join(ROOT, 'demo', 'shared', 'assets', 'brand');

const iconSvg = readFileSync(join(BRAND, 'icon.svg'), 'utf8');
const wordmarkSvg = readFileSync(join(BRAND, 'wordmark.svg'), 'utf8');
const tokens = JSON.parse(
  readFileSync(join(ROOT, 'demo', 'shared', 'design-tokens.json'), 'utf8'),
);

/** Lee el IHDR de un PNG sin decodificar píxeles. */
function ihdr(file) {
  const bytes = readFileSync(join(BRAND, file));
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    bitDepth: bytes[24],
    colorType: bytes[25],
  };
}

/** Caja de los píxeles con alpha > 0. */
function alphaBox(file) {
  const image = PNG.sync.read(readFileSync(join(BRAND, file)));
  let minX = image.width;
  let minY = image.height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      if (image.data[(y * image.width + x) * 4 + 3] === 0) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  assert.notEqual(maxX, -1, `${file} no tiene ningún píxel opaco`);
  return {
    width: image.width,
    height: image.height,
    left: minX,
    right: image.width - 1 - maxX,
    top: minY,
    bottom: image.height - 1 - maxY,
  };
}

test('la fuente oficial está versionada y sin el lockup full-bleed', () => {
  const iconSource = join(BRAND, 'source', 'nearby_icono.svg');
  const textSource = join(BRAND, 'source', 'nearby_texto.svg');

  assert.ok(existsSync(iconSource), 'falta source/nearby_icono.svg');
  assert.ok(existsSync(textSource), 'falta source/nearby_texto.svg');

  assert.match(
    readFileSync(iconSource, 'utf8'),
    /viewBox="352 431 648 674"/,
    'source/nearby_icono.svg no es el glyph oficial entregado',
  );
  assert.match(
    readFileSync(textSource, 'utf8'),
    /viewBox="1092 477 1287 618"/,
    'source/nearby_texto.svg no es el texto oficial entregado',
  );

  assert.equal(
    existsSync(join(BRAND, 'source', 'nearby_logo_completo.svg')),
    false,
    'nearby_logo_completo.svg no se versiona: el lockup con fondo negro no se usa',
  );
});

test('icon.svg es el tile oficial con el glyph centrado', () => {
  assert.match(iconSvg, /viewBox="0 0 512 512"/, 'el canvas del icono es 512×512');
  assert.match(
    iconSvg,
    /<rect width="512" height="512" rx="116" fill="#09090B"\/>/,
    'falta el tile #09090B con rx 116',
  );
  assert.match(iconSvg, /<g transform="translate\([^)]+\) scale\([^)]+\)" fill="#FECA31">/);
  assert.equal(
    (iconSvg.match(/fill-rule="evenodd"/g) ?? []).length,
    6,
    'el glyph oficial son 6 paths con fill-rule, sin redibujar',
  );
  assert.equal((iconSvg.match(/<path /g) ?? []).length, 6, 'el icono no agrega ni pierde paths');
});

test('icon.svg no conserva restos de la reconstrucción propia', () => {
  assert.doesNotMatch(iconSvg, /#FFC61A/i, 'el amarillo viejo no puede quedar en el icono');
  assert.doesNotMatch(iconSvg, /stroke-linecap/, 'el hexágono reconstruido usaba stroke-linecap');
  assert.doesNotMatch(iconSvg, /stroke=/, 'el glyph oficial no usa trazos');
});

test('wordmark.svg recorta sólo el wordmark, en blanco', () => {
  assert.doesNotMatch(wordmarkSvg, /texto-slogan/, 'el slogan no va en el wordmark');
  assert.doesNotMatch(wordmarkSvg, /texto-proximity|texto-social-network/i);
  assert.doesNotMatch(wordmarkSvg, /PROXIMITY/i, 'el slogan lo pone la app, no el SVG');
  assert.match(wordmarkSvg, /id="texto-nearby"/, 'falta el grupo oficial del wordmark');
  assert.match(wordmarkSvg, /fill="#FFFFFF"/, 'el wordmark de la app es blanco');

  const viewBox = /viewBox="([^"]+)"/.exec(wordmarkSvg)?.[1]?.split(/\s+/).map(Number);
  assert.ok(Array.isArray(viewBox) && viewBox.length === 4, 'el wordmark no declara viewBox');
  const [, , width, height] = viewBox;
  // El alto del recorte medido es 460: lejos de los ~618 del SVG original y de
  // cualquier viewBox con aire. La banda es angosta a propósito.
  assert.ok(height >= 450 && height <= 470, `alto del wordmark fuera de rango: ${height}`);
  assert.ok(width >= 1230 && width <= 1265, `ancho del wordmark fuera de rango: ${width}`);
});

test('los PNG declaran el tamaño y el modo de color de cada plataforma', () => {
  const square = (side, colorType, file) => {
    const header = ihdr(file);
    assert.equal(header.width, side, `${file}: ancho`);
    assert.equal(header.height, side, `${file}: alto`);
    assert.equal(header.bitDepth, 8, `${file}: profundidad`);
    assert.equal(header.colorType, colorType, `${file}: colorType`);
  };

  square(192, 6, 'icon-192.png');
  square(512, 6, 'icon-512.png');
  // iOS rechaza el icono con canal alpha: 1024 tiene que ser RGB (colorType 2).
  square(1024, 2, 'icon-1024.png');
  // Android necesita el foreground con alpha para recortarlo en el launcher.
  square(1024, 6, 'adaptive-foreground.png');

  const wordmark = ihdr('wordmark.png');
  assert.equal(wordmark.width, 900, 'wordmark.png debe medir 900 px de ancho');
  assert.equal(wordmark.colorType, 6, 'wordmark.png debe ser RGBA (blanco sobre transparente)');
});

test('wordmark.png no tiene aire: el recorte toca los bordes', () => {
  const box = alphaBox('wordmark.png');
  assert.ok(box.left <= 2, `margen izquierdo: ${box.left} px`);
  assert.ok(box.right <= 2, `margen derecho: ${box.right} px`);
  assert.ok(box.top <= 2, `margen superior: ${box.top} px`);
  assert.ok(box.bottom <= 2, `margen inferior: ${box.bottom} px`);

  const viewBox = /viewBox="([^"]+)"/.exec(wordmarkSvg)[1].split(/\s+/).map(Number);
  const expectedHeight = Math.round((900 * viewBox[3]) / viewBox[2]);
  assert.ok(
    Math.abs(box.height - expectedHeight) <= 1,
    `el PNG (${box.height}) no respeta el aspect del viewBox (${expectedHeight})`,
  );
});

test('icon-1024.png es opaco: ni un píxel con alpha', () => {
  const image = PNG.sync.read(readFileSync(join(BRAND, 'icon-1024.png')));
  for (let index = 3; index < image.data.length; index += 4) {
    assert.equal(image.data[index], 255, `píxel ${(index - 3) / 4} con alpha en el icono de iOS`);
  }
});

test('el accent de la UI es el amarillo oficial', () => {
  // Marca y UI no pueden separarse: si alguien vuelve a `#FFD600`, la app deja
  // de tener el color del logo. La landing tiene su propia paleta inline y queda
  // fuera de este test a propósito.
  assert.equal(tokens.color.accent, '#FECA31');
  assert.match(iconSvg, /#FECA31/, 'el icono usa el amarillo oficial');
});
