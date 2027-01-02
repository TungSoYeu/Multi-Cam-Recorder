import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Image, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../components/Icon';
import { Header } from '../components/ui';
import { useVideoPlayer, VideoView } from 'expo-video';
import { colors } from '../theme';
import * as Sharing from 'expo-sharing';
import {
  clipFile,
  deleteClips,
  formatBytes,
  formatDuration,
  listClips,
  subscribeClips,
  thumbFile,
  type LocalClip,
} from '../video/library';
import { blockedReason, resumeUploads, subscribeUploads, uploadNow, uploadUi, type UploadUi } from '../video/uploader';

/** Huy hiệu đám mây ở góc ảnh: cam = đã có trên server, như hình mẫu. */
function uploadBadge(u: UploadUi): { label: string; text?: string; bg: string; ink: string } {
  const dark = 'rgba(0,0,0,0.65)';
  switch (u.status) {
    case 'done':
      return { label: 'Đã tải lên server', bg: colors.accent, ink: '#fff' };
    case 'hashing':
    case 'uploading':
      return {
        label: 'Đang tải lên',
        text: u.status === 'hashing' ? '…' : `${Math.round(u.progress * 100)}%`,
        bg: dark,
        ink: colors.accent,
      };
    case 'paused':
      return { label: 'Tải lên tạm dừng', text: 'Tạm dừng', bg: dark, ink: colors.warn };
    case 'error':
      return { label: 'Lỗi tải lên', text: u.message ?? 'Lỗi', bg: dark, ink: colors.danger };
    default:
      return { label: 'Chờ tải lên', bg: dark, ink: colors.muted };
  }
}

const pad = (n: number) => String(n).padStart(2, '0');
const dateText = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};

export function LibraryTab({
  selecting,
  setSelecting,
  onBack,
}: {
  selecting: boolean;
  setSelecting: (v: boolean) => void;
  onBack: () => void;
}) {
  const [clips, setClips] = useState<LocalClip[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [playing, setPlaying] = useState<LocalClip | null>(null);
  const { width } = useWindowDimensions();
  const tileW = (width - 20 * 2 - 12) / 2;

  const reload = useCallback(() => {
    listClips()
      .then(setClips)
      .catch(() => setClips([]));
  }, []);

  const [, setTick] = useState(0);
  useEffect(() => {
    reload();
    const a = subscribeClips(reload);
    const b = subscribeUploads(() => setTick((t) => t + 1));
    return () => {
      a();
      b();
    };
  }, [reload]);
  const pausedCount = clips.filter((c) => uploadUi(c).status === 'paused').length;
  const blocked = blockedReason();

  function stopSelecting() {
    setSelecting(false);
    setSelected(new Set());
  }

  // Rời tab khi đang chọn: trả lại thanh tab
  useEffect(() => () => setSelecting(false), [setSelecting]);

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  function removeSelected() {
    const ids = [...selected];
    if (!ids.length) return;
    Alert.alert(`Xóa ${ids.length} clip?`, 'Clip sẽ bị xóa khỏi máy này.', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: async () => {
          await deleteClips(ids);
          stopSelecting();
        },
      },
    ]);
  }

  /** Lưu clip CỦA MÁY NÀY ra ngoài ứng dụng (bảng chia sẻ của hệ điều hành) — không phải tải từ server. */
  async function saveToPhone() {
    try {
      // Bảng chia sẻ chỉ nhận một file mỗi lần: nhiều clip thì mở lần lượt
      for (const clip of clips.filter((c) => selected.has(c.id)))
        await Sharing.shareAsync(clipFile(clip).uri, { mimeType: 'video/mp4', UTI: 'public.mpeg-4' });
    } catch (e) {
      Alert.alert('Không lưu được', e instanceof Error ? e.message : String(e));
    }
  }

  const one = selected.size === 1 ? clips.find((c) => selected.has(c.id)) : undefined;
  const barItems: { icon: IconName; label: string; note?: string; on: boolean; color: string; run: () => void }[] = [
    { icon: 'download', label: 'Lưu về máy', on: selected.size > 0, color: colors.text, run: saveToPhone },
    { icon: 'trash', label: 'Xoá', on: selected.size > 0, color: colors.danger, run: removeSelected },
    {
      icon: 'cloudUp',
      label: 'Tải lên',
      note: selected.size > 1 ? 'Chỉ tải lên được từng video một' : one?.uploaded ? 'Đã có trên server' : undefined,
      on: !!one && !one.uploaded,
      color: colors.text,
      run: () => {
        uploadNow(one!.id);
        stopSelecting();
      },
    },
  ];

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 20 }}>
        <Header
          title={selecting ? `Đã chọn ${selected.size}` : 'Video đã quay'}
          onBack={selecting ? stopSelecting : onBack}
          right={
            clips.length ? (
              <Pressable
                hitSlop={10}
                accessibilityRole="button"
                onPress={() => (selecting ? stopSelecting() : setSelecting(true))}
              >
                <Text style={[st.action, selecting && { color: colors.muted }]}>{selecting ? 'Huỷ' : 'Chọn'}</Text>
              </Pressable>
            ) : null
          }
        />
      </View>

      {pausedCount || blocked ? (
        <Pressable style={st.retry} onPress={resumeUploads} accessibilityRole="button">
          <Text style={st.retryText} numberOfLines={2}>
            {blocked ?? `${pausedCount} clip tải lên bị gián đoạn`} · Thử lại
          </Text>
        </Pressable>
      ) : null}

      <FlatList
        data={clips}
        keyExtractor={(c) => c.id}
        numColumns={2}
        columnWrapperStyle={{ gap: 12 }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20, gap: 18, flexGrow: 1 }}
        ListEmptyComponent={
          <View style={st.empty}>
            <Icon name="film" size={44} color={colors.muted} />
            <Text style={st.emptyTitle}>Chưa có video nào</Text>
            <Text style={st.muted}>Clip quay trên thiết bị này sẽ hiện ở đây.</Text>
          </View>
        }
        renderItem={({ item }) => {
          const isSel = selected.has(item.id);
          return (
            <Pressable
              style={{ width: tileW }}
              onPress={() => (selecting ? toggle(item.id) : setPlaying(item))}
              onLongPress={() => {
                setSelecting(true);
                toggle(item.id);
              }}
              accessibilityRole="button"
              accessibilityLabel={item.file_name}
            >
              <View style={[st.thumb, { height: tileW * 0.57 }]}>
                {item.has_thumbnail ? (
                  <Image source={{ uri: thumbFile(item).uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                ) : (
                  <Icon name="film" size={28} color={colors.muted} />
                )}
                <Text style={st.duration}>{formatDuration(item.duration_ms)}</Text>
                {selecting ? (
                  <View style={[st.check, isSel && st.checkOn]}>
                    {isSel ? <Icon name="check" size={15} color="#fff" /> : null}
                  </View>
                ) : null}
                {(() => {
                  const u = uploadUi(item);
                  const b = uploadBadge(u);
                  return (
                    <>
                      <View
                        style={[st.badge, { backgroundColor: b.bg }]}
                        accessible
                        accessibilityLabel={`${b.label}${b.text ? `: ${b.text}` : ''}`}
                      >
                        <Icon name="cloudUp" size={15} color={b.ink} />
                        {b.text ? (
                          <Text style={[st.badgeText, { color: b.ink }]} numberOfLines={1}>
                            {b.text}
                          </Text>
                        ) : null}
                      </View>
                      {u.status === 'uploading' || u.status === 'hashing' ? (
                        <View style={st.progressTrack}>
                          <View style={[st.progressBar, { width: `${Math.round(u.progress * 100)}%` }]} />
                        </View>
                      ) : null}
                    </>
                  );
                })()}
              </View>
              <Text style={st.name} numberOfLines={1}>
                {item.file_name}
              </Text>
              <Text style={st.meta}>
                {formatBytes(item.size_bytes)} · {dateText(item.created_at)}
              </Text>
            </Pressable>
          );
        }}
      />

      {selecting ? (
        <SafeAreaView edges={['bottom']} style={st.bottomBar}>
          {barItems.map((b) => (
            <Pressable
              key={b.label}
              onPress={b.run}
              disabled={!b.on}
              accessibilityRole="button"
              accessibilityState={{ disabled: !b.on }}
              style={[st.barItem, !b.on && { opacity: 0.4 }]}
            >
              <Icon name={b.icon} size={26} color={b.color} />
              <Text style={{ color: b.color, fontWeight: '600', fontSize: 12 }}>{b.label}</Text>
              {b.note ? <Text style={st.barNote}>{b.note}</Text> : null}
            </Pressable>
          ))}
        </SafeAreaView>
      ) : null}

      <Modal visible={!!playing} animationType="slide" onRequestClose={() => setPlaying(null)}>
        {playing ? <Player clip={playing} onClose={() => setPlaying(null)} /> : null}
      </Modal>
    </View>
  );
}

function Player({ clip, onClose }: { clip: LocalClip; onClose: () => void }) {
  const player = useVideoPlayer(clipFile(clip).uri, (p) => {
    p.loop = false;
    p.play();
  });
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#000' }}>
      <View style={st.playerHeader}>
        <Pressable
          onPress={onClose}
          hitSlop={12}
          style={{ width: 40 }}
          accessibilityRole="button"
          accessibilityLabel="Đóng"
        >
          <Icon name="back" color="#fff" />
        </Pressable>
        <Text style={{ color: '#fff', fontWeight: '600', flex: 1, textAlign: 'center' }} numberOfLines={1}>
          {clip.file_name}
        </Text>
        <View style={{ width: 40 }} />
      </View>
      <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls />
      <Text style={st.playerMeta}>
        {formatBytes(clip.size_bytes)} · {formatDuration(clip.duration_ms)} · {clip.container.toUpperCase()} ·{' '}
        {clip.camera_facing === 'front' ? 'Camera trước' : 'Camera sau'}
      </Text>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  action: { color: colors.accent, fontSize: 16, fontWeight: '500' },
  thumb: {
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  duration: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
  check: {
    position: 'absolute',
    left: 6,
    top: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#fff',
    backgroundColor: 'rgba(0,0,0,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  badge: {
    position: 'absolute',
    right: 6,
    top: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 24,
    height: 24,
    justifyContent: 'center',
    paddingHorizontal: 4.5,
    borderRadius: 12,
  },
  badgeText: { fontSize: 10, fontWeight: '700', maxWidth: 80, paddingRight: 3 },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  progressBar: { height: 3, backgroundColor: colors.accent },
  retry: {
    marginHorizontal: 20,
    marginBottom: 12,
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#f2c94c1f',
    borderWidth: 1,
    borderColor: '#f2c94c66',
  },
  retryText: { color: colors.warn, fontSize: 13, fontWeight: '600' },
  name: { color: colors.text, fontSize: 13, fontWeight: '600', marginTop: 6 },
  meta: { color: colors.muted, fontSize: 11, marginTop: 2 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingTop: 80 },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '600' },
  muted: { color: colors.muted, fontSize: 14, textAlign: 'center' },
  bottomBar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  barItem: { flex: 1, alignItems: 'center', gap: 6, paddingTop: 14, paddingBottom: 12, paddingHorizontal: 6 },
  barNote: { color: colors.muted, fontSize: 10, textAlign: 'center' },
  playerHeader: { flexDirection: 'row', alignItems: 'center', padding: 14 },
  playerMeta: { color: '#aaa', textAlign: 'center', padding: 12, fontSize: 13 },
});
