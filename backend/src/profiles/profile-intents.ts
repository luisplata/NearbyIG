/**
 * Catálogo cerrado de Busco/Ofrezco. Es el mismo vocabulario de
 * `contract/schemas/common.yaml` (`Seek`/`Offer`) y del dataset; el server lo
 * repite para validar el `PATCH /me` sin importar el cliente generado.
 *
 * Si el contrato agrega un valor, este array y el de `demo/shared/fixtures.json`
 * tienen que moverse juntos; el gate de paridad del contrato es el que lo
 * detecta.
 */
export const SEEKS = [
  'app_partner',
  'chess',
  'english',
  'cowriting',
  'football',
  'running',
  'coffee',
  'music',
] as const;

export const OFFERS = [
  'design',
  'code',
  'contacts',
  'classes',
  'photo',
  'music',
  'ceramics',
  'english',
] as const;

export const GENDERS = ['female', 'male', 'nonbinary'] as const;

export function isSeek(value: string): boolean {
  return (SEEKS as readonly string[]).includes(value);
}

export function isOffer(value: string): boolean {
  return (OFFERS as readonly string[]).includes(value);
}

export function isGender(value: string): boolean {
  return (GENDERS as readonly string[]).includes(value);
}
