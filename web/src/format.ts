const pad = (n: number) => String(n).padStart(2, '0');

export const fmtTime = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};

export const fmtDate = (iso: string) => fmtTime(iso).split(' ')[1];

export const fmtBytes = (n: number) =>
  n >= 1e9
    ? `${(n / 1e9).toFixed(1)} GB`
    : n >= 1e6
      ? `${(n / 1e6).toFixed(1)} MB`
      : `${Math.max(1, Math.round(n / 1e3))} KB`;

export const fmtDuration = (ms: number | null) => {
  if (ms === null) return '--:--';
  const s = Math.round(ms / 1000);
  return s >= 3600
    ? `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
    : `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
};

/** Thời gian dạng 00:12.3 cho thanh tua */
export const fmtClock = (sec: number) =>
  `${pad(Math.floor(Math.max(0, sec) / 60))}:${pad(Math.floor(Math.max(0, sec) % 60))}.${Math.floor((Math.max(0, sec) % 1) * 10)}`;
