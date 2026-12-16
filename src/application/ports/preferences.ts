export type ThemeModeValue = 'LIGHT' | 'DARK' | 'SYSTEM';

export type UserPreferenceRecord = {
  userId: string;
  themeMode: ThemeModeValue;
  activePaletteRef: string;
};

export interface UserPreferencePort {
  getOrDefault(userId: string): Promise<UserPreferenceRecord>;
  setThemeMode(userId: string, themeMode: ThemeModeValue): Promise<void>;
  setActivePaletteRef(userId: string, activePaletteRef: string): Promise<void>;
}
