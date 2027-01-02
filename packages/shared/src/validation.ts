/** Quy tắc nhập liệu dùng chung cho client và server. */
export const PHONE_RE = /^0\d{9}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** 6–20 ký tự, chỉ chữ và số (không ký tự đặc biệt). */
export const PASSWORD_RE = /^[A-Za-z0-9]{6,20}$/;
/** 4–20 ký tự, bắt đầu bằng chữ (nên không lẫn với số điện thoại). */
export const USERNAME_RE = /^[a-z][a-z0-9_.]{3,19}$/;
export const INVITE_CODE_RE = /^[A-Z0-9]{6}$/;
export const VERIFY_CODE_RE = /^\d{6}$/;

export function passwordProblem(password: string, phone?: string): string | null {
  if (!PASSWORD_RE.test(password)) return 'Mật khẩu 6–20 ký tự, chỉ gồm chữ và số';
  if (phone && password === phone) return 'Mật khẩu không được trùng số điện thoại';
  return null;
}

/** Ngày sinh YYYY-MM-DD có thật, không ở tương lai. */
export function isBirthDate(s: string, now = Date.now()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(s) && Number(s.slice(0, 4)) >= 1900 && t <= now;
}

/** "Nguyễn Văn A" → họ và đệm "Nguyễn Văn", tên "A". Chỉ có một từ → null. */
export function splitFullName(full: string): { first_name: string; last_name: string } | null {
  const words = full.trim().split(/\s+/);
  if (words.length < 2) return null;
  return { last_name: words.slice(0, -1).join(' '), first_name: words[words.length - 1] };
}

/** 0987654321 → 098****321 */
export const maskPhone = (p: string) => `${p.slice(0, 3)}****${p.slice(-3)}`;

/** Ô đăng nhập nhận tên đăng nhập, email hoặc số điện thoại. */
export function parseIdentifier(s: string): { email: string } | { phone: string } | { username: string } {
  const v = s.trim();
  if (isEmail(v)) return { email: v.toLowerCase() };
  return /^\d/.test(v) ? { phone: v } : { username: v.toLowerCase() };
}

/** Ba tiêu chí hiện trên màn Tạo mật khẩu mới (hình mẫu của đề). */
export const passwordStrength = (pw: string) => [
  { ok: pw.length >= 8, text: 'Tối thiểu 8 ký tự' },
  { ok: /\d/.test(pw), text: 'Có ít nhất 1 chữ số' },
  { ok: /[A-Z]/.test(pw), text: 'Có ít nhất 1 chữ hoa' },
];

/**
 * Kiểm tra mật khẩu MỚI ở client: quy tắc API của đề (6–20 chữ và số) cộng ba tiêu chí của hình mẫu.
 * Server chỉ bắt buộc quy tắc API nên mật khẩu cũ vẫn đăng nhập được.
 */
export function newPasswordProblem(pw: string, phone?: string): string | null {
  const missing = passwordStrength(pw).find((r) => !r.ok);
  return passwordProblem(pw, phone) ?? (missing ? `Mật khẩu cần: ${missing.text.toLowerCase()}` : null);
}

export const isEmail = (v: string) => v.includes('@');
