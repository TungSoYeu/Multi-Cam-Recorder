// Tên đăng nhập, ngày sinh, email không bắt buộc, sửa hồ sơ (theo hình mẫu của đề)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ensureController } from '../src/modules/auth.ts';
import { CONTROLLER, setup } from './helpers.ts';

const form = { first_name: 'A', last_name: 'Nguyễn Văn', phone: '0912345678', password: 'abc123' };
const device = { device_id: 'd1', device_type: 2, device_name: 'iPhone 13' };

test('đăng ký bằng tên đăng nhập, không có email; đăng nhập bằng tên đăng nhập hoặc số điện thoại', async () => {
  const { call } = await setup();
  const su = await call('POST', '/auth/signup', { ...form, username: 'NguyenVanA', birth_date: '2004-02-29' });
  assert.equal(su.code, '1000');
  assert.equal(su.data.email, null);
  const vc = await call('POST', '/auth/verify-code', { phone: form.phone, purpose: 'signup' });
  assert.equal(vc.data.masked_target, '091****678');
  await call('POST', '/auth/verify-code/check', { phone: form.phone, code_verify: vc.data.code_verify });
  const r = await call('POST', '/auth/login', { username: 'nguyenvana', password: 'abc123', ...device });
  assert.equal(r.code, '1000');
  assert.equal(r.data.user.username, 'nguyenvana');
  assert.equal(r.data.user.birth_date, '2004-02-29');
  assert.equal((await call('POST', '/auth/login', { phone: form.phone, password: 'abc123', ...device })).code, '1000');

  const dup = await call('POST', '/auth/signup', { ...form, phone: '0912345679', username: 'nguyenvana' });
  assert.deepEqual([dup.code, dup.data.field], ['9996', 'username']);
});

test('tên đăng nhập, ngày sinh sai → 1004; không chiếm được tên của Controller', async () => {
  const { call } = await setup();
  const signup = (b: object) => call('POST', '/auth/signup', { ...form, ...b });
  for (const username of ['abc', '0912345678', 'a b c d', 'x'.repeat(21)])
    assert.deepEqual([(await signup({ username })).code, username], ['1004', username]);
  for (const birth_date of ['2023-02-29', '29/02/2004', '2999-01-01'])
    assert.equal((await signup({ username: 'nguyenvana', birth_date })).data.field, 'birth_date');
  assert.equal((await signup({ username: 'controller' })).code, '9996');
});

test('Controller đăng nhập được bằng tên đăng nhập; CSDL cũ chưa có thì được thêm', async () => {
  const { call, ctx } = await setup();
  ctx.db.prepare(`UPDATE users SET username = NULL WHERE role = 'controller'`).run();
  await ensureController(ctx);
  const r = await call('POST', '/auth/login', { username: 'controller', password: CONTROLLER.password, ...device });
  assert.equal(r.data.account_role, 'controller');
});

test('sửa hồ sơ: đổi tên tự do; đổi email / số điện thoại phải đúng mật khẩu và không trùng', async () => {
  const { call, remote } = await setup();
  const a = await remote();
  const b = await remote();
  const put = (body: object) => call('PUT', '/users/me', body, a.token);
  assert.equal((await put({ first_name: 'Bình' })).data.user.first_name, 'Bình');
  assert.equal((await put({ phone: '0987654321' })).code, '1002');
  assert.equal((await put({ phone: '0987654321', password: 'sai123' })).data.field, 'password');
  assert.deepEqual((await put({ phone: b.phone, password: 'abc123' })).data, { field: 'phone' });
  assert.equal((await put({ phone: '0987654321', password: 'abc123' })).data.user.phone, '0987654321');
  const me = (await call('GET', '/users/me', undefined, a.token)).data.user;
  assert.deepEqual([me.first_name, me.phone, me.email], ['Bình', '0987654321', a.email]);
});

test('sync_device: đổi tên thiết bị thấy ngay trong phòng; có độ trễ mạng', async () => {
  const { call, controller, remote } = await setup();
  const c = await controller();
  const r = await remote();
  const room = (await call('POST', '/rooms', {}, c)).data;
  const id = r.device.device_id;
  const join = { invite_code: room.invite_code, device_id: id, camera_name: 'Cam 01', grant_control: true };
  await call('POST', '/rooms/join', join, r.token);
  await call('POST', `/devices/${id}/sync`, { camera_name: 'Cam Trái', latency_ms: 24 }, r.token);
  const m = (await call('GET', `/rooms/${room.room_id}/sync`, undefined, c)).data.members[0];
  assert.deepEqual([m.camera_name, m.state.latency_ms], ['Cam Trái', 24]);
});
