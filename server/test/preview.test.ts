import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.ts';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

async function roomWithRemote() {
  const t = await setup();
  const c = await t.controller();
  const room = (await t.call('POST', '/rooms', {}, c)).data;
  const r = await t.remote();
  const join = () =>
    t.call(
      'POST',
      '/rooms/join',
      { invite_code: room.invite_code, device_id: r.device.device_id, camera_name: 'Cam', grant_control: true },
      r.token,
    );
  const member = (await join()).data.member_id as string;
  const send = async (body: Buffer, token = r.token, device = r.device.device_id) => {
    const res = await t.app.inject({
      method: 'PUT',
      url: `/api/devices/${device}/preview`,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream' },
      payload: body,
    });
    return res.json() as { code: string; data: any };
  };
  const view = (id = member, token = c, after = '') =>
    t.call('GET', `/rooms/${room.room_id}/members/${id}/preview${after && `?after=${after}`}`, undefined, token);
  const sync = () => t.call('POST', `/devices/${r.device.device_id}/sync`, {}, r.token);
  return { ...t, c, r, room, member, join, send, view, sync };
}

test('xem trực tiếp: Remote chỉ được yêu cầu gửi ảnh khi Controller đang xem', async () => {
  const { sync, view, send, advance } = await roomWithRemote();
  assert.equal((await sync()).data.preview_requested, false);
  assert.equal((await send(JPEG)).data.preview_requested, false);
  assert.deepEqual((await view()).data, { frame_id: null, image_base64: null }); // ảnh gửi khi không ai xem bị bỏ
  assert.equal((await sync()).data.preview_requested, true);
  assert.equal((await send(JPEG)).data.preview_requested, true);
  advance(5);
  assert.equal((await sync()).data.preview_requested, false);
});

test('xem trực tiếp: trả ảnh mới nhất, không gửi lại ảnh đã có, bỏ ảnh đứng', async () => {
  const { view, send, member, c, advance } = await roomWithRemote();
  await view();
  await send(JPEG);
  const a = (await view()).data;
  assert.equal(a.image_base64, JPEG.toString('base64'));
  assert.deepEqual((await view(member, c, String(a.frame_id))).data, { frame_id: a.frame_id, image_base64: null });
  const next = Buffer.concat([JPEG, Buffer.from([9])]);
  await send(next);
  assert.equal((await view(member, c, String(a.frame_id))).data.image_base64, next.toString('base64'));
  advance(9);
  assert.deepEqual((await view()).data, { frame_id: null, image_base64: null });
});

test('xem trực tiếp: kiểm tra quyền và dữ liệu', async () => {
  const { view, send, remote, r, member } = await roomWithRemote();
  const other = await remote();
  assert.equal((await view(member, r.token)).code, '1009');
  assert.equal((await send(JPEG, other.token)).code, '1009'); // thiết bị của người khác
  assert.equal((await send(JPEG, other.token, other.device.device_id)).code, '1009'); // chưa vào phòng
  assert.equal((await send(Buffer.from('not a jpeg'))).code, '1004');
  assert.equal((await view('mb_khongco')).code, '1004');
});

test('xem trực tiếp: rời phòng rồi vào lại không còn ảnh cũ', async () => {
  const { view, send, call, room, r, member, join } = await roomWithRemote();
  await view();
  await send(JPEG);
  await call('POST', `/rooms/${room.room_id}/leave`, {}, r.token);
  assert.equal((await view()).code, '1004');
  assert.equal((await send(JPEG)).code, '1009');
  const again = (await join()).data.member_id as string;
  assert.notEqual(again, member);
  assert.equal((await view(again)).data.image_base64, null);
});
