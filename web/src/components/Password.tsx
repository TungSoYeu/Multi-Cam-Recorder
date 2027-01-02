import { useState, type InputHTMLAttributes } from 'react';
import { passwordStrength } from '@multicam/shared';
import { CheckCircleIcon, EyeIcon, EyeOffIcon } from './Icons.tsx';

/** Ô mật khẩu có nút con mắt. */
export function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw">
      <input {...props} type={show ? 'text' : 'password'} />
      <button
        type="button"
        className="ghost"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
      >
        {show ? <EyeIcon size={20} /> : <EyeOffIcon size={20} />}
      </button>
    </div>
  );
}

export function StrengthBar({ password }: { password: string }) {
  const n = password ? passwordStrength(password).filter((r) => r.ok).length : 0;
  return (
    <div className={`strength s${n}`} role="img" aria-label={`Độ mạnh mật khẩu ${n} trên 3`}>
      <span />
      <span />
      <span />
    </div>
  );
}

export function PasswordRules({ password }: { password: string }) {
  return (
    <ul className="pw-rules">
      {passwordStrength(password).map((r) => (
        <li key={r.text} className={r.ok ? 'on' : ''}>
          <CheckCircleIcon size={18} on={r.ok} /> {r.text}
        </li>
      ))}
    </ul>
  );
}
