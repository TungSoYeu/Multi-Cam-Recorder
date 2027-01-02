import { DoorIcon, FolderIcon, GearIcon } from './Icons.tsx';

export type View = 'room' | 'library' | 'settings';
const TABS = [
  { key: 'room', label: 'Phòng', Icon: DoorIcon },
  { key: 'library', label: 'Thư viện', Icon: FolderIcon },
  { key: 'settings', label: 'Cài đặt', Icon: GearIcon },
] as const;

export function TabBar({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  return (
    <nav className="tabbar">
      {TABS.map(({ key, label, Icon }) => (
        <button
          key={key}
          className={view === key ? 'on' : ''}
          aria-current={view === key ? 'page' : undefined}
          onClick={() => onChange(key)}
        >
          <Icon size={24} />
          {label}
        </button>
      ))}
    </nav>
  );
}
