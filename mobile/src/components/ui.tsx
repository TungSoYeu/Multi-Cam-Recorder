import { Fragment, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { passwordStrength } from '@multicam/shared';
import { colors, mono, radius } from '../theme';
import { Icon, type IconName } from './Icon';

export function Screen({
  children,
  scroll = true,
  padded = true,
}: {
  children: ReactNode;
  scroll?: boolean;
  padded?: boolean;
}) {
  const body = <View style={[padded && styles.padded, { flexGrow: 1 }]}>{children}</View>;
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {scroll ? (
          <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
            {body}
          </ScrollView>
        ) : (
          body
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Header({
  title,
  onBack,
  right,
  align = 'center',
}: {
  title?: string;
  onBack?: () => void;
  right?: ReactNode;
  align?: 'center' | 'left';
}) {
  return (
    <View style={styles.header}>
      <View style={align === 'center' ? styles.headerSide : { marginRight: 14 }}>
        {onBack ? (
          <Pressable onPress={onBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="Quay lại">
            <Icon name="back" />
          </Pressable>
        ) : null}
      </View>
      <Text style={[styles.headerTitle, { textAlign: align }]} numberOfLines={1}>
        {title ?? ''}
      </Text>
      <View style={[styles.headerSide, { alignItems: 'flex-end' }]}>{right}</View>
    </View>
  );
}

/** Ba chấm tiến trình của luồng quên mật khẩu. */
export function Steps({ step, total = 3 }: { step: number; total?: number }) {
  return (
    <View style={styles.steps} accessibilityLabel={`Bước ${step} trên ${total}`}>
      {Array.from({ length: total }, (_, i) => (
        <Fragment key={i}>
          {i > 0 ? <View style={[styles.stepLine, i < step && { backgroundColor: colors.accent }]} /> : null}
          <View style={[styles.stepDot, i < step && styles.stepDotOn]} />
        </Fragment>
      ))}
    </View>
  );
}

export function Title({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <View style={{ marginBottom: 20 }}>
      <Text style={styles.title}>{children}</Text>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
    </View>
  );
}

type FieldProps = TextInputProps & {
  label?: string;
  /** Ghi chú nhỏ bên phải nhãn, vd "(không bắt buộc)" */
  labelRight?: string;
  /** Ghi chú dưới ô nhập */
  hint?: string;
  error?: string | null;
  secure?: boolean;
  prefix?: ReactNode;
  /** Biểu tượng bên phải; bấm vào thì con trỏ nhảy vào ô */
  icon?: IconName;
};

export function Field({ label, labelRight, hint, error, secure, prefix, icon, style, ...rest }: FieldProps) {
  const [hidden, setHidden] = useState(true);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  return (
    <View style={{ marginBottom: 14 }}>
      {label ? (
        <View style={styles.labelRow}>
          <Text style={styles.label}>{label}</Text>
          {labelRight ? <Text style={styles.labelRight}>{labelRight}</Text> : null}
        </View>
      ) : null}
      <View style={[styles.inputBox, error ? { borderColor: colors.danger } : null]}>
        {prefix}
        <TextInput
          ref={input}
          placeholderTextColor="#5c5c63"
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry={secure && hidden}
          accessibilityLabel={label ?? rest.placeholder}
          style={[styles.input, style]}
          {...rest}
        />
        {secure ? (
          <Pressable
            onPress={() => setHidden((h) => !h)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Hiện mật khẩu' : 'Ẩn mật khẩu'}
          >
            <Icon name={hidden ? 'eyeOff' : 'eye'} color={colors.muted} />
          </Pressable>
        ) : icon ? (
          <Pressable onPress={() => input.current?.focus()} hitSlop={10} accessible={false}>
            <Icon name={icon} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

/** Thanh độ mạnh 3 đoạn dưới ô mật khẩu mới. */
export function StrengthBar({ password }: { password: string }) {
  const n = password ? passwordStrength(password).filter((r) => r.ok).length : 0;
  const color = [colors.border, colors.danger, colors.warn, colors.ok][n];
  return (
    <View style={styles.strength} accessibilityLabel={`Độ mạnh mật khẩu ${n} trên 3`}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={[styles.strengthPart, i < n && { backgroundColor: color }]} />
      ))}
    </View>
  );
}

export function PasswordRules({ password }: { password: string }) {
  return (
    <View style={{ gap: 10, marginBottom: 16 }}>
      {passwordStrength(password).map((r) => (
        <View key={r.text} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Icon name={r.ok ? 'checkCircle' : 'circle'} size={18} color={r.ok ? colors.ok : colors.muted} />
          <Text style={{ color: r.ok ? colors.ok : colors.muted, fontSize: 14 }}>{r.text}</Text>
        </View>
      ))}
    </View>
  );
}

/** Bảng trượt từ dưới lên như hình mẫu màn Đổi mật khẩu. */
export function Sheet({
  title,
  visible,
  onClose,
  children,
}: {
  title: string;
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.sheetWrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Đóng" />
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}>
            <Text style={styles.sheetTitle}>{title}</Text>
            {children}
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const off = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.btn,
        styles[`btn_${variant}`],
        off && { opacity: 0.45 },
        pressed && { opacity: 0.8 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'primary' ? colors.accentInk : colors.text} />
      ) : (
        <Text
          style={[
            styles.btnText,
            variant === 'primary' && { color: colors.accentInk },
            variant === 'danger' && { color: colors.danger },
          ]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function Link({
  title,
  onPress,
  disabled,
  muted,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  muted?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      accessibilityRole="link"
      style={disabled && { opacity: 0.4 }}
    >
      <Text style={[styles.link, muted && { color: '#b4b4bb' }]}>{title}</Text>
    </Pressable>
  );
}

export function Banner({ text, tone = 'warn' }: { text: string; tone?: 'warn' | 'error' | 'ok' }) {
  const c = tone === 'ok' ? colors.ok : tone === 'error' ? colors.danger : colors.accent;
  return (
    <View style={[styles.banner, { borderColor: c + '66', backgroundColor: c + '1f' }]}>
      <Text style={{ color: c, fontSize: 14 }}>{text}</Text>
    </View>
  );
}

/** Ô nhập mã nhiều ký tự (mã xác thực 6 số / mã phòng 6 ký tự). */
export function CodeInput({
  value,
  onChange,
  length = 6,
  numeric,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  length?: number;
  numeric?: boolean;
  autoFocus?: boolean;
}) {
  const ref = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (autoFocus) setTimeout(() => ref.current?.focus(), 300);
  }, [autoFocus]);
  return (
    <Pressable onPress={() => ref.current?.focus()} style={styles.codeRow} accessibilityLabel="Ô nhập mã">
      {Array.from({ length }, (_, i) => {
        const active = focused && i === Math.min(value.length, length - 1);
        return (
          <View key={i} style={[styles.codeBox, active && { borderColor: colors.accent }]}>
            {active && value.length < length ? <View style={styles.caret} /> : null}
            <Text style={styles.codeChar}>{value[i] ?? ''}</Text>
          </View>
        );
      })}
      <TextInput
        ref={ref}
        value={value}
        onChangeText={(t) => {
          const clean = numeric ? t.replace(/\D/g, '') : t.toUpperCase().replace(/[^A-Z0-9]/g, '');
          onChange(clean.slice(0, length));
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        keyboardType={numeric ? 'number-pad' : 'default'}
        autoCapitalize="characters"
        autoCorrect={false}
        textContentType={numeric ? 'oneTimeCode' : 'none'}
        maxLength={length}
        style={styles.hiddenInput}
        caretHidden
      />
    </Pressable>
  );
}

export function Row({
  label,
  sub,
  value,
  onPress,
  danger,
  dim,
  last,
}: {
  label: string;
  sub?: string;
  value?: string;
  onPress?: () => void;
  danger?: boolean;
  /** Giá trị không sửa được: chữ mờ hơn */
  dim?: boolean;
  last?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [styles.row, last && { borderBottomWidth: 0 }, pressed && { opacity: 0.7 }]}
    >
      <View style={styles.rowMain}>
        <Text style={[styles.rowLabel, danger && { color: colors.danger }]}>{label}</Text>
        <Text style={[styles.rowValue, dim && { color: '#5c5c63' }]} numberOfLines={1}>
          {value ?? ''}
        </Text>
        {onPress ? <Icon name="forward" size={18} color={colors.muted} /> : null}
      </View>
      {sub ? <Text style={styles.rowSub}>{sub}</Text> : null}
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  padded: { paddingHorizontal: 20, paddingBottom: 20 },
  header: { height: 52, flexDirection: 'row', alignItems: 'center' },
  headerSide: { minWidth: 56 },
  headerTitle: { color: colors.text, fontSize: 18, fontWeight: '600', flex: 1 },
  steps: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 8, marginBottom: 36 },
  stepDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1.5, borderColor: colors.border },
  stepDotOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  stepLine: { width: 44, height: 1.5, backgroundColor: colors.border },
  title: { color: colors.text, fontSize: 26, fontWeight: '700' },
  sub: { color: colors.muted, fontSize: 14, marginTop: 6, lineHeight: 20 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  label: { color: colors.muted, fontSize: 12, fontWeight: '600', letterSpacing: 0.4 },
  labelRight: { color: colors.muted, fontSize: 12 },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 54,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius,
    paddingHorizontal: 16,
  },
  input: { flex: 1, minWidth: 0, color: colors.text, fontSize: 16, paddingVertical: 14 },
  hint: { color: colors.muted, fontSize: 12, marginTop: 6 },
  error: { color: colors.danger, fontSize: 13, marginTop: 6 },
  btn: { minHeight: 54, borderRadius: radius, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btn_primary: { backgroundColor: colors.accent },
  btn_secondary: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border },
  btn_danger: { backgroundColor: colors.danger + '1f', borderWidth: 1, borderColor: colors.danger + '77' },
  btn_ghost: { backgroundColor: 'transparent' },
  btnText: { color: colors.text, fontSize: 16, fontWeight: '600' },
  link: { color: colors.accent, fontSize: 14, fontWeight: '500' },
  banner: { borderWidth: 1, borderRadius: radius, padding: 12, marginBottom: 14 },
  codeRow: { flexDirection: 'row', gap: 9, justifyContent: 'center', marginVertical: 8 },
  codeBox: {
    flex: 1,
    maxWidth: 58,
    height: 62,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeChar: { color: colors.text, fontSize: 26, fontWeight: '700', fontFamily: mono },
  caret: { position: 'absolute', width: 2, height: 24, backgroundColor: colors.accent },
  hiddenInput: { position: 'absolute', opacity: 0.01, width: 1, height: 1 },
  row: {
    backgroundColor: colors.surface,
    paddingHorizontal: 18,
    paddingVertical: 17,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowMain: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowLabel: { color: colors.text, fontSize: 16 },
  rowValue: { color: colors.muted, fontSize: 16, flex: 1, textAlign: 'right' },
  rowSub: { color: colors.muted, fontSize: 12, marginTop: 10 },
  strength: { flexDirection: 'row', gap: 6, marginTop: -6, marginBottom: 18 },
  strengthPart: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.border },
  sheetWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: {
    maxHeight: '88%',
    backgroundColor: colors.surface2,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 24,
    paddingBottom: 20,
  },
  sheetHandle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginTop: 14,
    marginBottom: 28,
  },
  sheetTitle: { color: colors.text, fontSize: 21, fontWeight: '700', marginBottom: 20 },
});
