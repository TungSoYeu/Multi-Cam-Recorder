import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import type { CameraFacing, DeviceCommand, RecordingState } from '@multicam/shared';
import { Icon } from '../components/Icon';
import { Button } from '../components/ui';
import { useNav } from '../nav';
import { cameraState, clock, useCommandHandler } from '../sync';
import { colors } from '../theme';
import { getPrefs, loadPrefs, qualityLabel, subscribePrefs, type Quality } from '../prefs';
import { formatDuration, newClipId, saveRecording, updateClip } from '../video/library';
import { cameraFilesBefore, startLiveUpload } from '../video/liveUpload';
import { capturePreview, previewSettled, previewSupported, sendPreview } from '../video/livePreview';
import { holdUpload, kickUploads, releaseUpload } from '../video/uploader';

const KEEP_AWAKE_TAG = 'recorder';
/** Máy lỡ lệnh Start: chờ thêm 1 giây sau giờ hẹn rồi mới tự bắt đầu theo trạng thái phòng. */
const LATE_START_GRACE_MS = 1000;

/** Khoảng cách giữa hai ảnh xem trực tiếp; đang quay thì thưa hơn để dành máy cho video. */
const PREVIEW_IDLE_MS = 400;
const PREVIEW_RECORDING_MS = 1000;
/** Không chụp ảnh sát lúc bắt đầu / dừng quay */
const PREVIEW_GUARD_MS = 1500;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Màn quay video.
 * - Quay độc lập (controlled = false): người dùng tự bấm quay/dừng.
 * - Trong phòng (controlled = true): Controller điều khiển bằng lệnh có hẹn giờ; nút quay trên máy bị khóa.
 *   Nếu lỡ lệnh, máy tự khớp theo `roomRecording` (trạng thái quay của phòng từ sync_device).
 */
export function Recorder({
  banner,
  roomId,
  footer,
  controlled = false,
  roomRecording = null,
  previewRequested = false,
}: {
  banner: ReactNode;
  roomId: string | null;
  footer?: ReactNode;
  controlled?: boolean;
  roomRecording?: RecordingState | null;
  /** Controller đang xem trực tiếp → gửi ảnh từ camera */
  previewRequested?: boolean;
}) {
  const deviceId = useNav().session?.device?.device_id;
  const [camPerm, requestCam] = useCameraPermissions();
  const [micPerm, requestMic] = useMicrophonePermissions();
  const granted = !!camPerm?.granted && !!micPerm?.granted;
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const readyRef = useRef(false);
  /** Camera đã khởi động xong lần đầu (onCameraReady) */
  const mountedRef = useRef(false);
  const [facing, setFacing] = useState<CameraFacing>(cameraState.facing);
  const [recording, setRecording] = useState(false);
  const recordingRef = useRef(false);
  /** Phiên quay của phòng mà máy đang/đã quay — tránh bắt đầu lại cùng phiên */
  const sessionRef = useRef<string | null>(null);
  /** Tạm ngừng chụp ảnh xem trực tiếp tới thời điểm này */
  const previewHoldUntil = useRef(0);
  const [saving, setSaving] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const startedAt = useRef(0);
  const [quality, setQuality] = useState<Quality>(getPrefs().quality);

  useEffect(() => {
    loadPrefs().then((p) => setQuality(p.quality));
    return subscribePrefs(() => setQuality(getPrefs().quality));
  }, []);

  const markReady = (v: boolean) => {
    readyRef.current = v;
    setReady(v);
  };

  useEffect(() => {
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => undefined);
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG);
    };
  }, []);

  // Dọn dẹp ở layout effect: lúc này ref camera vẫn còn, ở effect thường thì đã mất
  useLayoutEffect(
    () => () => {
      if (recordingRef.current) camera.current?.stopRecording();
    },
    [],
  );

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setElapsed(Date.now() - startedAt.current), 250);
    return () => clearInterval(t);
  }, [recording]);

  const holdPreview = (ms: number) => {
    previewHoldUntil.current = Math.max(previewHoldUntil.current, Date.now() + ms);
  };

  // Ảnh xem trực tiếp cho Controller. Mọi lỗi đều bỏ qua: việc quay luôn được ưu tiên
  useEffect(() => {
    if (!previewSupported || !controlled || !granted || !previewRequested || !deviceId) return;
    let stop = false;
    /** Chụp lỗi khi đang quay → không thử lại trong clip đó */
    let failedClip = 0;
    const run = async () => {
      while (!stop) {
        const t = Date.now();
        const rec = recordingRef.current;
        const clip = startedAt.current;
        const allowed =
          !!camera.current &&
          readyRef.current &&
          t >= previewHoldUntil.current &&
          (!rec || (t - clip > PREVIEW_GUARD_MS && failedClip !== clip));
        if (allowed) {
          let uri: string | null = null;
          try {
            uri = await capturePreview(camera.current!);
          } catch {
            if (rec) failedClip = clip;
            await sleep(1000);
          }
          if (uri) await sendPreview(deviceId, uri).catch(() => sleep(1000));
        }
        const interval = rec ? PREVIEW_RECORDING_MS : PREVIEW_IDLE_MS;
        await sleep(Math.max(100, interval - (Date.now() - t)));
      }
    };
    void run();
    return () => {
      stop = true;
    };
  }, [controlled, granted, previewRequested, deviceId]);

  async function waitReady(timeoutMs = 3000) {
    holdPreview(timeoutMs);
    await previewSettled();
    const end = Date.now() + timeoutMs;
    while (!readyRef.current && Date.now() < end) await sleep(50);
    return readyRef.current;
  }

  /** Bắt đầu quay. Trả true nếu camera đã nhận lệnh quay. */
  function begin(sessionId: string | null): boolean {
    if (!camera.current || !readyRef.current || recordingRef.current) return false;
    recordingRef.current = true;
    cameraState.isRecording = true;
    sessionRef.current = sessionId;
    startedAt.current = Date.now();
    const startedAtServer = clock.serverNow();
    const facingAtStart = cameraState.facing;
    const clipId = newClipId();
    const sessionMeta = { recordingSessionId: sessionId, startedAtServerMs: sessionId ? startedAtServer : null };
    const started = startedAt.current;
    const filesBefore = cameraFilesBefore();
    holdUpload(clipId);
    setElapsed(0);
    setMessage(null);
    setRecording(true);
    // Chức năng 8: gửi dần lên server ngay trong lúc quay
    const live = startLiveUpload(filesBefore, {
      id: clipId,
      startedAt: started,
      facing: facingAtStart,
      ...sessionMeta,
    });
    // iPhone: ép H.264 để file phát được trên mọi trình duyệt (HEVC không phát được trên Chrome/Windows)
    camera.current
      .recordAsync(Platform.OS === 'ios' ? { codec: 'avc1' } : {})
      .then(async (result) => {
        const durationMs = Date.now() - started;
        recordingRef.current = false;
        cameraState.isRecording = false;
        setRecording(false);
        if (!result?.uri) return;
        setSaving(true);
        const clip = await saveRecording(result.uri, {
          id: clipId,
          startedAt: started,
          durationMs,
          facing: facingAtStart,
          roomId,
          ...sessionMeta,
          liveUploadId: null,
        });
        setMessage(`Đã lưu ${clip.file_name} · đang tải lên`);
        // Chờ mảnh đang gửi dở kết thúc rồi mới giao cho hàng đợi (không chặn lần quay kế tiếp)
        live
          .stop()
          .then(({ uploadId }) => (uploadId ? updateClip(clipId, { upload_id: uploadId, streaming: true }) : undefined))
          .catch(() => undefined)
          .then(() => {
            releaseUpload(clipId);
            kickUploads();
          });
      })
      .catch((e: unknown) => {
        releaseUpload(clipId);
        setMessage(`Lỗi quay: ${e instanceof Error ? e.message : String(e)}`);
      })
      .finally(() => {
        void live.stop();
        // Lần quay mới có thể đã bắt đầu trong lúc lưu clip này → không đụng vào cờ của nó
        if (startedAt.current === started) {
          recordingRef.current = false;
          cameraState.isRecording = false;
          setRecording(false);
        }
        setSaving(false);
      });
    return true;
  }

  function end() {
    if (recordingRef.current) camera.current?.stopRecording();
  }

  function changeFacing(next: CameraFacing) {
    if (recordingRef.current || next === cameraState.facing) return;
    markReady(false);
    void previewSettled().then(() => {
      cameraState.facing = next;
      setFacing(next);
    });
  }

  // ---------- Lệnh từ Controller ----------
  useCommandHandler(
    controlled && granted
      ? async (cmd: DeviceCommand) => {
          const wait = clock.toLocal(cmd.execute_at_ms) - Date.now();
          if (cmd.type === 'start_recording' && wait > 0)
            setMessage(`Bắt đầu quay sau ${Math.ceil(wait / 1000)} giây…`);
          holdPreview(Math.min(Math.max(wait, 0), 10_000) + PREVIEW_GUARD_MS);
          if (wait > 0) await sleep(Math.min(wait, 10_000));
          switch (cmd.type) {
            case 'start_recording':
              if (recordingRef.current) return 'done';
              if (sessionRef.current === cmd.recording_session_id) return 'done';
              if (!(await waitReady())) return 'failed';
              return begin(cmd.recording_session_id ?? null) ? 'done' : 'failed';
            case 'stop_recording':
              end();
              return 'done';
            case 'switch_camera':
              if (recordingRef.current || !cmd.camera_facing) return 'failed';
              changeFacing(cmd.camera_facing);
              return 'done';
            default:
              return 'failed';
          }
        }
      : null,
  );

  // ---------- Tự khớp với trạng thái quay của phòng (máy lỡ lệnh / vào phòng muộn) ----------
  useEffect(() => {
    if (!controlled || !granted) return;
    const r = roomRecording;
    // Đã có lệnh dừng: máy đang quay phiên này dừng đúng giờ hẹn (phòng khi lỡ lệnh Stop)
    if (r?.stop_at_ms) {
      if (!recordingRef.current || sessionRef.current !== r.recording_session_id) return;
      const t = setTimeout(end, Math.max(0, clock.toLocal(r.stop_at_ms) - Date.now()));
      return () => clearTimeout(t);
    }
    if (r && !recordingRef.current && sessionRef.current !== r.recording_session_id) {
      const dueIn = clock.toLocal(r.started_at_ms + LATE_START_GRACE_MS) - Date.now();
      const t = setTimeout(
        () => {
          if (!recordingRef.current && sessionRef.current !== r.recording_session_id) {
            waitReady().then((ok) => ok && begin(r.recording_session_id));
          }
        },
        Math.max(0, dueIn),
      );
      return () => clearTimeout(t);
    }
    if (!r && recordingRef.current && sessionRef.current) end();
  }, [controlled, granted, roomRecording?.recording_session_id, roomRecording?.stop_at_ms]);

  if (!camPerm || !micPerm) return <View style={st.fill} />;
  if (!granted) {
    return (
      <View style={[st.fill, st.center]}>
        {banner}
        <Text style={st.permTitle}>Cần quyền camera và micro</Text>
        <Text style={st.permText}>
          Ứng dụng cần camera và micro để quay video có tiếng{controlled ? ' khi Controller ra lệnh' : ''}.
        </Text>
        <Button
          title="Cấp quyền"
          onPress={async () => {
            if (!camPerm.granted) await requestCam();
            if (!micPerm.granted) await requestMic();
          }}
          style={{ alignSelf: 'stretch', marginTop: 16 }}
        />
        {!camPerm.canAskAgain || !micPerm.canAskAgain ? (
          <Text style={st.permText}>Nếu không hiện hộp thoại, hãy bật quyền trong Cài đặt của điện thoại.</Text>
        ) : null}
      </View>
    );
  }

  const idleHint = controlled
    ? 'Chờ lệnh quay từ Controller'
    : `${qualityLabel(quality)} · ${facing === 'back' ? 'Camera sau' : 'Camera trước'}`;
  return (
    <View style={st.fill}>
      <CameraView
        ref={camera}
        style={StyleSheet.absoluteFill}
        facing={facing}
        mode="video"
        videoQuality={quality}
        mute={false}
        animateShutter={false}
        onCameraReady={() => {
          mountedRef.current = true;
          markReady(true);
        }}
        // iPhone chỉ gọi onCameraReady một lần khi mở camera; lật camera xong thì báo qua sự kiện này
        onAvailableLensesChanged={() => {
          if (mountedRef.current) markReady(true);
        }}
        onMountError={(e) => Alert.alert('Lỗi camera', e.message)}
      />
      <View style={st.top}>{banner}</View>
      <View style={st.status}>
        {recording ? (
          <View style={st.recPill}>
            <View style={st.recDot} />
            <Text style={st.recText}>{formatDuration(elapsed)}</Text>
          </View>
        ) : (
          <Text style={st.hint}>{saving ? 'Đang lưu…' : (message ?? idleHint)}</Text>
        )}
      </View>
      <View style={st.controls}>
        <View style={st.side}>{footer}</View>
        <Pressable
          onPress={() => (recording ? end() : begin(null))}
          disabled={controlled || !ready || saving}
          style={[st.shutter, (controlled || !ready || saving) && { opacity: controlled ? 0.35 : 0.5 }]}
          accessibilityRole="button"
          accessibilityLabel={controlled ? 'Controller điều khiển quay' : recording ? 'Dừng quay' : 'Bắt đầu quay'}
        >
          <View style={recording ? st.stopSquare : st.recCircle} />
        </Pressable>
        <View style={st.side}>
          <Pressable
            onPress={() => changeFacing(facing === 'back' ? 'front' : 'back')}
            disabled={recording}
            style={[st.roundBtn, recording && { opacity: 0.35 }]}
            accessibilityRole="button"
            accessibilityLabel="Đổi camera trước/sau"
          >
            <Icon name="flip" size={24} color="#fff" />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.bg },
  permTitle: { color: colors.text, fontSize: 20, fontWeight: '700', marginTop: 16 },
  permText: { color: colors.muted, textAlign: 'center', marginTop: 8, lineHeight: 20 },
  top: { position: 'absolute', top: 12, left: 12, right: 12 },
  status: { position: 'absolute', bottom: 132, left: 0, right: 0, alignItems: 'center' },
  hint: {
    color: '#fff',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    overflow: 'hidden',
    fontSize: 13,
  },
  recPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
  },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger },
  recText: { color: '#fff', fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
  controls: {
    position: 'absolute',
    bottom: 24,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
  },
  side: { width: 90, alignItems: 'center' },
  shutter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recCircle: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.danger },
  stopSquare: { width: 30, height: 30, borderRadius: 6, backgroundColor: colors.danger },
  roundBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
