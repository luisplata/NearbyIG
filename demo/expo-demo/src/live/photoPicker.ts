import * as ImagePicker from 'expo-image-picker';

/**
 * Picker de foto de perfil. Devuelve la imagen en base64 (sin prefijo `data:`)
 * y **ya reducida a 512 px en web** para no mandar megas al backend. Nativo
 * confía en el `quality` del picker y en el resize del server.
 */
export async function pickPhotoBase64(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.7,
    base64: true,
  });
  if (result.canceled || result.assets.length === 0) return null;

  const asset = result.assets[0];
  let dataUrl: string;
  if (asset.base64 !== undefined && asset.base64 !== null && asset.base64 !== '') {
    dataUrl = `data:${asset.mimeType ?? 'image/jpeg'};base64,${asset.base64}`;
  } else if (asset.uri.startsWith('data:')) {
    dataUrl = asset.uri;
  } else {
    dataUrl = await uriToDataUrl(asset.uri, asset.mimeType ?? 'image/jpeg');
  }

  return downscaleToJpeg(dataUrl);
}

async function uriToDataUrl(uri: string, mimeType: string): Promise<string> {
  const response = await fetch(uri);
  const blob = await response.blob();
  const base64 = await blobToBase64(blob);
  return `data:${mimeType};base64,${base64}`;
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

/**
 * Web: dibuja la imagen en un canvas de 512 y la re-exporta como JPEG. Nativo
 * no tiene `document`, así que devuelve el base64 tal cual (el server resizea).
 */
function downscaleToJpeg(dataUrl: string): Promise<string> {
  const canUseCanvas =
    typeof document !== 'undefined' &&
    typeof Image !== 'undefined' &&
    typeof document.createElement === 'function';
  if (!canUseCanvas) {
    return Promise.resolve(dataUrl.slice(dataUrl.indexOf(',') + 1));
  }

  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      try {
        const max = 512;
        const scale = Math.min(1, max / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext('2d');
        if (context === null) {
          resolve(dataUrl.slice(dataUrl.indexOf(',') + 1));
          return;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const jpeg = canvas.toDataURL('image/jpeg', 0.82);
        resolve(jpeg.slice(jpeg.indexOf(',') + 1));
      } catch {
        resolve(dataUrl.slice(dataUrl.indexOf(',') + 1));
      }
    };
    image.onerror = () => reject(new Error('no se pudo leer la imagen'));
    image.src = dataUrl;
  });
}
