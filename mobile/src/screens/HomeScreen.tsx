import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../api';
import { Icon, type IconName } from '../components/Icon';
import { Button } from '../components/ui';
import { useNav } from '../nav';
import { DeviceSyncProvider } from '../sync';
import { colors } from '../theme';
import { LibraryTab } from './LibraryTab';
import { RoomTab } from './RoomTab';
import { SettingsTab } from './SettingsTab';

type Tab = 'room' | 'library' | 'settings';
const TABS: { key: Tab; label: string; icon: IconName }[] = [
  { key: 'room', label: 'Phòng', icon: 'door' },
  { key: 'library', label: 'Thư viện', icon: 'folder' },
  { key: 'settings', label: 'Cài đặt', icon: 'gear' },
];

export function HomeScreen() {
  const nav = useNav();
  const [tab, setTab] = useState<Tab>('room');
  /** Đang chọn nhiều video: thanh thao tác thay cho thanh tab, như hình mẫu */
  const [selecting, setSelecting] = useState(false);

  if (nav.session?.account_role === 'controller') return <ControllerNotice />;

  return (
    <DeviceSyncProvider>
      <SafeAreaView style={st.screen} edges={['top', 'left', 'right']}>
        <View style={{ flex: 1 }}>
          {/* Tab Phòng luôn được giữ lại để camera sẵn sàng nhận lệnh và không ngắt clip đang quay */}
          <View style={[{ flex: 1 }, tab !== 'room' && { display: 'none' }]}>
            <RoomTab />
          </View>
          {tab === 'library' && (
            <LibraryTab selecting={selecting} setSelecting={setSelecting} onBack={() => setTab('room')} />
          )}
          {tab === 'settings' && <SettingsTab />}
        </View>
        {tab === 'library' && selecting ? null : (
          <SafeAreaView edges={['bottom']} style={st.tabbar}>
            {TABS.map((t) => {
              const on = tab === t.key;
              return (
                <Pressable
                  key={t.key}
                  style={st.tab}
                  onPress={() => setTab(t.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                >
                  <Icon name={t.icon} size={26} color={on ? colors.accent : colors.muted} />
                  <Text style={[st.tabLabel, on && { color: colors.accent }]}>{t.label}</Text>
                </Pressable>
              );
            })}
          </SafeAreaView>
        )}
      </SafeAreaView>
    </DeviceSyncProvider>
  );
}

function ControllerNotice() {
  const nav = useNav();
  return (
    <SafeAreaView style={[st.screen, st.centerPad]}>
      <Icon name="monitor" size={48} color={colors.accent} />
      <Text style={st.h1}>Tài khoản Controller</Text>
      <Text style={st.muted}>
        Controller điều khiển phòng trên giao diện web. Mở địa chỉ máy chủ bằng trình duyệt trên laptop.
      </Text>
      <Button
        title="Đăng xuất"
        variant="secondary"
        style={{ alignSelf: 'stretch', marginTop: 20 }}
        onPress={async () => {
          await api.logout().catch(() => undefined);
          await nav.reloadSession();
          nav.reset({ name: 'login' });
        }}
      />
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  centerPad: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  h1: { color: colors.text, fontSize: 24, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  tabbar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  tab: { flex: 1, alignItems: 'center', paddingTop: 14, paddingBottom: 12, gap: 6 },
  tabLabel: { color: colors.muted, fontSize: 12, fontWeight: '500' },
});
