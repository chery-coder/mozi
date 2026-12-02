/**
 * 移动端极简设计系统令牌（与桌面端完全一致）：
 *   - 90% 中性黑白灰 (#FFFFFF / #F5F5F7 / #181818 / #6A6A6A)
 *   - 10% 单一强调色 (#0071E3)
 *   - 全局 Geist 字体；标题 18px (600/700)，正文 16px / 14px (400/500)
 *   - 所有间距严格为 4px 整数倍；圆角取值 8px–40px
 */
import { Platform } from 'react-native';

export const colors = {
  canvas: '#ffffff',
  surface: '#f5f5f7',
  surfaceHover: '#ebebef',
  surfaceActive: '#e4e4e9',
  text: '#181818',
  textSecondary: '#6a6a6a',
  accent: '#0071e3',
  accentSoft: 'rgba(0, 113, 227, 0.10)',
  onAccent: '#ffffff',
  borderSubtle: 'rgba(24, 24, 24, 0.08)',
} as const;

export const fonts = {
  sans: Platform.select({
    web: "'Geist', -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif",
    default: 'Geist',
  }),
  mono: Platform.select({
    web: "'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
    default: 'Geist Mono',
  }),
} as const;

export const spacing = {
  s4: 4,
  s8: 8,
  s12: 12,
  s16: 16,
  s20: 20,
  s24: 24,
  s32: 32,
  s40: 40,
  s48: 48,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  modal: 32,
  pill: 40,
} as const;
