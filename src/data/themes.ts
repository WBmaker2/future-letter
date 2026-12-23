import type { Theme } from '../domain/types';

export interface ThemeOption {
  value: Theme;
  name: string;
  description: string;
}

export const THEME_OPTIONS: readonly ThemeOption[] = [
  { value: 'classic', name: '크림', description: '차분한 크림색 편지지' },
  { value: 'starry', name: '별밤', description: '별이 뜬 깊은 밤 편지지' },
  { value: 'postbox', name: '우체통', description: '빨강·파랑 항공 우편 편지지' },
];

export function getThemeOption(theme: Theme): ThemeOption {
  return THEME_OPTIONS.find((option) => option.value === theme) ?? THEME_OPTIONS[0]!;
}
