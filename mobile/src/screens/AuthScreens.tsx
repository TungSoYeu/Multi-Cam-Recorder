import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  ApiError,
  EMAIL_RE,
  isBirthDate,
  newPasswordProblem,
  PHONE_RE,
  splitFullName,
  USERNAME_RE,
  type Identifier,
  type VerifyPurpose,
} from '@multicam/shared';
import appConfig from '../../app.json';
import { api, deviceInfo, getServerUrl, onServerChange } from '../api';
import { Icon } from '../components/Icon';
import {
  Banner,
  Button,
  CodeInput,
  Field,
  Header,
  Link,
  PasswordRules,
  Screen,
  Steps,
  StrengthBar,
  Title,
} from '../components/ui';
import { errField, errText, identText, toIdent, useNav } from '../nav';
import { colors, mono } from '../theme';

/** Gửi mã xác thực; nếu đang trong 120 giây chờ thì vẫn chuyển sang màn nhập mã. */
async function requestCode(ident: Identifier, purpose: VerifyPurpose) {
  try {
    const d = await api.getVerifyCode({ ...ident, purpose } as Parameters<typeof api.getVerifyCode>[0]);
    return { masked: d.masked_target, devCode: d.code_verify, retryAfter: d.resend_after };
  } catch (e) {
    if (e instanceof ApiError && e.code === '1012')
      return {
        masked: undefined,
        devCode: undefined,
        retryAfter: (e.data as { retry_after?: number })?.retry_after ?? 120,
      };
    throw e;
  }
}

// ======================= Đăng nhập =======================
export function LoginScreen({ notice, identifier: initial }: { notice?: string; identifier?: string }) {
  const nav = useNav();
  const [identifier, setIdentifier] = useState(initial ?? '');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ id?: string; pw?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const [server, setServer] = useState('');

  useEffect(() => {
    getServerUrl().then(setServer);
    return onServerChange(() => getServerUrl().then(setServer));
  }, []);

  async function submit() {
    const id = identifier.trim();
    const next: typeof errors = {};
    if (!id) next.id = 'Nhập tên đăng nhập';
    if (!password) next.pw = 'Nhập mật khẩu';
    setErrors(next);
    if (next.id || next.pw) return;
    setBusy(true);
    const ident = toIdent(id);
    try {
      await api.login({ ...ident, password, ...(await deviceInfo()) } as Parameters<typeof api.login>[0]);
      await nav.reloadSession();
      nav.reset({ name: 'home' });
    } catch (e) {
      if (e instanceof ApiError && e.code === '9995') {
        const d = e.data as { verify_required?: string; reason?: string } | null;
        if (d?.verify_required === '1') {
          // Đã đăng ký nhưng chưa xác thực → gửi mã và chuyển sang màn nhập mã
          try {
            const r = await requestCode(ident, 'signup');
            nav.push({ name: 'verify', ident, purpose: 'signup', ...r });
          } catch (err) {
            setErrors({ form: errText(err) });
          }
        } else setErrors({ id: d?.reason === 'locked' ? 'Tài khoản đã bị khóa' : 'Tài khoản không tồn tại' });
      } else if (errField(e) === 'password') setErrors({ pw: 'Sai mật khẩu' });
      else setErrors({ form: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={s.logoWrap}>
        <View style={s.logo}>
          <Icon name="camera" size={36} color={colors.accent} />
        </View>
        <Text style={s.appName}>Multi-Cam Recorder</Text>
        <Text style={s.tag}>PRO MONITOR SYSTEM</Text>
      </View>
      {notice ? <Banner text={notice} tone="ok" /> : null}
      {!server ? <Banner text="Chưa cấu hình máy chủ. Bấm “Máy chủ” ở cuối màn hình." /> : null}
      <Field
        placeholder="Tên đăng nhập, email hoặc số điện thoại"
        value={identifier}
        onChangeText={setIdentifier}
        keyboardType="email-address"
        textContentType="username"
        error={errors.id}
      />
      <Field
        placeholder="Mật khẩu"
        value={password}
        onChangeText={setPassword}
        secure
        textContentType="password"
        error={errors.pw}
        onSubmitEditing={submit}
      />
      {errors.form ? <Banner text={errors.form} tone="error" /> : null}
      <Button title="Đăng nhập" onPress={submit} loading={busy} />
      <View style={s.links}>
        <Link muted title="Quên mật khẩu?" onPress={() => nav.push({ name: 'forgot' })} />
        <Link muted title="Đăng ký tài khoản" onPress={() => nav.push({ name: 'signup' })} />
      </View>
      <View style={{ flex: 1 }} />
      <Pressable onPress={() => nav.push({ name: 'server' })} style={s.server} accessibilityRole="button">
        <Text style={s.serverText} numberOfLines={1}>
          Máy chủ: {server.replace(/^https?:\/\//, '').replace(/\/api$/, '') || 'chưa đặt'} ›
        </Text>
      </Pressable>
      <Text style={s.version}>APP VERSION {appConfig.expo.version}</Text>
    </Screen>
  );
}

// ======================= Đăng ký =======================
/** Tự chèn dấu "/" khi gõ: 01022004 → 01/02/2004 */
const formatBirth = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/');
};
const birthToIso = (v: string) => v.split('/').reverse().join('-');
/** Ô số điện thoại có sẵn +84: 912345678, 0912345678 hay 84912345678 đều thành 0912345678 */
const toLocalPhone = (v: string) => '0' + v.replace(/\D/g, '').replace(/^(84(?=\d{9}$)|0)/, '');

const TAKEN: Record<string, string> = {
  username: 'Tên đăng nhập đã có người dùng',
  phone: 'Số điện thoại đã được đăng ký',
  email: 'Email đã được đăng ký',
};

export function SignupScreen() {
  const nav = useNav();
  const [f, setF] = useState({ name: '', username: '', phone: '', email: '', birth: '', password: '', confirm: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));

  async function submit() {
    const e: Record<string, string> = {};
    const name = splitFullName(f.name);
    const username = f.username.trim().toLowerCase();
    const email = f.email.trim().toLowerCase();
    const phone = toLocalPhone(f.phone);
    const birth_date = birthToIso(f.birth);
    if (!name) e.name = 'Nhập đủ họ và tên';
    if (!USERNAME_RE.test(username)) e.username = '4–20 ký tự không dấu, bắt đầu bằng chữ';
    if (!PHONE_RE.test(phone)) e.phone = 'Số điện thoại không hợp lệ';
    if (email && !EMAIL_RE.test(email)) e.email = 'Email không hợp lệ';
    if (!isBirthDate(birth_date)) e.birth_date = 'Ngày sinh không hợp lệ';
    const pw = newPasswordProblem(f.password, phone);
    if (pw) e.password = pw;
    if (f.confirm !== f.password) e.confirm = 'Mật khẩu nhập lại không khớp';
    setErrors(e);
    if (!name || Object.keys(e).length) return;
    setBusy(true);
    try {
      await api.signup({ ...name, username, phone, birth_date, password: f.password, ...(email ? { email } : {}) });
      const ident: Identifier = email ? { email } : { phone };
      const r = await requestCode(ident, 'signup').catch(() => ({
        masked: undefined,
        devCode: undefined,
        retryAfter: 0,
      }));
      nav.push({ name: 'verify', ident, purpose: 'signup', ...r });
    } catch (err) {
      const field = errField(err);
      if (err instanceof ApiError && err.code === '9996')
        setErrors(field && TAKEN[field] ? { [field]: TAKEN[field] } : { form: errText(err) });
      else if (field === 'first_name' || field === 'last_name') setErrors({ name: errText(err) });
      else if (field) setErrors({ [field]: errText(err) });
      else setErrors({ form: errText(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Header title="Tạo tài khoản" align="left" onBack={nav.pop} />
      <Text style={s.note}>Tài khoản đăng ký sẽ hoạt động ở vai trò Remote Camera.</Text>
      <Field
        label="HỌ VÀ TÊN"
        placeholder="Nguyễn Văn A"
        value={f.name}
        onChangeText={set('name')}
        autoCapitalize="words"
        textContentType="name"
        maxLength={80}
        error={errors.name}
      />
      <Field
        label="TÊN ĐĂNG NHẬP"
        placeholder="nguyenvana"
        value={f.username}
        onChangeText={set('username')}
        textContentType="username"
        maxLength={20}
        hint="Dùng để đăng nhập, không đổi được sau này"
        error={errors.username}
      />
      <Field
        label="SỐ ĐIỆN THOẠI"
        placeholder="912 345 678"
        prefix={
          <View style={s.phonePrefix}>
            <Text style={{ fontSize: 16 }}>🇻🇳</Text>
            <Text style={{ color: colors.text, fontSize: 16 }}>+84</Text>
            <View style={s.phoneLine} />
          </View>
        }
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        value={f.phone}
        onChangeText={set('phone')}
        maxLength={15}
        error={errors.phone}
      />
      <Field
        label="EMAIL"
        labelRight="(không bắt buộc)"
        placeholder="email@example.com"
        keyboardType="email-address"
        value={f.email}
        onChangeText={set('email')}
        error={errors.email}
      />
      <Field
        label="NGÀY SINH"
        placeholder="DD / MM / YYYY"
        keyboardType="number-pad"
        icon="calendar"
        value={f.birth}
        onChangeText={(v) => set('birth')(formatBirth(v))}
        maxLength={10}
        error={errors.birth_date}
      />
      <Field
        label="MẬT KHẨU"
        placeholder="••••••••"
        secure
        value={f.password}
        onChangeText={set('password')}
        textContentType="newPassword"
        maxLength={20}
        hint="8–20 chữ và số, có ít nhất 1 chữ số và 1 chữ hoa"
        error={errors.password}
      />
      <Field
        label="XÁC NHẬN MẬT KHẨU"
        placeholder="••••••••"
        secure
        value={f.confirm}
        onChangeText={set('confirm')}
        maxLength={20}
        error={errors.confirm}
      />
      {errors.form ? <Banner text={errors.form} tone="error" /> : null}
      <Button title="Tạo tài khoản" onPress={submit} loading={busy} style={{ marginTop: 8 }} />
      <View style={[s.links, { justifyContent: 'center' }]}>
        <Text style={{ color: colors.muted }}>Đã có tài khoản? </Text>
        <Link title="Đăng nhập" onPress={nav.pop} />
      </View>
    </Screen>
  );
}

// ======================= Nhập mã xác thực =======================
export function VerifyScreen(p: {
  ident: Identifier;
  purpose: VerifyPurpose;
  masked?: string;
  devCode?: string;
  retryAfter?: number;
}) {
  const nav = useNav();
  const [code, setCode] = useState('');
  const [masked, setMasked] = useState(p.masked ?? identText(p.ident));
  const [devCode, setDevCode] = useState(p.devCode);
  const [wait, setWait] = useState(p.retryAfter ?? 120);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function resend() {
    setError(null);
    try {
      const r = await requestCode(p.ident, p.purpose);
      if (r.masked) setMasked(r.masked);
      setDevCode(r.devCode);
      setWait(r.retryAfter);
      setCode('');
    } catch (e) {
      setError(errText(e));
    }
  }

  async function submit(value = code) {
    if (value.length !== 6) return setError('Nhập đủ 6 số');
    setError(null);
    if (p.purpose === 'forgot_password') {
      nav.push({ name: 'newPassword', ident: p.ident, code: value });
      return;
    }
    setBusy(true);
    try {
      await api.checkVerifyCode({ ...p.ident, code_verify: value, ...(await deviceInfo()) } as Parameters<
        typeof api.checkVerifyCode
      >[0]);
      await nav.reloadSession();
      nav.reset({ name: 'home' });
    } catch (e) {
      setError(errText(e));
      setCode('');
    } finally {
      setBusy(false);
    }
  }

  const mm = `${String(Math.floor(wait / 60)).padStart(2, '0')}:${String(wait % 60).padStart(2, '0')}`;
  return (
    <Screen>
      <Header onBack={nav.pop} />
      {p.purpose === 'forgot_password' ? <Steps step={2} /> : null}
      <Title
        sub={
          <>
            Mã gồm 6 chữ số đã gửi tới <Text style={{ color: colors.text, fontWeight: '700' }}>{masked}</Text>
          </>
        }
      >
        Nhập mã xác minh
      </Title>
      <CodeInput
        value={code}
        numeric
        autoFocus
        onChange={(v) => {
          setCode(v);
          if (v.length === 6 && p.purpose === 'signup') submit(v);
        }}
      />
      {devCode ? (
        <Pressable onPress={() => setCode(devCode)} style={s.devCode}>
          <Text style={{ color: colors.muted, fontSize: 13 }}>
            Mã server trả về (thử nghiệm): <Text style={{ color: colors.accent, fontWeight: '700' }}>{devCode}</Text> —
            chạm để điền
          </Text>
        </Pressable>
      ) : null}
      {error ? <Text style={[s.center, { color: colors.danger, marginTop: 8 }]}>{error}</Text> : null}
      <View style={{ alignItems: 'center', marginVertical: 16 }}>
        {wait > 0 ? (
          <Text style={{ color: colors.muted, marginBottom: 10 }}>
            Gửi lại mã sau <Text style={{ fontFamily: mono }}>{mm}</Text>
          </Text>
        ) : null}
        <Link title="Gửi lại mã" onPress={resend} disabled={wait > 0} />
      </View>
      <View style={{ flex: 1 }} />
      <Button title="Xác nhận" onPress={() => submit()} loading={busy} disabled={code.length !== 6} />
    </Screen>
  );
}

// ======================= Quên mật khẩu =======================
export function ForgotScreen() {
  const nav = useNav();
  const [identifier, setIdentifier] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    const id = identifier.trim();
    if (!id) return setError('Nhập số điện thoại hoặc email');
    const ident = toIdent(id);
    setBusy(true);
    setError(null);
    try {
      const r = await requestCode(ident, 'forgot_password');
      nav.push({ name: 'verify', ident, purpose: 'forgot_password', ...r });
    } catch (e) {
      setError(e instanceof ApiError && e.code === '9995' ? 'Tài khoản không tồn tại hoặc chưa kích hoạt' : errText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Header onBack={nav.pop} />
      <Steps step={1} />
      <Title sub="Nhập số điện thoại hoặc email đã đăng ký, chúng tôi sẽ gửi mã xác minh.">Khôi phục mật khẩu</Title>
      <Field
        placeholder="Số điện thoại hoặc email"
        value={identifier}
        onChangeText={setIdentifier}
        keyboardType="email-address"
        error={error}
        onSubmitEditing={submit}
      />
      <View style={{ flex: 1 }} />
      <Button title="Gửi mã xác minh" onPress={submit} loading={busy} />
    </Screen>
  );
}

// ======================= Tạo mật khẩu mới =======================
export function NewPasswordScreen({ ident, code }: { ident: Identifier; code: string }) {
  const nav = useNav();
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ pw?: string; confirm?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  async function submit() {
    const p = newPasswordProblem(pw, ident.phone);
    const e = { pw: p ?? undefined, confirm: confirm !== pw ? 'Mật khẩu nhập lại không khớp' : undefined };
    setErrors(e);
    if (e.pw || e.confirm) return;
    setBusy(true);
    try {
      await api.forgotPassword({ ...ident, code_verify: code, new_password: pw } as Parameters<
        typeof api.forgotPassword
      >[0]);
      nav.reset({
        name: 'login',
        notice: 'Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.',
        identifier: identText(ident),
      });
    } catch (err) {
      if (err instanceof ApiError && err.code === '9993') {
        Alert.alert('Mã xác thực không đúng', 'Mã sai hoặc đã hết hạn, vui lòng nhập lại.', [
          { text: 'OK', onPress: nav.pop },
        ]);
      } else setErrors({ form: errText(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Header onBack={nav.pop} />
      <Steps step={3} />
      <Title>Tạo mật khẩu mới</Title>
      <Field
        label="Mật khẩu mới"
        secure
        value={pw}
        onChangeText={setPw}
        textContentType="newPassword"
        maxLength={20}
        error={errors.pw}
      />
      <StrengthBar password={pw} />
      <Field label="Xác nhận mật khẩu mới" secure value={confirm} onChangeText={setConfirm} error={errors.confirm} />
      <PasswordRules password={pw} />
      {errors.form ? <Banner text={errors.form} tone="error" /> : null}
      <View style={{ flex: 1, minHeight: 20 }} />
      <Button title="Lưu mật khẩu" onPress={submit} loading={busy} />
    </Screen>
  );
}

const s = StyleSheet.create({
  logoWrap: { alignItems: 'center', marginTop: 84, marginBottom: 48 },
  logo: {
    width: 76,
    height: 76,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appName: { color: colors.text, fontSize: 27, fontWeight: '800', marginTop: 18 },
  tag: {
    color: colors.muted,
    backgroundColor: colors.surface2,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 5,
    overflow: 'hidden',
    marginTop: 8,
  },
  phonePrefix: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  phoneLine: { width: 1, height: 20, backgroundColor: colors.border, marginLeft: 4 },
  version: { color: '#4a4a50', fontSize: 11, textAlign: 'center', letterSpacing: 0.4 },
  links: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 },
  note: { color: colors.muted, marginBottom: 16, lineHeight: 20 },
  server: { alignItems: 'center', paddingVertical: 12 },
  serverText: { color: colors.muted, fontSize: 12 },
  center: { textAlign: 'center' },
  devCode: { alignItems: 'center', marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: colors.surface },
});
