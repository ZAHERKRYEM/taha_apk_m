import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type ThemeMode = 'light' | 'dark';
export type ThemePalette = 'brown' | 'navy' | 'green' | 'purple';

export const THEME_STORAGE_KEY = 'taha-theme';
export const PALETTE_STORAGE_KEY = 'taha-palette';

export interface PaletteMeta {
  id: ThemePalette;
  label: string;
  description: string;
  lightBg: string;
  darkBg: string;
  preview: {
    bg: string;
    navy: string;
    primary: string;
    forest: string;
  };
}

// نفس اللوحات الأربع المعتمدة في الموقع الأساس (Yamen2sh/taha_)
export const THEME_PALETTES: PaletteMeta[] = [
  {
    id: 'brown',
    label: 'بني',
    description: 'دافئ وكلاسيكي',
    lightBg: '#FAF7F2',
    darkBg: '#1E1916',
    preview: {
      bg: '#FAF7F2',
      navy: '#56371F',
      primary: '#A57240',
      forest: '#704A2C',
    },
  },
  {
    id: 'navy',
    label: 'كحلي',
    description: 'وقور ومتوازن',
    lightBg: '#F3EADB',
    darkBg: '#151B24',
    preview: {
      bg: '#F3EADB',
      navy: '#1B2A47',
      primary: '#B17F4A',
      forest: '#1F4D3A',
    },
  },
  {
    id: 'green',
    label: 'أخضر داكن',
    description: 'هادئ وواضح',
    lightBg: '#F1F5ED',
    darkBg: '#151E19',
    preview: {
      bg: '#F1F5ED',
      navy: '#153E30',
      primary: '#56805B',
      forest: '#21523C',
    },
  },
  {
    id: 'purple',
    label: 'نهدي',
    description: 'أنيق ومريح',
    lightBg: '#F7F1F8',
    darkBg: '#1D1822',
    preview: {
      bg: '#F7F1F8',
      navy: '#402A52',
      primary: '#8D659B',
      forest: '#603E70',
    },
  },
];

const VALID_PALETTES = new Set<string>(THEME_PALETTES.map((p) => p.id));

export function isValidPalette(value: unknown): value is ThemePalette {
  return typeof value === 'string' && VALID_PALETTES.has(value);
}

export function isValidThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark';
}

export function getThemeBgColor(palette: ThemePalette, mode: ThemeMode): string {
  const meta = THEME_PALETTES.find((p) => p.id === palette) ?? THEME_PALETTES[0];
  return mode === 'dark' ? meta.darkBg : meta.lightBg;
}

interface NativeThemeBridge {
  setSystemBars?: (bgHex: string, isLight: boolean) => void;
}

export function applyThemeToDom(palette: ThemePalette, mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-palette', palette);
  root.setAttribute('data-theme', mode);

  const bg = getThemeBgColor(palette, mode);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', bg);

  const bridge = (window as unknown as { TahaTheme?: NativeThemeBridge }).TahaTheme;
  try {
    bridge?.setSystemBars?.(bg, mode === 'light');
  } catch {
    // ignore native bridge errors
  }
}

function readStoredMode(): ThemeMode {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isValidThemeMode(raw)) return raw;
  } catch {
    // ignore
  }
  return 'light';
}

function readStoredPalette(): ThemePalette {
  try {
    const raw = window.localStorage.getItem(PALETTE_STORAGE_KEY);
    if (isValidPalette(raw)) return raw;
  } catch {
    // ignore
  }
  return 'brown';
}

interface ThemeContextValue {
  mode: ThemeMode;
  palette: ThemePalette;
  isDark: boolean;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
  setPalette: (palette: ThemePalette) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setModeState] = useState<ThemeMode>(readStoredMode);
  const [palette, setPaletteState] = useState<ThemePalette>(readStoredPalette);

  useEffect(() => {
    applyThemeToDom(palette, mode);
  }, [palette, mode]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY && isValidThemeMode(e.newValue)) {
        setModeState(e.newValue);
      } else if (e.key === PALETTE_STORAGE_KEY && isValidPalette(e.newValue)) {
        setPaletteState(e.newValue);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const toggleMode = useCallback(() => {
    setModeState((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const setPalette = useCallback((next: ThemePalette) => {
    setPaletteState(next);
    try {
      window.localStorage.setItem(PALETTE_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      palette,
      isDark: mode === 'dark',
      setMode,
      toggleMode,
      setPalette,
    }),
    [mode, palette, setMode, toggleMode, setPalette],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
