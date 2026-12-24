import type { PickedFile } from '../types';

export const MAX_ATTACHMENTS = 5;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];

export interface MediaPicker {
  pickImages(limit: number): Promise<PickedFile[]>;
  pickPdf(): Promise<PickedFile | null>;
}

const EXTENSION_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  pdf: 'application/pdf',
};

export function inferType(name: string | null | undefined, type: string | null | undefined): string {
  const declared = (type ?? '').toLowerCase();
  if (declared === 'image/jpg') return 'image/jpeg';
  if (declared) return declared;
  const ext = (name ?? '').split('.').pop()?.toLowerCase() ?? '';
  return EXTENSION_TYPES[ext] ?? 'application/octet-stream';
}

export function isAcceptedFile(file: PickedFile): boolean {
  return ACCEPTED_TYPES.includes(file.type) && (file.size === undefined || file.size <= MAX_ATTACHMENT_BYTES);
}

export function isAcceptedImage(file: PickedFile): boolean {
  return file.type.startsWith('image/') && isAcceptedFile(file);
}

function fileNameOf(uri: string, fallback: string): string {
  const last = uri.split(/[\\/]/).pop();
  return last && last.includes('.') ? decodeURIComponent(last) : fallback;
}

const PHOTO_EXTENSIONS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

function toPhoto(asset: { uri: string; name?: string | null; type?: string | null; size?: number | null }, index: number): PickedFile {
  const picked = toPicked(asset, 'image.jpg');
  const ext = PHOTO_EXTENSIONS[picked.type];
  return ext ? { ...picked, name: `photo-${index + 1}.${ext}` } : picked;
}

function toPicked(asset: { uri: string; name?: string | null; type?: string | null; size?: number | null }, fallbackName: string): PickedFile {
  const name = asset.name || fileNameOf(asset.uri, fallbackName);
  return {
    uri: asset.uri,
    name,
    type: inferType(name, asset.type),
    ...(typeof asset.size === 'number' ? { size: asset.size } : {}),
  };
}

const IMAGE_QUALITY = 0.85;

export interface ExpoImagePickerLike {
  launchImageLibraryAsync(options: Record<string, unknown>): Promise<{
    canceled: boolean;
    assets: Array<{ uri: string; fileName?: string | null; mimeType?: string | null; fileSize?: number | null }> | null;
  }>;
}

export interface ExpoDocumentPickerLike {
  getDocumentAsync(options: Record<string, unknown>): Promise<{
    canceled: boolean;
    assets: Array<{ uri: string; name?: string | null; mimeType?: string | null; size?: number | null }> | null;
  }>;
}

export function expoMediaPicker(imagePicker: ExpoImagePickerLike, documentPicker: ExpoDocumentPickerLike): MediaPicker {
  return {
    async pickImages(limit) {
      if (limit < 1) return [];
      const result = await imagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: limit > 1,
        selectionLimit: limit,
        quality: IMAGE_QUALITY,
        exif: false,
        preferredAssetRepresentationMode: 'compatible',
      });
      if (result.canceled || !result.assets) return [];
      return result.assets
        .slice(0, limit)
        .map((a, i) => toPhoto({ uri: a.uri, name: a.fileName, type: a.mimeType, size: a.fileSize }, i));
    },
    async pickPdf() {
      const result = await documentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true, multiple: false });
      const asset = result.canceled ? undefined : result.assets?.[0];
      return asset ? toPicked({ uri: asset.uri, name: asset.name, type: asset.mimeType, size: asset.size }, 'document.pdf') : null;
    },
  };
}

export interface RNImagePickerLike {
  launchImageLibrary(options: Record<string, unknown>): Promise<{
    didCancel?: boolean;
    errorCode?: string;
    errorMessage?: string;
    assets?: Array<{ uri?: string; fileName?: string; type?: string; fileSize?: number }>;
  }>;
}

export interface RNDocumentPickerLike {
  pick(options: Record<string, unknown>): Promise<Array<{ uri: string; name?: string | null; type?: string | null; size?: number | null }>>;
  types: { pdf: string };
}

function isCancel(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === 'OPERATION_CANCELED' || code === 'DOCUMENT_PICKER_CANCELED';
}

export function reactNativeMediaPicker(imagePicker: RNImagePickerLike, documentPicker: RNDocumentPickerLike): MediaPicker {
  return {
    async pickImages(limit) {
      if (limit < 1) return [];
      const result = await imagePicker.launchImageLibrary({
        mediaType: 'photo',
        selectionLimit: limit,
        quality: IMAGE_QUALITY,
        includeExtra: false,
        assetRepresentationMode: 'compatible',
      });
      if (result.didCancel) return [];
      if (result.errorCode) throw new Error(result.errorMessage ?? result.errorCode);
      return (result.assets ?? [])
        .filter((a): a is typeof a & { uri: string } => Boolean(a.uri))
        .slice(0, limit)
        .map((a, i) => toPhoto({ uri: a.uri, name: a.fileName, type: a.type, size: a.fileSize }, i));
    },
    async pickPdf() {
      try {
        const [file] = await documentPicker.pick({ type: [documentPicker.types.pdf], allowMultiSelection: false });
        return file ? toPicked(file, 'document.pdf') : null;
      } catch (error) {
        if (isCancel(error)) return null;
        throw error;
      }
    },
  };
}
