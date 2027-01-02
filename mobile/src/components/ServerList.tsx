import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { getServerUrl, listServers, onServerChange, pingServer, setServerUrl } from '../api';
import { useNav } from '../nav';
import { colors, mono, radius } from '../theme';

const SLOW_MS = 60;
const host = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/api$/, '');
/** undefined: đang đo; null: không kết nối được */
type Ping = Awaited<ReturnType<typeof pingServer>> | undefined;

/** Danh sách máy chủ: tên, độ trễ, chấm màu trạng thái; máy đang dùng có viền cam. */
export function ServerList() {
  const nav = useNav();
  const [servers, setServers] = useState<string[]>([]);
  const [pings, setPings] = useState<Record<string, Ping>>({});
  const [chosen, setChosen] = useState('');

  const refresh = useCallback(async () => {
    const list = await listServers();
    setChosen(await getServerUrl());
    setServers(list);
    for (const u of list) void pingServer(u).then((p) => setPings((s) => ({ ...s, [u]: p })));
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, 15_000);
    const off = onServerChange(refresh);
    return () => {
      clearInterval(timer);
      off();
    };
  }, [refresh]);

  function choose(url: string) {
    if (url === chosen) return;
    if (!nav.session) return void setServerUrl(url);
    Alert.alert(
      'Chuyển máy chủ?',
      `Chuyển sang ${pings[url]?.name ?? host(url)}. Nếu là máy chủ khác, bạn sẽ phải đăng nhập lại.`,
      [
        { text: 'Hủy', style: 'cancel' },
        { text: 'Chuyển', onPress: () => void setServerUrl(url) },
      ],
    );
  }

  return (
    <View style={{ gap: 12 }}>
      {servers.map((url) => {
        const p = pings[url];
        const on = url === chosen;
        const dot =
          p === undefined ? colors.muted : p === null ? colors.danger : p.ms > SLOW_MS ? colors.warn : colors.ok;
        return (
          <Pressable
            key={url}
            onPress={() => choose(url)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            style={[st.card, on && st.cardOn]}
          >
            <View style={{ flex: 1 }}>
              <Text style={st.name} numberOfLines={1}>
                {p?.name ?? host(url)}
              </Text>
              <Text style={st.ms} numberOfLines={1}>
                {p === undefined ? 'Đang đo…' : p === null ? 'Không kết nối được' : `${p.ms} ms`}
                {p?.name ? ` · ${host(url)}` : ''}
              </Text>
            </View>
            <View style={[st.dot, { backgroundColor: dot }]} />
          </Pressable>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingHorizontal: 18,
    paddingVertical: 13,
  },
  cardOn: { borderColor: colors.accent, backgroundColor: '#1d1610' },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  ms: { color: colors.muted, fontSize: 12, fontFamily: mono, marginTop: 4 },
  dot: { width: 9, height: 9, borderRadius: 5 },
});
