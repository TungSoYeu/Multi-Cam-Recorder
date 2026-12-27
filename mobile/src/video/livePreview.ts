import type { CameraView } from 'expo-camera';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import { api } from '../api';

/**
 * Ảnh xem trực tiếp cho Controller: chụp ảnh nhỏ liên tục và gửi lên server.
 * Chỉ hỗ trợ iPhone: trên Android, expo-camera tắt chức năng chụp ảnh khi camera ở chế độ quay video.
 */
export const previewSupported = Platform.OS === 'ios';

const CAPTURE_TIMEOUT_MS = 4000;
let capturing: Promise<unknown> | null = null;

const timeout = (ms: number) =>
  new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Preview capture timeout')), ms));

/** Chờ ảnh đang chụp dở xong, để không đụng lúc bắt đầu quay hoặc lật camera. */
export async function previewSettled(maxMs = 1000): Promise<void> {
  if (!capturing) return;
  await Promise.race([capturing.catch(() => undefined), new Promise((r) => setTimeout(r, maxMs))]);
}

/** Chụp một ảnh JPEG. Ném lỗi nếu camera không chụp được. */
export async function capturePreview(camera: CameraView): Promise<string> {
  const shot = camera.takePictureAsync({ quality: 0.1, shutterSound: false, exif: false });
  capturing = shot;
  try {
    return (await Promise.race([shot, timeout(CAPTURE_TIMEOUT_MS)])).uri;
  } finally {
    if (capturing === shot) capturing = null;
  }
}

/** Gửi ảnh vừa chụp rồi xóa file tạm. */
export async function sendPreview(deviceId: string, uri: string): Promise<void> {
  const file = new File(uri);
  try {
    await api.sendPreview(deviceId, await file.bytes());
  } finally {
    try {
      file.delete();
    } catch {
      /* file tạm trong cache, hệ điều hành sẽ tự dọn */
    }
  }
}
