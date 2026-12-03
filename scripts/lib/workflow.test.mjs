import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

/**
 * El deploy es un contrato: un solo workflow **de Pages**, que publica únicamente
 * la landing y las páginas legales, gate antes del upload y permisos de Pages sólo
 * en el job de deploy. Estos checks son estáticos: no reemplazan la corrida real
 * en Actions.
 *
 * Otros workflows están permitidos mientras no publiquen Pages. `contract.yml`, por
 * ejemplo, sólo corre el gate del contrato: leer el directorio entero no dice nada
 * sobre quién deploya, así que la regla se expresa sobre lo que el workflow hace.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKFLOWS = join(ROOT, '.github', 'workflows');
const PAGES_WORKFLOW = 'pages.yml';
const source = readFileSync(join(WORKFLOWS, PAGES_WORKFLOW), 'utf8');
const workflowFiles = () => readdirSync(WORKFLOWS).filter((file) => /\.ya?ml$/.test(file));

/**
 * Marcadores de un workflow que publica Pages: desplegar, subir el artefacto, pedir
 * el permiso o declarar el environment del deploy. `pages: read` también cuenta:
 * un workflow que lee Pages es un workflow de Pages, y acá hay uno solo.
 */
const PAGES_MARKERS = [
  { pattern: /uses:\s*actions\/deploy-pages@/, label: 'usa actions/deploy-pages' },
  { pattern: /uses:\s*actions\/upload-pages-artifact@/, label: 'usa actions/upload-pages-artifact' },
  { pattern: /^\s+pages:\s*(read|write)\s*$/m, label: 'declara permisos de Pages' },
  {
    pattern: /^\s+environment:\s*\n\s+name:\s*github-pages\s*$/m,
    label: 'declara el environment github-pages',
  },
];

/** Devuelve el bloque de un job (desde su clave hasta el próximo job de nivel 2). */
function job(name) {
  const start = source.indexOf(`\n  ${name}:`);
  assert.ok(start >= 0, `falta el job ${name}`);
  const rest = source.slice(start + 1);
  const next = rest.search(/\n  [a-z-]+:\n/);
  return next === -1 ? rest : rest.slice(0, next);
}

test('pages.yml es el workflow que publica Pages y no habilita el sitio', () => {
  assert.ok(workflowFiles().includes(PAGES_WORKFLOW), `falta ${PAGES_WORKFLOW}`);
  // El guard no puede ser vacío: el dueño del deploy tiene que deployar de verdad.
  assert.match(source, /actions\/deploy-pages@v4/, 'pages.yml debe desplegar con actions/deploy-pages');
  assert.ok(!/enablement:\s*true/.test(source), 'el workflow no debe habilitar Pages');
  assert.ok(!/enable-pages|create-pages-site|POST \/repos\/.*\/pages/.test(source), 'sin pasos que creen el sitio');
});

test('ningún otro workflow publica Pages ni pide sus permisos', () => {
  for (const file of workflowFiles().filter((name) => name !== PAGES_WORKFLOW)) {
    const content = readFileSync(join(WORKFLOWS, file), 'utf8');
    for (const { pattern, label } of PAGES_MARKERS) {
      assert.ok(!pattern.test(content), `${file} ${label}: el deploy de Pages es sólo de ${PAGES_WORKFLOW}`);
    }
  }
});

test('el gate del contrato corre en su propio workflow, con el Node de Pages', () => {
  const contract = readFileSync(join(WORKFLOWS, 'contract.yml'), 'utf8');
  const pagesNode = /node-version:\s*([0-9.]+)/.exec(source)?.[1];
  assert.ok(pagesNode, 'pages.yml debe fijar node-version');

  for (const command of ['npm ci', 'npm run contract:check', 'npm run test:scripts']) {
    assert.ok(contract.includes(command), `contract.yml no corre "${command}"`);
  }
  assert.match(contract, /permissions:\n {2}contents: read\n/, 'contract.yml sólo necesita leer el repo');
  assert.match(contract, /concurrency:\n {2}group: /, 'contract.yml debe cancelar runs viejos del mismo ref');
  assert.ok(
    contract.includes(`node-version: ${pagesNode}`),
    `contract.yml debe usar Node ${pagesNode}, el mismo que pages.yml`,
  );
});

test('dispara en push a main, PR y ejecución manual', () => {
  assert.match(source, /on:\n  push:\n    branches: \[main\]/);
  assert.match(source, /  pull_request:\n/);
  assert.match(source, /  workflow_dispatch:\n/);
});

test('checks corre validación, drift, tests y builds de verificación', () => {
  const checks = job('checks');
  for (const command of [
    'node scripts/validate-fixtures.mjs',
    'node scripts/sync-demo-assets.mjs --check',
    'npm run test:scripts',
    'npm --prefix demo/expo-demo ci',
    'npm --prefix demo/expo-demo run typecheck',
    'npm --prefix demo/expo-demo run test',
  ]) {
    assert.ok(checks.includes(command), `checks no ejecuta "${command}"`);
  }
  assert.ok(!checks.includes('upload-pages-artifact'), 'checks no debe subir artefactos');
});

test('el build no resuelve base path ni compila nada', () => {
  const build = job('build');
  // La landing se copia tal cual: los enlaces son relativos o apuntan al origen
  // canónico, así que no hacen falta base path, Node ni bundler.
  assert.ok(!build.includes('configure-pages'), 'Pages no necesita leer el sitio');
  assert.ok(!build.includes('setup-node'), 'el build no compila: no necesita Node');
  assert.ok(!build.includes('npm ci'), 'el build no instala dependencias');
});

test('el build copia sólo la landing y las páginas legales', () => {
  const build = job('build');
  assert.ok(build.includes('cp -R demo/landing/. pages-site/'), 'falta la copia de demo/landing');
  assert.match(build, /path: pages-site/);
  assert.ok(!build.includes('Expo export'), 'Pages no debe compilar la app Expo');
  assert.ok(!build.includes('assemble-site.mjs'), 'Pages no debe ensamblar el sitio completo');
  assert.ok(!/\/NearbyIG/.test(source), 'el workflow no debe hardcodear el nombre del repo');
});

test('fija Node 22 y no reintroduce el toolchain retirado', () => {
  assert.ok(source.includes('node-version: 22'), 'checks debe fijar Node 22');
  // La aguja va por fragmentos (mismo patrón que `demo-cleanliness.test.mjs`): el
  // guard de no-reintroducción escanea `scripts/` y no debe auto-detectarse.
  const legacy = new RegExp(['flu', 'tter'].join(''), 'i');
  assert.ok(!legacy.test(source), 'pages.yml no debe referenciar el toolchain retirado');
});

test('sube la landing después de copiarla', () => {
  const build = job('build');
  const copyAt = build.indexOf('cp -R demo/landing/. pages-site/');
  const uploadAt = build.indexOf('actions/upload-pages-artifact@v4');
  assert.ok(copyAt >= 0, 'build debe copiar demo/landing');
  assert.ok(uploadAt > copyAt, 'la copia debe correr antes del upload');
  assert.ok(build.includes('path: pages-site'), 'el upload debe apuntar a pages-site/');
  assert.ok(!build.includes('include-hidden-files'), 'no usar inputs no soportados por upload-pages-artifact@v4');
});

test('Pages no construye el contrato ni la app Expo', () => {
  const build = job('build');
  for (const marker of ['npm run contract:docs', 'Expo export', 'assemble-site.mjs']) {
    assert.ok(!build.includes(marker), `Pages no debe construir ${marker}`);
  }
});

test('la copia de Pages enlaza la app en el origen canónico', () => {
  const build = job('build');
  assert.match(
    build,
    /sed -i .*https:\/\/nearbyig\.tech\/expo\//,
    'el build debe reescribir ./expo/ al origen canónico (Pages no publica la app)',
  );
  // La fuente sigue relativa: el audit del sitio canónico la exige así.
  const landing = readFileSync(join(ROOT, 'demo', 'landing', 'index.html'), 'utf8');
  assert.ok(landing.includes('href="./expo/"'), 'la fuente debe seguir enlazando ./expo/');
});

test('publica con permisos de Pages sólo en el job de deploy', () => {
  const deploy = job('deploy');
  assert.match(deploy, /pages: write/);
  assert.match(deploy, /id-token: write/);
  assert.match(deploy, /environment:\n      name: github-pages/);
  assert.ok(deploy.includes('actions/deploy-pages@v4'));

  for (const name of ['checks', 'build']) {
    const block = job(name);
    assert.ok(!/pages: write/.test(block), `${name} no debe tener pages: write`);
    assert.ok(!/id-token: write/.test(block), `${name} no debe tener id-token: write`);
  }
});

test('el nivel workflow sólo lee el repo y pages: write vive en deploy', () => {
  const permissions = source.slice(source.indexOf('\npermissions:'), source.indexOf('\nconcurrency:'));
  assert.match(permissions, /contents: read/);
  assert.ok(!/pages: read/.test(permissions), 'nadie lee el sitio de Pages: no hace falta pages: read');
  assert.ok(!/pages: write/.test(permissions), 'pages: write no debe estar a nivel workflow');
  assert.equal((source.match(/^\s+pages: write$/gm) ?? []).length, 1, 'pages: write se declara una sola vez');
});
