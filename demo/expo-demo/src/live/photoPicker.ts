import * as ImagePicker from 'expo-image-picker';

/**
 * Picker de foto de perfil. Devuelve la imagen en base64 (sin el prefijo
 * `data:`), o `null` si el usuario canceló.
 *
 * Nativo devuelve `asset.base64` directo; web devuelve un `uri` (blob o data
 * URL) que se convierte a base64. Sin cámara: sólo galería.
 */
export async function pickPhotoBase64(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 1,
    base64: true,
  });
  if (result.canceled || result.assets.length === 0) return null;

  const asset = result.assets[0];
  if (asset.base64 !== undefined && asset.base64 !== null && asset.base64 !== '') {
    return asset.base64;
  }
  if (asset.uri.startsWith('data:')) {
    return asset.uri.slice(asset.uri.indexOf(',') + 1);
  }
  const response = await fetch(asset.uri);
  const blob = await response.blob();
  return blobToBase64(blob);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const text = String(reader.result ?? '');
      const comma = text.indexOf(',');
      resolve(comma >= 0 ? text.slice(comma + 1) : text);
    };
    reader.onerror = () => reject(new Error('no se pudo leer la imagen'));
    reader.readAsDataURL(blob);
  });
}
