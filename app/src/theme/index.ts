// Moss Nest tokens, copied from the Figma variables.
export const colors = {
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
};

// Inter is loaded in app/_layout.tsx. If it fails to load, RN falls back to the system font.
export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
};

// Figma uses line-height 1.45 everywhere.
export const lh = (size: number) => Math.round(size * 1.45);

export const space = { page: 24 };
