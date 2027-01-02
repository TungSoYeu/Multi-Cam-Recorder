import { Platform } from 'react-native';

export const colors = {
  bg: '#0e0e10',
  surface: '#18181b',
  surface2: '#222226',
  border: '#2e2e33',
  text: '#f2f2f3',
  muted: '#8e8e96',
  accent: '#f59a3c',
  accentInk: '#1a1206',
  danger: '#ef4b3f',
  ok: '#3ccf6e',
  warn: '#f2c94c',
};

export const radius = 10;

/** Chữ đều nét cho mã phòng, đồng hồ, độ trễ */
export const mono = Platform.select({ ios: 'Menlo', default: 'monospace' });
