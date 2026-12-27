import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';

import { demoEnabled } from '../src/live/demoFlag';

const original = process.env.EXPO_PUBLIC_DEMO_ENABLED;

afterEach(() => {
  if (original === undefined) {
    delete process.env.EXPO_PUBLIC_DEMO_ENABLED;
  } else {
    process.env.EXPO_PUBLIC_DEMO_ENABLED = original;
  }
});

describe('flag de demo en el build', () => {
  it('sin variable el modo demo está disponible (web y desarrollo)', () => {
    delete process.env.EXPO_PUBLIC_DEMO_ENABLED;
    expect(demoEnabled()).toBe(true);
  });

  it('con EXPO_PUBLIC_DEMO_ENABLED=false el demo queda apagado (release de Play)', () => {
    process.env.EXPO_PUBLIC_DEMO_ENABLED = 'false';
    expect(demoEnabled()).toBe(false);
  });

  it('cualquier otro valor deja el demo encendido', () => {
    process.env.EXPO_PUBLIC_DEMO_ENABLED = 'true';
    expect(demoEnabled()).toBe(true);
  });
});

describe('el botón de demo depende del flag', () => {
  it('la pantalla de login sólo ofrece "Entrar como demo" dentro del flag', () => {
    const source = readFileSync(
      new URL('../src/components/GoogleAuthScreen.tsx', import.meta.url),
      'utf8',
    );
    assert.ok(source.includes('demoEnabled()'), 'GoogleAuthScreen debe consultar demoEnabled()');
    assert.match(
      source,
      /demoEnabled\(\) \? \([\s\S]*?liveText\('authDemo'\)[\s\S]*?\) : null/,
      'el botón de demo tiene que quedar dentro del condicional',
    );
  });
});
