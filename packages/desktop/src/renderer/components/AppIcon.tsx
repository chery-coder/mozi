/**
 * 统一 Reicon 图标封装（按需单文件导入，避免全量打包 2600+ 图标）。
 * 严格遵循设计规范：图标本体 18px，线条粗细 1.5px，置于 24px × 24px 透明外框内。
 */
import * as React from 'react';
import type { IconComponent } from 'reicon-react';
import { Activity } from 'reicon-react/icons/Activity';
import { AlertCircle } from 'reicon-react/icons/AlertCircle';
import { AlertTriangle } from 'reicon-react/icons/AlertTriangle';
import { AngleDown } from 'reicon-react/icons/AngleDown';
import { AngleLeft } from 'reicon-react/icons/AngleLeft';
import { AngleRight } from 'reicon-react/icons/AngleRight';
import { AngleUp } from 'reicon-react/icons/AngleUp';
import { ArrowDown } from 'reicon-react/icons/ArrowDown';
import { ArrowLeft } from 'reicon-react/icons/ArrowLeft';
import { ArrowRight } from 'reicon-react/icons/ArrowRight';
import { ArrowUp } from 'reicon-react/icons/ArrowUp';
import { Bell } from 'reicon-react/icons/Bell';
import { Box } from 'reicon-react/icons/Box';
import { BranchUp } from 'reicon-react/icons/BranchUp';
import { Camera } from 'reicon-react/icons/Camera';
import { ChartBar } from 'reicon-react/icons/ChartBar';
import { Check } from 'reicon-react/icons/Check';
import { Clock } from 'reicon-react/icons/Clock';
import { Code } from 'reicon-react/icons/Code';
import { Command } from 'reicon-react/icons/Command';
import { Copy } from 'reicon-react/icons/Copy';
import { Cpu } from 'reicon-react/icons/Cpu';
import { DocumentText } from 'reicon-react/icons/DocumentText';
import { DollarCircle } from 'reicon-react/icons/DollarCircle';
import { Download } from 'reicon-react/icons/Download';
import { Edit2 } from 'reicon-react/icons/Edit2';
import { Eye } from 'reicon-react/icons/Eye';
import { File } from 'reicon-react/icons/File';
import { Flash } from 'reicon-react/icons/Flash';
import { Folder } from 'reicon-react/icons/Folder';
import { FolderOpen } from 'reicon-react/icons/FolderOpen';
import { Globe } from 'reicon-react/icons/Globe';
import { Home } from 'reicon-react/icons/Home';
import { Image } from 'reicon-react/icons/Image';
import { InfoCircle } from 'reicon-react/icons/InfoCircle';
import { Key } from 'reicon-react/icons/Key';
import { Layer } from 'reicon-react/icons/Layer';
import { Link2 } from 'reicon-react/icons/Link2';
import { Lock } from 'reicon-react/icons/Lock';
import { MagicStar } from 'reicon-react/icons/MagicStar';
import { Menu } from 'reicon-react/icons/Menu';
import { MessageSquare } from 'reicon-react/icons/MessageSquare';
import { Microphone } from 'reicon-react/icons/Microphone';
import { Mobile } from 'reicon-react/icons/Mobile';
import { Moon } from 'reicon-react/icons/Moon';
import { More } from 'reicon-react/icons/More';
import { Paperclip } from 'reicon-react/icons/Paperclip';
import { Pause } from 'reicon-react/icons/Pause';
import { Play } from 'reicon-react/icons/Play';
import { Plus } from 'reicon-react/icons/Plus';
import { Refresh } from 'reicon-react/icons/Refresh';
import { Search } from 'reicon-react/icons/Search';
import { Send2 } from 'reicon-react/icons/Send2';
import { Settings } from 'reicon-react/icons/Settings';
import { Share } from 'reicon-react/icons/Share';
import { ShieldCheck } from 'reicon-react/icons/ShieldCheck';
import { SidebarLeft } from 'reicon-react/icons/SidebarLeft';
import { SidebarRight } from 'reicon-react/icons/SidebarRight';
import { Sliders } from 'reicon-react/icons/Sliders';
import { Stop } from 'reicon-react/icons/Stop';
import { Sun } from 'reicon-react/icons/Sun';
import { Trash } from 'reicon-react/icons/Trash';
import { Upload } from 'reicon-react/icons/Upload';
import { User } from 'reicon-react/icons/User';
import { Users } from 'reicon-react/icons/Users';
import { X } from 'reicon-react/icons/X';

const ICON_MAP = {
  activity: Activity,
  alertCircle: AlertCircle,
  alertTriangle: AlertTriangle,
  angleDown: AngleDown,
  angleLeft: AngleLeft,
  angleRight: AngleRight,
  angleUp: AngleUp,
  arrowDown: ArrowDown,
  arrowLeft: ArrowLeft,
  arrowRight: ArrowRight,
  arrowUp: ArrowUp,
  bell: Bell,
  box: Box,
  branch: BranchUp,
  camera: Camera,
  chart: ChartBar,
  check: Check,
  clock: Clock,
  code: Code,
  command: Command,
  copy: Copy,
  cpu: Cpu,
  document: DocumentText,
  dollar: DollarCircle,
  download: Download,
  edit: Edit2,
  eye: Eye,
  file: File,
  flash: Flash,
  folder: Folder,
  folderOpen: FolderOpen,
  globe: Globe,
  home: Home,
  image: Image,
  info: InfoCircle,
  key: Key,
  layer: Layer,
  link: Link2,
  lock: Lock,
  magic: MagicStar,
  menu: Menu,
  message: MessageSquare,
  mic: Microphone,
  mobile: Mobile,
  moon: Moon,
  more: More,
  paperclip: Paperclip,
  pause: Pause,
  play: Play,
  plus: Plus,
  refresh: Refresh,
  search: Search,
  send: Send2,
  settings: Settings,
  share: Share,
  shield: ShieldCheck,
  sidebarLeft: SidebarLeft,
  sidebarRight: SidebarRight,
  sliders: Sliders,
  stop: Stop,
  sun: Sun,
  trash: Trash,
  upload: Upload,
  user: User,
  users: Users,
  x: X,
} as const satisfies Record<string, IconComponent>;

export type AppIconName = keyof typeof ICON_MAP;

export interface AppIconProps {
  name: AppIconName;
  className?: string;
  label?: string;
}

export function AppIcon({ name, className, label }: AppIconProps): React.ReactElement {
  const IconComp = ICON_MAP[name];
  return (
    <span
      className={className ? `reicon-frame ${className}` : 'reicon-frame'}
      aria-hidden={label ? undefined : true}
      aria-label={label}
    >
      <IconComp size={18} strokeWidth={1.5} weight="Outline" />
    </span>
  );
}
