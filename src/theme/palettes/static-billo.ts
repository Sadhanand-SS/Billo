import type { ThemeTokens } from '../tokens/types';

/**
 * Static token sets for the default Billo palette (Phase 1 contract).
 * Dynamic HCT generation replaces this in Phase 9 while preserving the exact ThemeTokens shape.
 */
export const BILLO_STATIC_TOKENS: { light: ThemeTokens; dark: ThemeTokens } = {
  light: {
    color: {
      primary: {
        main: '#4C3BCF',
        on: '#FFFFFF',
        container: '#E7E4FF',
        onContainer: '#181054',
        seed: '#5B4BDB',
      },
      secondary: {
        main: '#15845E',
        on: '#FFFFFF',
        container: '#CCF5E5',
        onContainer: '#053323',
        seed: '#1FA97A',
      },
      tertiary: {
        main: '#9E5B00',
        on: '#FFFFFF',
        container: '#FFE6C4',
        onContainer: '#361D00',
        seed: '#F2A541',
      },
      surface: {
        base: '#FAF8F4',
        sunken: '#F2EFE8',
        raised: '#FFFFFF',
        overlay: '#FFFFFF',
        inverse: '#2F2C27',
      },
      text: {
        primary: '#1C1A17',
        secondary: '#4A4458',
        disabled: 'rgba(28, 26, 23, 0.38)',
        inverse: '#FAF8F4',
      },
      border: {
        subtle: '#E8E3DA',
        default: '#D5CEC2',
        strong: '#787186',
      },
      action: {
        hover: 'rgba(76, 59, 207, 0.08)',
        pressed: 'rgba(76, 59, 207, 0.12)',
        selected: '#CCF5E5',
        disabled: 'rgba(28, 26, 23, 0.38)',
        disabledBg: 'rgba(28, 26, 23, 0.10)',
        focusRing: '#4C3BCF',
      },
      status: {
        success: {
          main: '#1B7A46',
          on: '#FFFFFF',
          container: '#D4F5E0',
          onContainer: '#062E18',
        },
        warning: {
          main: '#945600',
          on: '#FFFFFF',
          container: '#FFE7C2',
          onContainer: '#331C00',
        },
        error: {
          main: '#BA2D25',
          on: '#FFFFFF',
          container: '#FFDAD6',
          onContainer: '#410002',
        },
        info: {
          main: '#1D62A8',
          on: '#FFFFFF',
          container: '#D6E8FF',
          onContainer: '#001E3C',
        },
      },
      finance: {
        owed: '#1B7A46',
        owes: '#BA2D25',
        settled: '#4A4458',
      },
      chart: {
        series: ['#4C3BCF', '#15845E', '#D17A08', '#6B627D', '#8C8476', '#2B7A9E', '#B5477A', '#5F8D37'],
        grid: '#E8E3DA',
        axis: '#6B6478',
        tooltipBg: '#FFFFFF',
      },
      glass: {
        fill: 'rgba(255, 253, 250, 0.86)',
        border: 'rgba(255, 255, 255, 0.55)',
        highlight: 'rgba(255, 255, 255, 0.72)',
      },
      overlay: {
        scrim: 'rgba(20, 18, 28, 0.42)',
      },
    },
    effect: {
      glass: {
        blur: '16px',
      },
    },
    gradient: {
      background:
        'radial-gradient(circle at 12% 8%, rgba(231, 228, 255, 0.55), transparent 45%), radial-gradient(circle at 88% 14%, rgba(255, 230, 196, 0.45), transparent 40%), radial-gradient(circle at 75% 88%, rgba(204, 245, 229, 0.42), transparent 45%)',
      accent: 'linear-gradient(135deg, #4C3BCF 0%, #9E5B00 100%)',
    },
    shadow: {
      1: '0 1px 3px rgba(28, 26, 23, 0.08), 0 1px 2px rgba(28, 26, 23, 0.05)',
      2: '0 6px 18px rgba(28, 26, 23, 0.09), 0 2px 6px rgba(28, 26, 23, 0.05)',
      3: '0 16px 40px rgba(28, 26, 23, 0.14), 0 4px 12px rgba(28, 26, 23, 0.08)',
    },
    brand: {
      ink: '#1C1A17',
      paper: '#FAF8F4',
      accent: '#4C3BCF',
      surface: '#FFFFFF',
      border: '#DDD6CA',
      muted: '#575262',
    },
  },
  dark: {
    color: {
      primary: {
        main: '#C3BCFF',
        on: '#22177A',
        container: '#382BA8',
        onContainer: '#E7E4FF',
        seed: '#5B4BDB',
      },
      secondary: {
        main: '#70DBB1',
        on: '#003826',
        container: '#0D5C41',
        onContainer: '#CCF5E5',
        seed: '#1FA97A',
      },
      tertiary: {
        main: '#FFC16E',
        on: '#462600',
        container: '#6E3E00',
        onContainer: '#FFE6C4',
        seed: '#F2A541',
      },
      surface: {
        base: '#131217',
        sunken: '#0D0C10',
        raised: '#1D1B22',
        overlay: '#27242E',
        inverse: '#EAE6DF',
      },
      text: {
        primary: '#F0EDE8',
        secondary: '#CBC4D8',
        disabled: 'rgba(240, 237, 232, 0.38)',
        inverse: '#1C1A17',
      },
      border: {
        subtle: '#2C2834',
        default: '#3B3646',
        strong: '#8E869E',
      },
      action: {
        hover: 'rgba(195, 188, 255, 0.10)',
        pressed: 'rgba(195, 188, 255, 0.16)',
        selected: '#0D5C41',
        disabled: 'rgba(240, 237, 232, 0.38)',
        disabledBg: 'rgba(240, 237, 232, 0.12)',
        focusRing: '#C3BCFF',
      },
      status: {
        success: {
          main: '#7CE0A3',
          on: '#03391D',
          container: '#135732',
          onContainer: '#D4F5E0',
        },
        warning: {
          main: '#FFCA7A',
          on: '#452600',
          container: '#6A3E00',
          onContainer: '#FFE7C2',
        },
        error: {
          main: '#FFB4AB',
          on: '#690005',
          container: '#93000A',
          onContainer: '#FFDAD6',
        },
        info: {
          main: '#9ECAFF',
          on: '#00325B',
          container: '#0A4980',
          onContainer: '#D6E8FF',
        },
      },
      finance: {
        owed: '#7CE0A3',
        owes: '#FFB4AB',
        settled: '#CBC4D8',
      },
      chart: {
        series: ['#C3BCFF', '#70DBB1', '#FFC16E', '#B5ADC7', '#A59E94', '#7AC7E8', '#F29CC2', '#A8D47C'],
        grid: '#2C2834',
        axis: '#B4ACC2',
        tooltipBg: '#27242E',
      },
      glass: {
        fill: 'rgba(23, 21, 29, 0.86)',
        border: 'rgba(255, 255, 255, 0.10)',
        highlight: 'rgba(255, 255, 255, 0.14)',
      },
      overlay: {
        scrim: 'rgba(6, 5, 10, 0.65)',
      },
    },
    effect: {
      glass: {
        blur: '16px',
      },
    },
    gradient: {
      background:
        'radial-gradient(circle at 12% 8%, rgba(56, 43, 168, 0.25), transparent 45%), radial-gradient(circle at 88% 14%, rgba(110, 62, 0, 0.22), transparent 40%), radial-gradient(circle at 75% 88%, rgba(13, 92, 65, 0.20), transparent 45%)',
      accent: 'linear-gradient(135deg, #C3BCFF 0%, #FFC16E 100%)',
    },
    shadow: {
      1: '0 1px 3px rgba(0, 0, 0, 0.45)',
      2: '0 8px 24px rgba(0, 0, 0, 0.50)',
      3: '0 18px 44px rgba(0, 0, 0, 0.65)',
    },
    brand: {
      ink: '#F0EDE8',
      paper: '#131217',
      accent: '#C3BCFF',
      surface: '#1D1B22',
      border: '#34303D',
      muted: '#BDB6C9',
    },
  },
};
