import { useState, type FormEvent } from 'react';
import {
  ApiError,
  EMAIL_RE,
  maskPhone,
  newPasswordProblem,
  PHONE_RE,
  splitFullName,
  type StoredSession,
  type UpdateProfileRequest,
} from '@multicam/shared';
import { api, browserName } from '../api.ts';
import { ForwardIcon } from '../components/Icons.tsx';
import { PasswordInput, StrengthBar } from '../components/Password.tsx';

type Editing = 'name' | 'phone' | 'email' | 'password' | null;

const errorField = (e: unknown) => (e instanceof ApiError ? (e.data as { field?: string } | null)?.field : undefined);
const errMsg = (e: unknown) => (e instanceof ApiError ? e.uiMessage : 'Không thể kết nối Internet');

export function SettingsPage({
  session,
  onSession,
  onLoggedOut,
}: {
  session: StoredSession;
  onSession: (s: StoredSession) => void;
  onLoggedOut: () => void;
}) {
  const u = session.user;
  const [editing, setEditing] = useState<Editing>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fullName = `${u.last_name} ${u.first_name}`;

  async function save(patch: UpdateProfileRequest) {
    await api.updateProfile(patch);
    const s = await api.getSession();
    if (s) onSession(s);
    setEditing(null);
    setNotice('Đã lưu thay đổi.');
  }

  async function logout() {
    if (!confirm('Đăng xuất? Phòng đang mở sẽ bị đóng.')) return;
    await api.logout().catch(() => undefined);
    onLoggedOut();
  }

  const open = (e: Editing) => () => {
    setNotice(null);
    setEditing(e);
  };

  return (
    <>
      <header className="page-head">
        <span />
        <h2>Cài đặt</h2>
        <span />
      </header>
      <main className="settings">
        {notice && <div className="banner ok">{notice}</div>}
        <section className="profile">
          <span className="avatar big">{(u.last_name[0] + u.first_name[0]).toUpperCase()}</span>
          <div>
            <strong>{fullName}</strong>
            <span className="role">Controller</span>
          </div>
        </section>

        <h3>THIẾT BỊ</h3>
        <div className="rows">
          <Row label="Trình duyệt" value={browserName().replace(' (Controller)', '')} />
          <Row label="Máy chủ" value={location.host} />
        </div>

        <h3>TÀI KHOẢN</h3>
        <div className="rows">
          <Row label="Tên đăng nhập" value={u.username ?? 'Chưa có'} />
          <Row label="Họ và tên" value={fullName} onClick={open('name')} />
          <Row label="Số điện thoại" value={maskPhone(u.phone)} onClick={open('phone')} />
          <Row label="Email" value={u.email ?? 'Chưa có'} onClick={open('email')} />
          <Row label="Đổi mật khẩu" onClick={open('password')} />
          <Row label="Đăng xuất" danger onClick={logout} />
        </div>
      </main>

      {editing && (
        <div className="modal-backdrop sheet-backdrop" onClick={() => setEditing(null)}>
          <div
            className="modal sheet"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.key === 'Escape' && setEditing(null)}
          >
            <span className="sheet-handle" />
            {editing === 'password' ? (
              <PasswordForm
                phone={u.phone}
                onDone={() => {
                  setEditing(null);
                  setNotice('Đã đổi mật khẩu. Các phiên ở máy khác đã bị đăng xuất.');
                }}
              />
            ) : editing === 'name' ? (
              <EditForm
                title="Họ và tên"
                initial={fullName}
                check={(v) => (splitFullName(v) ? null : 'Nhập đủ họ và tên')}
                save={(v) => save(splitFullName(v)!)}
              />
            ) : editing === 'phone' ? (
              <EditForm
                title="Số điện thoại"
                initial={u.phone}
                needPassword
                check={(v) => (PHONE_RE.test(v) ? null : 'Số điện thoại gồm 10 số, bắt đầu bằng 0')}
                save={(phone, password) => save({ phone, password })}
              />
            ) : (
              <EditForm
                title="Email"
                initial={u.email ?? ''}
                needPassword
                check={(v) => (EMAIL_RE.test(v) ? null : 'Email không hợp lệ')}
                save={(email, password) => save({ email, password })}
              />
            )}
          </div>
        </div>
      )}
    </>
  );
}

function Row({
  label,
  value,
  onClick,
  danger,
}: {
  label: string;
  value?: string;
  onClick?: () => void;
  danger?: boolean;
}) {
  const body = (
    <>
      <span className={danger ? 'danger-text' : ''}>{label}</span>
      <span className="row-value">{value}</span>
      {onClick ? <ForwardIcon size={16} /> : null}
    </>
  );
  return onClick ? (
    <button className="row" onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className="row">{body}</div>
  );
}

function EditForm({
  title,
  initial,
  needPassword,
  check,
  save,
}: {
  title: string;
  initial: string;
  /** Đổi nơi nhận mã xác minh thì phải nhập mật khẩu */
  needPassword?: boolean;
  check: (v: string) => string | null;
  save: (v: string, password: string) => Promise<void>;
}) {
  const [value, setValue] = useState(initial);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const v = value.trim();
    const problem = check(v) ?? (needPassword && !password ? 'Nhập mật khẩu hiện tại' : null);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await save(v, password);
    } catch (err) {
      setError(
        errorField(err) === 'password'
          ? 'Mật khẩu không đúng'
          : err instanceof ApiError && err.code === '9996'
            ? 'Đã được dùng cho một tài khoản khác'
            : errMsg(err),
      );
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <h3>{title}</h3>
      <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} aria-label={title} maxLength={100} />
      {needPassword && (
        <label className="field">
          <span>Mật khẩu hiện tại</span>
          <PasswordInput
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>
      )}
      {error && <p className="error">{error}</p>}
      <button className="primary" disabled={busy}>
        Lưu thay đổi
      </button>
    </form>
  );
}

function PasswordForm({ phone, onDone }: { phone: string; onDone: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!current) return setError('Nhập mật khẩu hiện tại');
    const problem = newPasswordProblem(next, phone);
    if (problem) return setError(problem);
    if (next === current) return setError('Mật khẩu mới phải khác mật khẩu cũ');
    if (next !== again) return setError('Mật khẩu nhập lại không khớp');
    setBusy(true);
    setError(null);
    try {
      await api.changePassword({ password: current, new_password: next });
      onDone();
    } catch (err) {
      setError(errorField(err) === 'password' ? 'Mật khẩu hiện tại không đúng' : errMsg(err));
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <h3>Đổi mật khẩu</h3>
      <label className="field">
        <span>Mật khẩu hiện tại</span>
        <PasswordInput
          autoFocus
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          autoComplete="current-password"
        />
      </label>
      <label className="field">
        <span>Mật khẩu mới (8–20 chữ và số, có chữ số và chữ hoa)</span>
        <PasswordInput
          maxLength={20}
          value={next}
          onChange={(e) => setNext(e.target.value)}
          autoComplete="new-password"
        />
      </label>
      {next ? <StrengthBar password={next} /> : null}
      <label className="field">
        <span>Xác nhận mật khẩu mới</span>
        <PasswordInput
          maxLength={20}
          value={again}
          onChange={(e) => setAgain(e.target.value)}
          autoComplete="new-password"
        />
      </label>
      {error && <p className="error">{error}</p>}
      <button className="primary" disabled={busy}>
        Lưu thay đổi
      </button>
    </form>
  );
}
