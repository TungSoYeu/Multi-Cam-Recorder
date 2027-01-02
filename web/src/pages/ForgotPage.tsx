import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, newPasswordProblem, parseIdentifier, type Identifier } from '@multicam/shared';
import { api } from '../api.ts';
import { BackIcon } from '../components/Icons.tsx';
import { PasswordInput, PasswordRules, StrengthBar } from '../components/Password.tsx';

const toIdent = (s: string): Identifier => parseIdentifier(s);
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

/**
 * Quên mật khẩu Controller. Mã KHÔNG hiện trên web: gửi qua email (nếu server có SMTP) và hiện trên
 * màn hình terminal của server — máy Controller chính là server.
 */
export function ForgotPage({ onDone, onBack }: { onDone: (notice: string) => void; onBack: () => void }) {
  const [id, setId] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  /** Đã nhập mã, sang bước tạo mật khẩu (mã được server kiểm tra cùng lúc với mật khẩu mới) */
  const [codeDone, setCodeDone] = useState(false);
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    if (!id.trim()) return setError('Nhập số điện thoại hoặc email');
    setBusy(true);
    setError(null);
    try {
      const d = await api.getVerifyCode({ ...toIdent(id), purpose: 'forgot_password' } as Parameters<
        typeof api.getVerifyCode
      >[0]);
      setSentTo(d.masked_target);
      setWait(d.resend_after);
    } catch (err) {
      if (err instanceof ApiError && err.code === '1012') {
        setSentTo((s) => s ?? id);
        setWait((err.data as { retry_after?: number } | null)?.retry_after ?? 120);
      } else setError(err instanceof ApiError ? err.uiMessage : 'Không thể kết nối Internet');
    } finally {
      setBusy(false);
    }
  }

  function confirmCode(e: FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) return setError('Nhập đủ 6 số');
    setError(null);
    setCodeDone(true);
  }

  async function reset(e: FormEvent) {
    e.preventDefault();
    const ident = toIdent(id);
    const problem = newPasswordProblem(pw, ident.phone);
    if (problem) return setError(problem);
    if (pw !== pw2) return setError('Mật khẩu nhập lại không khớp');
    setBusy(true);
    setError(null);
    try {
      await api.forgotPassword({ ...ident, code_verify: code, new_password: pw } as Parameters<
        typeof api.forgotPassword
      >[0]);
      onDone('Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.');
    } catch (err) {
      if (err instanceof ApiError && err.code === '9993') {
        setCode('');
        setCodeDone(false);
      }
      setError(err instanceof ApiError ? err.uiMessage : 'Không thể kết nối Internet');
    } finally {
      setBusy(false);
    }
  }

  const step = !sentTo ? 1 : !codeDone ? 2 : 3;
  function back() {
    setError(null);
    if (step === 3) setCodeDone(false);
    else if (step === 2) setSentTo(null);
    else onBack();
  }

  return (
    <main className="auth">
      <form className="auth-card recover" onSubmit={step === 1 ? send : step === 2 ? confirmCode : reset} noValidate>
        <button type="button" className="ghost back-btn" onClick={back} aria-label="Quay lại">
          <BackIcon size={22} />
        </button>
        <div className="steps" role="img" aria-label={`Bước ${step} trên 3`}>
          {[1, 2, 3].map((n) => (
            <span key={n} className={n <= step ? 'on' : ''} />
          ))}
        </div>
        {step === 1 ? (
          <>
            <h1>Khôi phục mật khẩu</h1>
            <p className="lead">Nhập số điện thoại hoặc email đã đăng ký, chúng tôi sẽ gửi mã xác minh.</p>
            <input
              autoFocus
              placeholder="Số điện thoại hoặc email"
              aria-label="Số điện thoại hoặc email"
              value={id}
              onChange={(e) => setId(e.target.value)}
              autoComplete="username"
            />
          </>
        ) : step === 2 ? (
          <>
            <h1>Nhập mã xác minh</h1>
            <p className="lead">
              Mã gồm 6 chữ số đã gửi tới <strong>{sentTo}</strong>
            </p>
            <label className="code-boxes">
              <input
                autoFocus
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                autoComplete="one-time-code"
                aria-label="Mã xác minh 6 chữ số"
              />
              {Array.from({ length: 6 }, (_, i) => (
                <span key={i} className={`mono ${i === Math.min(code.length, 5) ? 'active' : ''}`} aria-hidden>
                  {code[i] ?? ''}
                </span>
              ))}
            </label>
            <div className="resend">
              {wait > 0 ? (
                <span className="muted">
                  Gửi lại mã sau <span className="mono">{mmss(wait)}</span>
                </span>
              ) : null}
              <button type="button" className="text-link accent" disabled={wait > 0 || busy} onClick={() => send()}>
                Gửi lại mã
              </button>
            </div>
            <p className="hint">Nếu server chưa cấu hình email, xem mã ở cửa sổ terminal đang chạy server.</p>
          </>
        ) : (
          <>
            <h1>Tạo mật khẩu mới</h1>
            <label className="field">
              <span>Mật khẩu mới</span>
              <PasswordInput
                autoFocus
                maxLength={20}
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                autoComplete="new-password"
              />
            </label>
            <StrengthBar password={pw} />
            <label className="field">
              <span>Xác nhận mật khẩu mới</span>
              <PasswordInput
                maxLength={20}
                value={pw2}
                onChange={(e) => setPw2(e.target.value)}
                autoComplete="new-password"
              />
            </label>
            <PasswordRules password={pw} />
          </>
        )}
        {error && <p className="error">{error}</p>}
        <button className="primary" disabled={busy || (step === 2 && code.length !== 6)}>
          {step === 1 ? 'Gửi mã xác minh' : step === 2 ? 'Xác nhận' : 'Lưu mật khẩu'}
        </button>
      </form>
    </main>
  );
}
