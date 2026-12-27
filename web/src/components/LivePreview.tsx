import { useEffect, useState } from 'react';
import { api } from '../api.ts';

const POLL_MS = 350;
const RETRY_MS = 1500;
/** Quá thời gian này không có ảnh mới thì coi như mất hình */
const STALE_MS = 8000;

/** Hình trực tiếp từ một máy Remote. Tab bị ẩn thì ngừng lấy ảnh → máy Remote cũng ngừng gửi. */
export function LivePreview({ roomId, memberId, name }: { roomId: string; memberId: string; name: string }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    let frameId: number | null = null;
    let lastFrameAt = 0;
    const tick = async () => {
      let wait = POLL_MS;
      if (!document.hidden) {
        try {
          const d = await api.getPreview(roomId, memberId, frameId);
          if (stop) return;
          if (d.image_base64) {
            frameId = d.frame_id;
            lastFrameAt = Date.now();
            setSrc(`data:image/jpeg;base64,${d.image_base64}`);
          }
        } catch {
          wait = RETRY_MS;
        }
      }
      if (stop) return;
      if (Date.now() - lastFrameAt > STALE_MS) setSrc(null);
      timer = setTimeout(tick, wait);
    };
    tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [roomId, memberId]);

  return src ? <img className="tile-live" src={src} alt={`Hình trực tiếp từ ${name}`} /> : null;
}
