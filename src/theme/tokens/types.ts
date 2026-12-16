export type AccentRoleTokens = {
  main: string;
  on: string;
  container: string;
  onContainer: string;
  seed: string;
};

export type StatusRoleTokens = {
  main: string;
  on: string;
  container: string;
  onContainer: string;
};

export type ThemeTokens = {
  color: {
    primary: AccentRoleTokens;
    secondary: AccentRoleTokens;
    tertiary: AccentRoleTokens;
    surface: {
      base: string;
      sunken: string;
      raised: string;
      overlay: string;
      inverse: string;
    };
    text: {
      primary: string;
      secondary: string;
      disabled: string;
      inverse: string;
    };
    border: {
      subtle: string;
      default: string;
      strong: string;
    };
    action: {
      hover: string;
      pressed: string;
      selected: string;
      disabled: string;
      disabledBg: string;
      focusRing: string;
    };
    status: {
      success: StatusRoleTokens;
      warning: StatusRoleTokens;
      error: StatusRoleTokens;
      info: StatusRoleTokens;
    };
    finance: {
      owed: string;
      owes: string;
      settled: string;
    };
    chart: {
      series: readonly string[];
      grid: string;
      axis: string;
      tooltipBg: string;
    };
    glass: {
      fill: string;
      border: string;
      highlight: string;
    };
    overlay: {
      scrim: string;
    };
  };
  effect: {
    glass: {
      blur: string;
    };
  };
  gradient: {
    background: string;
    accent: string;
  };
  shadow: {
    1: string;
    2: string;
    3: string;
  };
  brand: {
    ink: string;
    paper: string;
    accent: string;
    surface: string;
    border: string;
    muted: string;
  };
};
