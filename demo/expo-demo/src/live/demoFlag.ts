/**
 * Modo demo en el build.
 *
 * Web y desarrollo lo tienen (`process.env.EXPO_PUBLIC_DEMO_ENABLED` sin
 * definir). El workflow `android-release` lo apaga con `'false'`: lo que se sube
 * a Play sólo abre con cuenta Google. Metro reemplaza la variable en el bundle
 * (`EXPO_PUBLIC_*`), así que el flag no depende del servidor ni de un JSON
 * remoto: o está en el binario o no está.
 */
export function demoEnabled(): boolean {
  return process.env.EXPO_PUBLIC_DEMO_ENABLED !== 'false';
}
