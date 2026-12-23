import { makeAttachmentMeta } from '../crypto/letter-crypto-v2';
import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_INPUT_BYTES,
  MAX_IMAGE_EDGE,
} from '../domain/constants';
import type { AttachmentInput } from '../domain/types';

export function fitDimensions(
  width: number,
  height: number,
  maxEdge = MAX_IMAGE_EDGE,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 1, height: 1 };
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function baseNameWithoutExtension(name: string): string {
  const withoutExtension = name.replace(/\.[^.]+$/, '').trim();
  return withoutExtension.slice(0, 60) || '사진';
}

export async function preparePhotoAttachment(file: File): Promise<AttachmentInput> {
  if (!file.type.startsWith('image/')) {
    throw new Error('사진 파일(JPEG·PNG 등)을 골라 주세요.');
  }
  if (file.size > MAX_ATTACHMENT_INPUT_BYTES) {
    throw new Error('사진 원본은 12MB 이하만 고를 수 있어요.');
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('사진을 읽지 못했어요. 다른 사진을 골라 주세요.');
  }

  try {
    const size = fitDimensions(bitmap.width, bitmap.height, MAX_IMAGE_EDGE);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('이 브라우저에서는 사진을 변환할 수 없어요.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, size.width, size.height);
    context.drawImage(bitmap, 0, 0, size.width, size.height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) =>
          result
            ? resolve(result)
            : reject(new Error('사진을 JPEG로 변환하지 못했어요.')),
        'image/jpeg',
        0.82,
      );
    });
    if (blob.size > MAX_ATTACHMENT_BYTES) {
      throw new Error('변환한 사진이 2MB를 넘어요. 더 작은 사진을 골라 주세요.');
    }

    const data = new Uint8Array(await blob.arrayBuffer());
    return makeAttachmentMeta({
      kind: 'image',
      mime: 'image/jpeg',
      name: `${baseNameWithoutExtension(file.name)}.jpg`,
      data,
    });
  } finally {
    bitmap.close();
  }
}

export interface AudioMimeChoice {
  recorderMime: string;
  storedMime: 'audio/webm' | 'audio/ogg' | 'audio/mp4';
  extension: 'webm' | 'ogg' | 'm4a';
}

export function pickAudioMime(): AudioMimeChoice | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates: Array<{
    recorderMime: string;
    storedMime: AudioMimeChoice['storedMime'];
    extension: AudioMimeChoice['extension'];
  }> = [
    { recorderMime: 'audio/webm;codecs=opus', storedMime: 'audio/webm', extension: 'webm' },
    { recorderMime: 'audio/webm', storedMime: 'audio/webm', extension: 'webm' },
    { recorderMime: 'audio/ogg;codecs=opus', storedMime: 'audio/ogg', extension: 'ogg' },
    { recorderMime: 'audio/mp4', storedMime: 'audio/mp4', extension: 'm4a' },
  ];
  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate.recorderMime)) {
      return candidate;
    }
  }
  return null;
}

export function isAudioRecordingAvailable(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    pickAudioMime() !== null
  );
}
