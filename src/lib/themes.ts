import { clearVencordThemeFromDocument } from './vencordThemes.ts';

export interface ColorTheme {
  id: string;
  name: string;
  mode: 'dark' | 'light';
  swatch: string;
  vars: {
    rail: string;
    sidebar: string;
    bg: string;
    panel: string;
    input: string;
    border: string;
    text: string;
    muted: string;
    accent: string;
    accentSoft: string;
    hover: string;
    gradient?: string;
  };
}

export const COLOR_THEMES: ColorTheme[] = [
  {
    id: 'midnight',
    name: 'Hilo Oscuro',
    mode: 'dark',
    swatch: 'linear-gradient(135deg, #1E1F22 0%, #313338 60%, #14B8A6 100%)',
    vars: {
      rail: '#1E1F22',
      sidebar: '#2B2D31',
      bg: '#313338',
      panel: '#232428',
      input: '#383A40',
      border: '#1E1F22',
      text: '#F2F3F5',
      muted: '#949BA4',
      accent: '#14B8A6',
      accentSoft: 'rgba(20,184,166,0.18)',
      hover: '#35373C',
    },
  },
  {
    id: 'classic-light',
    name: 'Claro',
    mode: 'light',
    swatch: 'linear-gradient(135deg, #FFFFFF 0%, #EEF2F6 100%)',
    vars: {
      rail: '#E3E5E8',
      sidebar: '#F2F3F5',
      bg: '#FFFFFF',
      panel: '#F8F9FB',
      input: '#EBEDEF',
      border: '#E5E7EB',
      text: '#111827',
      muted: '#6B7280',
      accent: '#0F766E',
      accentSoft: 'rgba(15,118,110,0.12)',
      hover: '#E8EAED',
    },
  },
  {
    id: 'mint-air',
    name: 'Menta Fresca',
    mode: 'light',
    swatch: 'linear-gradient(135deg, #D1FAE5 0%, #99F6E4 100%)',
    vars: {
      rail: '#B8E8D8',
      sidebar: '#D9F5EB',
      bg: '#EFFBF6',
      panel: '#DDF6EC',
      input: '#FFFFFF',
      border: '#B5E4D3',
      text: '#0F2E27',
      muted: '#3F6A5F',
      accent: '#0D9488',
      accentSoft: 'rgba(13,148,136,0.15)',
      hover: '#C8EEDF',
      gradient: 'linear-gradient(160deg, #E2FAF0 0%, #CCFBF1 55%, #D9F99D 100%)',
    },
  },
  {
    id: 'peach-sun',
    name: 'Durazno Solar',
    mode: 'light',
    swatch: 'linear-gradient(135deg, #FDE68A 0%, #FDBA74 100%)',
    vars: {
      rail: '#F7D2A8',
      sidebar: '#FDE8CE',
      bg: '#FFF6EA',
      panel: '#FCE6CB',
      input: '#FFFFFF',
      border: '#F3D1AA',
      text: '#3B2314',
      muted: '#7C5338',
      accent: '#EA580C',
      accentSoft: 'rgba(234,88,12,0.14)',
      hover: '#FADCB8',
      gradient: 'linear-gradient(160deg, #FEF3C7 0%, #FFEDD5 55%, #FECACA 100%)',
    },
  },
  {
    id: 'lavender-sky',
    name: 'Lavanda Cielo',
    mode: 'light',
    swatch: 'linear-gradient(135deg, #DDD6FE 0%, #BFDBFE 100%)',
    vars: {
      rail: '#CCD5F3',
      sidebar: '#E1E6FA',
      bg: '#F2F4FE',
      panel: '#E3E7F9',
      input: '#FFFFFF',
      border: '#CBD2F0',
      text: '#1E2142',
      muted: '#575D8A',
      accent: '#6366F1',
      accentSoft: 'rgba(99,102,241,0.14)',
      hover: '#D6DCF7',
      gradient: 'linear-gradient(160deg, #EDE9FE 0%, #DBEAFE 60%, #E0E7FF 100%)',
    },
  },
  {
    id: 'cotton-rose',
    name: 'Rosa Algodón',
    mode: 'light',
    swatch: 'linear-gradient(135deg, #FBCFE8 0%, #E9D5FF 100%)',
    vars: {
      rail: '#F3CEE4',
      sidebar: '#FAE2F0',
      bg: '#FFF2F8',
      panel: '#F8DFEE',
      input: '#FFFFFF',
      border: '#F1C6DE',
      text: '#3B162C',
      muted: '#7D4B6A',
      accent: '#DB2777',
      accentSoft: 'rgba(219,39,119,0.14)',
      hover: '#F6D3E7',
      gradient: 'linear-gradient(160deg, #FCE7F3 0%, #F3E8FF 55%, #E0F2FE 100%)',
    },
  },
  {
    id: 'cream-pastel',
    name: 'Crema Vainilla',
    mode: 'light',
    swatch: 'linear-gradient(135deg, #FEF9C3 0%, #E7E5E4 100%)',
    vars: {
      rail: '#EAE5CE',
      sidebar: '#F4F0DE',
      bg: '#FCF9EE',
      panel: '#F1ECE0',
      input: '#FFFFFF',
      border: '#E4DEC8',
      text: '#2F2A1F',
      muted: '#6E6652',
      accent: '#CA8A04',
      accentSoft: 'rgba(202,138,4,0.15)',
      hover: '#ECE6D2',
      gradient: 'linear-gradient(160deg, #FEFCE8 0%, #F5F5F4 60%, #FFEDD5 100%)',
    },
  },
  {
    id: 'arctic-breeze',
    name: 'Brisa Ártica',
    mode: 'light',
    swatch: 'linear-gradient(135deg, #BAE6FD 0%, #ECFDF5 100%)',
    vars: {
      rail: '#C1E4F2',
      sidebar: '#DCF2FA',
      bg: '#F0FAFE',
      panel: '#D9EFF7',
      input: '#FFFFFF',
      border: '#BAE0ED',
      text: '#0E2D3A',
      muted: '#3B6678',
      accent: '#0284C7',
      accentSoft: 'rgba(2,132,199,0.14)',
      hover: '#CAE8F4',
      gradient: 'linear-gradient(160deg, #E0F2FE 0%, #ECFDF5 65%, #CFFAFE 100%)',
    },
  },
  {
    id: 'violet-sunset',
    name: 'Ocaso Violeta',
    mode: 'dark',
    swatch: 'linear-gradient(135deg, #4C1D95 0%, #C2410C 100%)',
    vars: {
      rail: '#1E1130',
      sidebar: '#2D1A3B',
      bg: '#341E3E',
      panel: '#241432',
      input: '#44284E',
      border: '#3F234A',
      text: '#FDF2F8',
      muted: '#CBA8D4',
      accent: '#FB923C',
      accentSoft: 'rgba(251,146,60,0.2)',
      hover: '#3E2549',
      gradient: 'linear-gradient(145deg, #2E1065 0%, #581C87 45%, #9A3412 100%)',
    },
  },
  {
    id: 'neon-prism',
    name: 'Prisma Neón',
    mode: 'dark',
    swatch: 'linear-gradient(135deg, #7C3AED 0%, #EC4899 50%, #06B6D4 100%)',
    vars: {
      rail: '#130E24',
      sidebar: '#1E1638',
      bg: '#231A40',
      panel: '#18112E',
      input: '#2E2252',
      border: '#34265E',
      text: '#F5F3FF',
      muted: '#B5A8E0',
      accent: '#F472B6',
      accentSoft: 'rgba(244,114,182,0.2)',
      hover: '#2B204D',
      gradient: 'linear-gradient(135deg, #2E1065 0%, #831843 52%, #155E75 100%)',
    },
  },
  {
    id: 'crimson-night',
    name: 'Carmesí Oscuro',
    mode: 'dark',
    swatch: 'linear-gradient(135deg, #7F1D1D 0%, #09090B 100%)',
    vars: {
      rail: '#140809',
      sidebar: '#220E10',
      bg: '#2A1214',
      panel: '#1B0A0C',
      input: '#38191C',
      border: '#3B181B',
      text: '#FEF2F2',
      muted: '#CFA2A5',
      accent: '#F87171',
      accentSoft: 'rgba(248,113,113,0.2)',
      hover: '#341619',
      gradient: 'linear-gradient(150deg, #450A0A 0%, #1F090A 60%, #09090B 100%)',
    },
  },
  {
    id: 'deep-indigo',
    name: 'Medianoche Índigo',
    mode: 'dark',
    swatch: 'linear-gradient(135deg, #312E81 0%, #0F172A 100%)',
    vars: {
      rail: '#0F1228',
      sidebar: '#171C3B',
      bg: '#1D2348',
      panel: '#131730',
      input: '#252D5A',
      border: '#28305E',
      text: '#EEF2FF',
      muted: '#A3AED9',
      accent: '#818CF8',
      accentSoft: 'rgba(129,140,248,0.22)',
      hover: '#222A55',
      gradient: 'linear-gradient(150deg, #1E1B4B 0%, #172554 55%, #0F172A 100%)',
    },
  },
  {
    id: 'forest-dark',
    name: 'Bosque Nocturno',
    mode: 'dark',
    swatch: 'linear-gradient(135deg, #14532D 0%, #1C1917 100%)',
    vars: {
      rail: '#0F1A14',
      sidebar: '#17271E',
      bg: '#1E3026',
      panel: '#132019',
      input: '#263C30',
      border: '#253A2E',
      text: '#ECFDF5',
      muted: '#9AB8A6',
      accent: '#4ADE80',
      accentSoft: 'rgba(74,222,128,0.18)',
      hover: '#22362B',
      gradient: 'linear-gradient(150deg, #052E16 0%, #14532D 50%, #1C1917 100%)',
    },
  },
  {
    id: 'ocean-aurora',
    name: 'Aurora Boreal',
    mode: 'dark',
    swatch: 'linear-gradient(135deg, #0D9488 0%, #7E22CE 100%)',
    vars: {
      rail: '#0D2129',
      sidebar: '#142E38',
      bg: '#1A3442',
      panel: '#112630',
      input: '#224152',
      border: '#214050',
      text: '#ECFEFF',
      muted: '#9CC7D4',
      accent: '#2DD4BF',
      accentSoft: 'rgba(45,212,191,0.2)',
      hover: '#1F3D4D',
      gradient: 'linear-gradient(145deg, #134E4A 0%, #1E3A5F 50%, #4C1D95 100%)',
    },
  },
  {
    id: 'grape-cosmic',
    name: 'Uva Cósmica',
    mode: 'dark',
    swatch: 'linear-gradient(135deg, #BE185D 0%, #CA8A04 100%)',
    vars: {
      rail: '#240E21',
      sidebar: '#34162F',
      bg: '#3D1B35',
      panel: '#2A1126',
      input: '#4C2341',
      border: '#48203D',
      text: '#FDF2F8',
      muted: '#D4A5C2',
      accent: '#FACC15',
      accentSoft: 'rgba(250,204,21,0.18)',
      hover: '#46203C',
      gradient: 'linear-gradient(145deg, #500724 0%, #701A75 50%, #713F12 100%)',
    },
  },
  {
    id: 'espresso',
    name: 'Café Espresso',
    mode: 'dark',
    swatch: 'linear-gradient(135deg, #78350F 0%, #292524 100%)',
    vars: {
      rail: '#1B1410',
      sidebar: '#281E18',
      bg: '#30241D',
      panel: '#211813',
      input: '#3D2E25',
      border: '#3B2C23',
      text: '#FEF3C7',
      muted: '#C7AE98',
      accent: '#F59E0B',
      accentSoft: 'rgba(245,158,11,0.2)',
      hover: '#372A22',
      gradient: 'linear-gradient(150deg, #451A03 0%, #292524 65%, #1C1917 100%)',
    },
  },
  {
    id: 'slate-mist',
    name: 'Niebla Pizarra',
    mode: 'dark',
    swatch: 'linear-gradient(135deg, #334155 0%, #64748B 100%)',
    vars: {
      rail: '#1E2530',
      sidebar: '#293241',
      bg: '#313B4C',
      panel: '#232B38',
      input: '#3C485C',
      border: '#3A4659',
      text: '#F1F5F9',
      muted: '#AAB8CA',
      accent: '#38BDF8',
      accentSoft: 'rgba(56,189,248,0.18)',
      hover: '#384356',
      gradient: 'linear-gradient(150deg, #1E293B 0%, #334155 60%, #475569 100%)',
    },
  },
  {
    id: 'deep-emerald',
    name: 'Esmeralda',
    mode: 'dark',
    swatch: 'linear-gradient(135deg, #047857 0%, #022C22 100%)',
    vars: {
      rail: '#07211B',
      sidebar: '#0B2E26',
      bg: '#0F382E',
      panel: '#08261F',
      input: '#15473B',
      border: '#134236',
      text: '#ECFDF5',
      muted: '#8CC5B5',
      accent: '#34D399',
      accentSoft: 'rgba(52,211,153,0.2)',
      hover: '#134236',
      gradient: 'linear-gradient(150deg, #022C22 0%, #064E3B 55%, #0F766E 100%)',
    },
  },
  {
    id: 'cobalt-night',
    name: 'Azul Cobalto',
    mode: 'dark',
    swatch: 'linear-gradient(135deg, #1D4ED8 0%, #1E1B4B 100%)',
    vars: {
      rail: '#0D1333',
      sidebar: '#141D4A',
      bg: '#192459',
      panel: '#10183D',
      input: '#22306E',
      border: '#202E6B',
      text: '#EFF6FF',
      muted: '#9CB2E6',
      accent: '#60A5FA',
      accentSoft: 'rgba(96,165,250,0.22)',
      hover: '#1E2A66',
      gradient: 'linear-gradient(150deg, #172554 0%, #1D4ED8 65%, #312E81 100%)',
    },
  },
];

export const DEFAULT_THEME_ID = 'midnight';

export function getThemeById(id: string | null | undefined): ColorTheme {
  return COLOR_THEMES.find((t) => t.id === id) ?? COLOR_THEMES[0]!;
}

export function applyThemeToDocument(theme: ColorTheme): void {
  clearVencordThemeFromDocument();
  const root = document.documentElement;
  if (theme.mode === 'dark') root.classList.add('dark');
  else root.classList.remove('dark');

  root.style.setProperty('--hilo-rail', theme.vars.rail);
  root.style.setProperty('--hilo-sidebar', theme.vars.sidebar);
  root.style.setProperty('--hilo-bg', theme.vars.bg);
  root.style.setProperty('--hilo-panel', theme.vars.panel);
  root.style.setProperty('--hilo-input', theme.vars.input);
  root.style.setProperty('--hilo-border', theme.vars.border);
  root.style.setProperty('--hilo-text', theme.vars.text);
  root.style.setProperty('--hilo-muted', theme.vars.muted);
  root.style.setProperty('--hilo-accent', theme.vars.accent);
  root.style.setProperty('--hilo-accent-soft', theme.vars.accentSoft);
  root.style.setProperty('--hilo-hover', theme.vars.hover);
  root.style.setProperty('--hilo-gradient', theme.vars.gradient || theme.vars.bg);
}
