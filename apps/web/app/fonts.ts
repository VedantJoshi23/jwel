import localFont from 'next/font/local';

// The font files live in assets/fonts, so a build never depends on Google Fonts.
// They are Google's own latin and latin-ext subsets, under the SIL Open Font
// License (assets/fonts/OFL-*.txt).
//
// Each family is two fonts because the rupee sign (U+20B9) is only in the
// latin-ext subset. tailwind.config.ts lists the `-ext` variable first: its
// unicode-range keeps it to its own characters, and everything else falls
// through to the latin font, which carries the size-matched fallback.
//
// To swap fonts for a white-label: replace the files and the entries below.
// next/font reads these calls at build time, so every value must be a literal.

const displayExt = localFont({
  src: '../assets/fonts/marcellus-latin-ext.woff2',
  variable: '--font-display-ext',
  weight: '400',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
});

const display = localFont({
  src: '../assets/fonts/marcellus-latin.woff2',
  variable: '--font-display',
  weight: '400',
  display: 'swap',
  adjustFontFallback: 'Times New Roman',
});

const sansExt = localFont({
  src: '../assets/fonts/karla-latin-ext.woff2',
  variable: '--font-sans-ext',
  weight: '300 600',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
});

const sans = localFont({
  src: '../assets/fonts/karla-latin.woff2',
  variable: '--font-sans',
  weight: '300 600',
  display: 'swap',
});

const monoExt = localFont({
  src: [
    { path: '../assets/fonts/ibm-plex-mono-500-latin-ext.woff2', weight: '500' },
    { path: '../assets/fonts/ibm-plex-mono-600-latin-ext.woff2', weight: '600' },
  ],
  variable: '--font-mono-ext',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
});

const mono = localFont({
  src: [
    { path: '../assets/fonts/ibm-plex-mono-500-latin.woff2', weight: '500' },
    { path: '../assets/fonts/ibm-plex-mono-600-latin.woff2', weight: '600' },
  ],
  variable: '--font-mono',
  display: 'swap',
});

export const fontVariables = [display, displayExt, sans, sansExt, mono, monoExt]
  .map((font) => font.variable)
  .join(' ');
