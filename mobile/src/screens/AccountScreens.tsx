import { useState } from 'react';
import { Alert, View } from 'react-native';
import { api, getServerUrl, normalizeServer, setServerUrl } from '../api';
import { ServerList } from '../components/ServerList';
import { Banner, Button, Field, Header, Screen, Title } from '../components/ui';
import { errField, errText, useNav } from '../nav';

// ======================= Cấu hình máy chủ =======================
export function ServerScreen() {
  const nav = useNav();
  const [url, setUrl] = useState('');
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!url.trim()) return setStatus({ ok: false, text: 'Nhập địa chỉ máy chủ' });
    setBusy(true);
    setStatus(null);
    try {
      await setServerUrl(url);
      const full = await getServerUrl();
      setUrl(full);
      await api.health();
      setStatus({ ok: true, text: `Đã kết nối ${full}` });
    } catch (e) {
      setStatus({ ok: false, text: `Đã lưu nhưng chưa kết nối được: ${errText(e)}` });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Header title="Máy chủ" onBack={nav.pop} />
      <Title sub="Dùng IP LAN khi chung Wi-Fi, hoặc URL tunnel (https://…trycloudflare.com) khi dùng 3G/4G.">
        Chọn máy chủ
      </Title>
      <ServerList />
      <View style={{ height: 24 }} />
      <Field
        label="THÊM MÁY CHỦ"
        placeholder="192.168.1.10:3000"
        value={url}
        onChangeText={setUrl}
        keyboardType="url"
        onSubmitEditing={save}
        hint={url && !url.endsWith('/api') ? `Sẽ lưu thành: ${normalizeServer(url)}` : undefined}
      />
      {status ? <Banner text={status.text} tone={status.ok ? 'ok' : 'error'} /> : null}
      <Button title="Kiểm tra & lưu" onPress={save} loading={busy} />
    </Screen>
  );
}

// ======================= Xóa tài khoản =======================
export function DeleteAccountScreen() {
  const nav = useNav();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function submit() {
    if (!password) return setError('Nhập mật khẩu để xác nhận');
    Alert.alert('Xóa vĩnh viễn?', 'Tài khoản và toàn bộ video đã upload sẽ bị xóa, không thể khôi phục.', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa vĩnh viễn',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          setError(null);
          try {
            await api.deleteAccount(password);
            await nav.reloadSession();
            nav.reset({ name: 'login', notice: 'Tài khoản đã được xóa vĩnh viễn.' });
          } catch (e) {
            setError(errField(e) === 'password' ? 'Mật khẩu không đúng' : errText(e));
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  }

  return (
    <Screen>
      <Header title="Xóa tài khoản" onBack={nav.pop} />
      <Banner text="Thao tác này xóa vĩnh viễn tài khoản cùng toàn bộ video đã upload lên server." tone="error" />
      <Field label="MẬT KHẨU" secure value={password} onChangeText={setPassword} error={error} />
      <Button title="Xóa tài khoản vĩnh viễn" variant="danger" onPress={submit} loading={busy} />
    </Screen>
  );
}
