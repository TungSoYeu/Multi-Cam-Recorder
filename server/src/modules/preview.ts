import type { FastifyInstance } from 'fastify';
import { authenticate, requireRole, type Ctx } from '../context.ts';
import { Codes, fail, ok } from '../lib/errors.ts';
import { getRoom } from './rooms.ts';

/** Controller ngừng lấy ảnh quá thời gian này → báo Remote ngừng gửi. */
const WANTED_MS = 4000;
/** Ảnh cũ hơn mức này bị bỏ, không hiện hình đã đứng. */
const FRAME_TTL_MS = 8000;

interface Frame {
  id: number;
  jpeg: Buffer;
  at: number;
}

/** Ảnh xem trực tiếp: chỉ giữ ảnh mới nhất của mỗi máy trong bộ nhớ, không ghi ra đĩa hay CSDL. */
interface PreviewStore {
  frames: Map<string, Frame>;
  wanted: Map<string, number>;
  nextId: number;
}
const stores = new WeakMap<Ctx, PreviewStore>();
function storeOf(ctx: Ctx): PreviewStore {
  let s = stores.get(ctx);
  if (!s) stores.set(ctx, (s = { frames: new Map(), wanted: new Map(), nextId: 1 }));
  return s;
}

function sweep(s: PreviewStore, now: number) {
  for (const [k, f] of s.frames) if (now - f.at > FRAME_TTL_MS) s.frames.delete(k);
  for (const [k, at] of s.wanted) if (now - at > WANTED_MS) s.wanted.delete(k);
}

/** Controller có đang mở xem máy này không (gửi cho Remote qua sync_device). */
export function previewRequested(ctx: Ctx, memberId: string): boolean {
  const at = storeOf(ctx).wanted.get(memberId);
  return at !== undefined && ctx.now() - at <= WANTED_MS;
}

export function previewRoutes(app: FastifyInstance, ctx: Ctx) {
  const store = storeOf(ctx);

  // Remote gửi một ảnh JPEG. Khóa theo member_id: rời phòng rồi vào lại không lộ ảnh cũ.
  app.put<{ Params: { device_id: string } }>('/devices/:device_id/preview', { bodyLimit: 1024 * 1024 }, async (req) => {
    const auth = authenticate(ctx, req);
    if (!auth.device || auth.device.id !== req.params.device_id)
      fail(Codes.NOT_ACCESS, 'Device does not belong to this session');
    const body = req.body;
    if (!Buffer.isBuffer(body)) return fail(Codes.PARAM_TYPE_INVALID, 'Body must be application/octet-stream');
    if (body.length < 4 || body[0] !== 0xff || body[1] !== 0xd8 || body[2] !== 0xff)
      fail(Codes.PARAM_VALUE_INVALID, 'Body must be a JPEG image');
    const m = ctx.db
      .prepare('SELECT id FROM room_members WHERE device_id = ? AND left_at IS NULL')
      .get(req.params.device_id) as { id: string } | undefined;
    if (!m) return fail(Codes.NOT_ACCESS, 'Device is not in a room');
    const now = ctx.now();
    sweep(store, now);
    const requested = previewRequested(ctx, m.id);
    if (requested) store.frames.set(m.id, { id: store.nextId++, jpeg: body, at: now });
    return ok({ preview_requested: requested });
  });

  // Controller lấy ảnh mới nhất. `after` = frame_id đã có → không gửi lại ảnh cũ.
  app.get<{ Params: { room_id: string; member_id: string }; Querystring: { after?: string } }>(
    '/rooms/:room_id/members/:member_id/preview',
    async (req) => {
      const auth = authenticate(ctx, req);
      requireRole(auth, 'controller');
      const room = getRoom(ctx, req.params.room_id);
      if (room.owner_id !== auth.user.id) fail(Codes.NOT_ROOM_OWNER);
      if (room.status === 'closed') fail(Codes.ROOM_CLOSED);
      const { member_id } = req.params;
      const member = ctx.db
        .prepare('SELECT 1 FROM room_members WHERE id = ? AND room_id = ? AND left_at IS NULL')
        .get(member_id, room.id);
      if (!member) fail(Codes.PARAM_VALUE_INVALID, 'Member not found', { field: 'member_id' });
      const now = ctx.now();
      sweep(store, now);
      store.wanted.set(member_id, now);
      const f = store.frames.get(member_id);
      return ok({
        frame_id: f?.id ?? null,
        image_base64: f && String(f.id) !== req.query.after ? f.jpeg.toString('base64') : null,
      });
    },
  );
}
