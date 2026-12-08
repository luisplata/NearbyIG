/**
 * Contrato de copy por locale.
 *
 * Cada módulo de copy declara su par `{ es, en }` con `defineCopy` y obtiene un
 * `text()` con la misma firma que ya tenían. El ES es la fuente de verdad de las
 * claves; el EN debe cubrirlas todas. Las variantes plurales (`key.one`,
 * `key.other`) son opcionales: el tipo no obliga a 428 plurales y la cobertura
 * de las superficies que los usan la vigila un test.
 */
import { getLocale } from './locale';

export type Params = Record<string, string | number>;

/** Interpola `{name}` sin motor de templates. Un parámetro faltante deja `{name}`. */
export function interpolate(template: string, params: Params = {}): string {
  let out = template;
  for (const [name, value] of Object.entries(params)) {
    out = out.split(`{${name}}`).join(String(value));
  }
  return out;
}

export type CopyPair<T extends Record<string, string>> = {
  es: T;
  en: { [K in keyof T]: string } &
    Partial<Record<`${keyof T & string}.one` | `${keyof T & string}.other`, string>>;
};

/** Declara un par ES/EN. `en` debe cubrir cada clave de `es`. */
export function defineCopy<const T extends Record<string, string>>(
  pair: CopyPair<T>,
): CopyPair<T> {
  return pair;
}

export type CopyText<K extends string> = ((key: K, params?: Params) => string) & {
  /** Usa `key.one` para 1 y `key.other` para el resto; cae al texto base. */
  plural(key: K, count: number, params?: Params): string;
};

/** Texto del catálogo del módulo: locale activo → ES → `[key]`. */
export function copyText<T extends Record<string, string>>(
  pair: CopyPair<T>,
): CopyText<keyof T & string> {
  const read = (key: string): string | undefined => {
    const active: Record<string, string | undefined> =
      getLocale() === 'en' ? (pair.en as Record<string, string | undefined>) : pair.es;
    const value = active[key];
    if (value !== undefined) return value;
    return (pair.es as Record<string, string | undefined>)[key];
  };

  const text = (key: string, params: Params = {}): string => {
    const raw = read(key);
    return raw === undefined ? `[${key}]` : interpolate(raw, params);
  };

  text.plural = (key: string, count: number, params: Params = {}): string => {
    const suffix = count === 1 ? 'one' : 'other';
    const raw = read(`${key}.${suffix}`) ?? read(key);
    return raw === undefined ? `[${key}]` : interpolate(raw, { count, ...params });
  };

  return text as CopyText<keyof T & string>;
}
