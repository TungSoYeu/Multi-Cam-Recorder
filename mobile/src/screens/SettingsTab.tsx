import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Paths } from 'expo-file-system';
import { ApiError, EMAIL_RE, maskPhone, newPasswordProblem, PHONE_RE, splitFullName } from '@multicam/shared';
import { api, getServerUrl, onServerChange } from '../api';
import { cameraState } from '../cameraState';
import { Icon } from '../components/Icon';
import { Banner, Button, Field, Header, Row, Sheet, StrengthBar } from '../components/ui';
import { errField, errText, useNav } from '../nav';
import { getPrefs, loadPrefs, QUALITIES, qualityLabel, setPrefs, type Prefs } from '../prefs';
import { colors } from '../theme';

const gb = (n: number) => `${Math.round(n / 1e9)} GB`;

type Editing = 'device' | 'quality' | 'name' | 'phone' | 'email' | 'password' | null;

export function SettingsTab() {
  const nav = useNav();
  const s = nav.session;
  const u = s?.user;
  const [server, setServer] = useState('');
  const [p, setP] = useState<Prefs>(getPrefs());
  const [editing, setEditing] = useState<Editing>(null);
  const close = () => setEditing(null);

  useEffect(() => {
    getServerUrl().then(setServer);
    loadPrefs().then(setP);
    return onServerChange(() => getServerUrl().then(setServer));
  }, []);

  async function change(patch: Partial<Prefs>) {
    await setPrefs(patch);
    setP(getPrefs());
  }

  async function saveProfile(patch: Parameters<typeof api.updateProfile>[0]) {
    await api.updateProfile(patch);
    await nav.reloadSession();
  }

  function pickQuality() {
    if (cameraState.isRecording) return Alert.alert('Đang quay', 'Hãy dừng quay trước khi đổi độ phân giải.');
    setEditing('quality');
  }

  function logout() {
    Alert.alert('Đăng xuất?', 'Thiết bị sẽ rời phòng hiện tại.', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Đăng xuất',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.logout();
          } catch (e) {
            // Lỗi mạng: phiên local vẫn được xóa
            if (!/Internet/.test(errText(e))) Alert.alert('Lỗi', errText(e));
          }
          await nav.reloadSession();
          nav.reset({ name: 'login' });
        },
      },
    ]);
  }

  const fullName = `${u?.last_name ?? ''} ${u?.first_name ?? ''}`.trim();
  const deviceName = p.cameraName ?? s?.device?.camera_name ?? '';

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 20 }}>
        <Header title="Cài đặt" />
      </View>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 12, gap: 24 }}>
        <View style={st.profile}>
          <View style={st.avatar}>
            <Text style={st.initials}>{((u?.last_name?.[0] ?? '') + (u?.first_name?.[0] ?? '')).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={st.name} numberOfLines={1}>
              {fullName}
            </Text>
            <Text style={st.badge}>Remote Camera</Text>
          </View>
        </View>

        <Group title="THIẾT BỊ">
          <Row
            label="Tên thiết bị"
            sub="Tên hiển thị trên máy Controller"
            value={deviceName}
            onPress={() => setEditing('device')}
          />
          <Row
            label="Độ phân giải"
            value={`${qualityLabel(p.quality)} · ${cameraState.fps}fps`}
            onPress={pickQuality}
          />
          <Row label="Dung lượng còn trống" value={`${gb(Paths.availableDiskSpace)} / ${gb(Paths.totalDiskSpace)}`} />
          <Row
            last
            label="Máy chủ"
            value={server.replace(/^https?:\/\//, '').replace(/\/api$/, '')}
            onPress={() => nav.push({ name: 'server' })}
          />
        </Group>

        <Group title="TÀI KHOẢN">
          <Row label="Tên đăng nhập" value={u?.username ?? 'Chưa có'} dim />
          <Row label="Họ và tên" value={fullName} onPress={() => setEditing('name')} />
          <Row label="Số điện thoại" value={u ? maskPhone(u.phone) : ''} onPress={() => setEditing('phone')} />
          <Row label="Email" value={u?.email ?? 'Chưa có'} onPress={() => setEditing('email')} />
          <Row label="Đổi mật khẩu" onPress={() => setEditing('password')} />
          <Row label="Đăng xuất" onPress={logout} />
          <Row last danger label="Xóa tài khoản" onPress={() => nav.push({ name: 'deleteAccount' })} />
        </Group>
      </ScrollView>

      <Sheet title="Độ phân giải" visible={editing === 'quality'} onClose={close}>
        <View style={st.group}>
          {QUALITIES.map((q, i) => (
            <Pressable
              key={q.value}
              style={[st.option, i === QUALITIES.length - 1 && { borderBottomWidth: 0 }]}
              accessibilityRole="radio"
              accessibilityState={{ checked: q.value === p.quality }}
              onPress={() => {
                void change({ quality: q.value });
                close();
              }}
            >
              <Text style={{ color: colors.text, fontSize: 16 }}>
                {q.label} · {cameraState.fps}fps
              </Text>
              {q.value === p.quality ? <Icon name="check" color={colors.accent} /> : null}
            </Pressable>
          ))}
        </View>
      </Sheet>

      <Sheet title="Tên thiết bị" visible={editing === 'device'} onClose={close}>
        <EditForm
          initial={deviceName}
          maxLength={30}
          check={(v) => (v ? null : 'Nhập tên thiết bị')}
          save={(v) => change({ cameraName: v })}
          onDone={close}
        />
      </Sheet>
      <Sheet title="Họ và tên" visible={editing === 'name'} onClose={close}>
        <EditForm
          initial={fullName}
          maxLength={80}
          check={(v) => (splitFullName(v) ? null : 'Nhập đủ họ và tên')}
          save={(v) => saveProfile(splitFullName(v)!)}
          onDone={close}
        />
      </Sheet>
      <Sheet title="Số điện thoại" visible={editing === 'phone'} onClose={close}>
        <EditForm
          initial={u?.phone ?? ''}
          maxLength={10}
          keyboardType="phone-pad"
          needPassword
          check={(v) => (PHONE_RE.test(v) ? null : 'Số điện thoại gồm 10 số, bắt đầu bằng 0')}
          save={(phone, password) => saveProfile({ phone, password })}
          onDone={close}
        />
      </Sheet>
      <Sheet title="Email" visible={editing === 'email'} onClose={close}>
        <EditForm
          initial={u?.email ?? ''}
          maxLength={100}
          keyboardType="email-address"
          needPassword
          check={(v) => (EMAIL_RE.test(v) ? null : 'Email không hợp lệ')}
          save={(email, password) => saveProfile({ email, password })}
          onDone={close}
        />
      </Sheet>
      <Sheet title="Đổi mật khẩu" visible={editing === 'password'} onClose={close}>
        <PasswordForm onDone={close} />
      </Sheet>
    </View>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View>
      <Text style={st.section}>{title}</Text>
      <View style={st.group}>{children}</View>
    </View>
  );
}

function EditForm({
  initial,
  maxLength,
  keyboardType,
  needPassword,
  check,
  save,
  onDone,
}: {
  initial: string;
  maxLength: number;
  keyboardType?: 'phone-pad' | 'email-address';
  /** Đổi nơi nhận mã xác minh thì phải nhập mật khẩu */
  needPassword?: boolean;
  check: (v: string) => string | null;
  save: (v: string, password: string) => Promise<void>;
  onDone: () => void;
}) {
  const [value, setValue] = useState(initial);
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ value?: string; password?: string }>({});
  const [busy, setBusy] = useState(false);

  async function submit() {
    const v = value.trim();
    if (v === initial) return onDone();
    const problem = check(v);
    if (problem) return setErrors({ value: problem });
    if (needPassword && !password) return setErrors({ password: 'Nhập mật khẩu hiện tại' });
    setErrors({});
    setBusy(true);
    try {
      await save(v, password);
      onDone();
    } catch (e) {
      if (errField(e) === 'password') setErrors({ password: 'Mật khẩu không đúng' });
      else if (e instanceof ApiError && e.code === '9996') setErrors({ value: 'Đã được dùng cho một tài khoản khác' });
      else setErrors({ value: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Field
        value={value}
        onChangeText={setValue}
        maxLength={maxLength}
        keyboardType={keyboardType}
        autoCapitalize={keyboardType ? 'none' : 'words'}
        autoFocus
        error={errors.value}
      />
      {needPassword ? (
        <Field label="Mật khẩu hiện tại" secure value={password} onChangeText={setPassword} error={errors.password} />
      ) : null}
      <Button title="Lưu thay đổi" onPress={submit} loading={busy} />
    </>
  );
}

function PasswordForm({ onDone }: { onDone: () => void }) {
  const nav = useNav();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);

  async function submit() {
    const e = {
      current: current ? undefined : 'Nhập mật khẩu hiện tại',
      next:
        newPasswordProblem(next, nav.session?.user.phone) ??
        (next === current ? 'Mật khẩu mới phải khác mật khẩu cũ' : undefined),
      confirm: confirm === next ? undefined : 'Mật khẩu nhập lại không khớp',
    };
    setErrors(e);
    if (e.current || e.next || e.confirm) return;
    setBusy(true);
    try {
      await api.changePassword({ password: current, new_password: next });
      await nav.reloadSession();
      Alert.alert('Đã đổi mật khẩu', 'Các thiết bị khác đăng nhập tài khoản này đã bị đăng xuất.', [
        { text: 'OK', onPress: onDone },
      ]);
    } catch (err) {
      setErrors(errField(err) === 'password' ? { current: 'Mật khẩu hiện tại không đúng' } : { form: errText(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Field label="Mật khẩu hiện tại" secure value={current} onChangeText={setCurrent} error={errors.current} />
      <Field
        label="Mật khẩu mới"
        secure
        value={next}
        onChangeText={setNext}
        maxLength={20}
        hint="8–20 chữ và số, có ít nhất 1 chữ số và 1 chữ hoa"
        error={errors.next}
      />
      {next ? <StrengthBar password={next} /> : null}
      <Field
        label="Xác nhận mật khẩu mới"
        secure
        value={confirm}
        onChangeText={setConfirm}
        maxLength={20}
        error={errors.confirm}
      />
      {errors.form ? <Banner text={errors.form} tone="error" /> : null}
      <Button title="Lưu thay đổi" onPress={submit} loading={busy} />
    </>
  );
}

const st = StyleSheet.create({
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#2a2118',
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { color: colors.accent, fontWeight: '700', fontSize: 22 },
  name: { color: colors.text, fontSize: 19, fontWeight: '600' },
  badge: {
    color: '#b4b4bb',
    backgroundColor: '#2c2c31',
    alignSelf: 'flex-start',
    fontSize: 12,
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 12,
    overflow: 'hidden',
    marginTop: 8,
  },
  section: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.5,
    marginBottom: 10,
    marginLeft: 4,
  },
  group: { borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: colors.border },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 56,
    paddingHorizontal: 18,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
});
