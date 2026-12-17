// Themes: 5 palettes (Moss Nest default, Twig & Rose, Lily Pond, Fig Jam, Terracotta Sun), each light + dark.
//
// Moss Nest's tokens are copied from the Figma variables ("Moss Nest" and "Moss Nest · Dark"). The other four
// themes give 4 colours each (background, text, primary, accent; from the theme images); the rest of their
// tokens are mixed from those 4 the same way Moss Nest's are (cards = background tint, borders and secondary
// text = text faded toward the background, chips = accent tint, halo = primary tint).
//
// Screens read colours with useTheme() and build styles with makeStyles(), so a theme change repaints
// everything. Which theme and mode is in Settings (lib/settings.ts); 'system' follows the phone.
import { StyleSheet, useColorScheme } from 'react-native';
import { useSettings } from '@/lib/settings';

export type Colors = {
  dark: boolean;
  background: string;
  card: string;
  border: string;
  muted: string;
  secondary: string;
  text: string;
  halo: string;
  chip: string;
  primary: string;
  accent: string;
  /** Text and icons on a primary-coloured fill (the record button). Dark in dark mode. */
  inverse: string;
  /** Errors and delete. Its own colour, never the primary. */
  danger: string;
  /** Dims the screen behind a sheet or dialog. */
  scrim: string;
  /** Dims the screen around the lit control during the first-time tours (darker than scrim). */
  spotlight: string;
  /** Tint for the nest logo. */
  logo: string;
};

export type ThemeName = 'moss' | 'twig' | 'lily' | 'fig' | 'terracotta';
export type Appearance = 'system' | 'light' | 'dark';

export const THEME_NAMES: { id: ThemeName; name: string }[] = [
  { id: 'moss', name: 'Moss Nest' },
  { id: 'twig', name: 'Twig & Rose' },
  { id: 'lily', name: 'Lily Pond' },
  { id: 'fig', name: 'Fig Jam' },
  { id: 'terracotta', name: 'Terracotta Sun' },
];

// ---- colour mixing ----
const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** a → b by t (0 = a, 1 = b). */
function mix(a: string, b: string, t: number): string {
  const [x, y] = [hex(a), hex(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('').toUpperCase();
}
function rgba(c: string, alpha: number) {
  const [r, g, b] = hex(c);
  return `rgba(${r},${g},${b},${alpha})`;
}

type Base = { background: string; text: string; primary: string; accent: string; danger?: string };

function derive(b: Base, dark: boolean): Colors {
  return {
    dark,
    background: b.background,
    card: dark ? mix(b.background, b.text, 0.06) : mix(b.background, '#FFFFFF', 0.55),
    border: mix(b.background, b.text, dark ? 0.17 : 0.14),
    muted: mix(b.background, b.text, dark ? 0.1 : 0.07),
    secondary: mix(b.text, b.background, dark ? 0.35 : 0.33),
    text: b.text,
    halo: dark ? mix(b.background, b.text, 0.09) : mix(b.background, b.primary, 0.12),
    chip: mix(b.background, b.accent, dark ? 0.17 : 0.14),
    primary: b.primary,
    accent: b.accent,
    inverse: b.background,
    danger: b.danger ?? (dark ? '#F2B8B5' : '#B3261E'),
    scrim: dark ? 'rgba(0,0,0,0.6)' : rgba(b.text, 0.35),
    spotlight: dark ? 'rgba(0,0,0,0.72)' : rgba(b.text, 0.66),
    logo: dark ? b.primary : b.text,
  };
}

export const THEMES: Record<ThemeName, { light: Colors; dark: Colors }> = {
  moss: {
    light: {
      dark: false,
      background: '#F4EFE6',
      card: '#FBF9F5',
      border: '#D8D6CE',
      muted: '#E6E3DA',
      secondary: '#707464',
      text: '#2E3524',
      halo: '#DFE1D1',
      chip: '#EDE2D4',
      primary: '#5E6B3C',
      accent: '#A57A4F',
      inverse: '#F4EFE6',
      danger: '#B3261E',
      scrim: 'rgba(46,53,36,0.35)',
      spotlight: 'rgba(46,53,36,0.66)',
      logo: '#2E3524',
    },
    dark: {
      dark: true,
      background: '#1C2117',
      card: '#252B20',
      border: '#3A4232',
      muted: '#2E3528',
      secondary: '#A3A898',
      text: '#EDE6D8',
      halo: '#2E3528',
      chip: '#3A3428',
      primary: '#A9B57E',
      accent: '#D8AE83',
      inverse: '#1C2117',
      danger: '#F2B8B5',
      scrim: 'rgba(0,0,0,0.6)',
      spotlight: 'rgba(0,0,0,0.72)',
      logo: '#A9B57E',
    },
  },
  twig: {
    light: derive({ background: '#FBF2EC', text: '#3F4630', primary: '#636F4B', accent: '#B9737A' }, false),
    dark: derive({ background: '#1E2019', text: '#F1E6DE', primary: '#B4BE98', accent: '#DDA3A8' }, true),
  },
  lily: {
    light: derive({ background: '#F2F5EC', text: '#22331C', primary: '#46646F', accent: '#6F7E2A' }, false),
    dark: derive({ background: '#131A1C', text: '#E7EEE3', primary: '#91B6C2', accent: '#C4D46C' }, true),
  },
  fig: {
    light: derive({ background: '#F7F0EA', text: '#2B1E27', primary: '#6B3A5B', accent: '#C9773A' }, false),
    dark: derive({ background: '#1F1720', text: '#F1E6EC', primary: '#D3A3C4', accent: '#F0A868' }, true),
  },
  // Its primary is a brick red, so errors get a crimson of their own (the theme's own advice).
  terracotta: {
    light: derive({ background: '#FAF3EA', text: '#2F2420', primary: '#B5523B', accent: '#D9A13B', danger: '#8E1B3B' }, false),
    dark: derive({ background: '#221A17', text: '#F3E9DF', primary: '#E58A6F', accent: '#E9BE5C', danger: '#FFB1C3' }, true),
  },
};

export function resolveColors(theme: ThemeName, appearance: Appearance, phoneScheme: string | null | undefined): Colors {
  const dark = appearance === 'system' ? phoneScheme === 'dark' : appearance === 'dark';
  return (THEMES[theme] ?? THEMES.moss)[dark ? 'dark' : 'light'];
}

/** The current palette (theme + light/dark). Re-renders when either changes. */
export function useTheme(): Colors {
  const { theme, appearance } = useSettings();
  const scheme = useColorScheme();
  return resolveColors(theme, appearance, scheme);
}

/**
 * Styles that use theme colours. Write `const useSt = makeStyles((c) => ({ ... }))` at module level and
 * `const st = useSt()` inside the component. One StyleSheet per palette, made once and cached.
 */
type StyleInput = Parameters<typeof StyleSheet.create>[0];

export function makeStyles<S extends StyleInput>(build: (c: Colors) => S & StyleInput): () => Readonly<S> {
  const cache = new Map<Colors, Readonly<S>>();
  return function useStyles() {
    const c = useTheme();
    const hit = cache.get(c);
    if (hit) return hit;
    const st = StyleSheet.create(build(c));
    cache.set(c, st);
    return st;
  };
}

// Inter is loaded in app/_layout.tsx. If it fails to load, RN falls back to the system font.
export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
};

// Figma uses line-height 1.45 everywhere.
export const lh = (size: number) => Math.round(size * 1.45);

export const space = { page: 24 };
