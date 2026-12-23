/**
 * Native languages Voxa explains in. Tier 1 = full native-language error library and reviewed
 * translations; tier 2 = AI explanations with reviewed UI; tier 3 = AI explanations only.
 */
export interface NativeLanguage {
  code: string; // BCP 47
  english: string;
  native: string;
  rtl: boolean;
  tier: 1 | 2 | 3;
}

export const NATIVE_LANGUAGES: readonly NativeLanguage[] = [
  { code: 'hi', english: 'Hindi', native: 'हिन्दी', rtl: false, tier: 1 },
  { code: 'pt-BR', english: 'Portuguese (Brazil)', native: 'Português', rtl: false, tier: 1 },
  { code: 'es', english: 'Spanish', native: 'Español', rtl: false, tier: 1 },
  { code: 'ar', english: 'Arabic', native: 'العربية', rtl: true, tier: 1 },
  { code: 'id', english: 'Indonesian', native: 'Bahasa Indonesia', rtl: false, tier: 1 },
  { code: 'ja', english: 'Japanese', native: '日本語', rtl: false, tier: 1 },
  { code: 'bn', english: 'Bengali', native: 'বাংলা', rtl: false, tier: 2 },
  { code: 'ta', english: 'Tamil', native: 'தமிழ்', rtl: false, tier: 2 },
  { code: 'te', english: 'Telugu', native: 'తెలుగు', rtl: false, tier: 2 },
  { code: 'mr', english: 'Marathi', native: 'मराठी', rtl: false, tier: 2 },
  { code: 'tr', english: 'Turkish', native: 'Türkçe', rtl: false, tier: 2 },
  { code: 'vi', english: 'Vietnamese', native: 'Tiếng Việt', rtl: false, tier: 2 },
  { code: 'ko', english: 'Korean', native: '한국어', rtl: false, tier: 2 },
  { code: 'zh-Hans', english: 'Chinese (Simplified)', native: '简体中文', rtl: false, tier: 2 },
  { code: 'fr', english: 'French', native: 'Français', rtl: false, tier: 2 },
  { code: 'de', english: 'German', native: 'Deutsch', rtl: false, tier: 2 },
  { code: 'ur', english: 'Urdu', native: 'اردو', rtl: true, tier: 2 },
  { code: 'fa', english: 'Persian', native: 'فارسی', rtl: true, tier: 3 },
  { code: 'th', english: 'Thai', native: 'ไทย', rtl: false, tier: 3 },
  { code: 'ru', english: 'Russian', native: 'Русский', rtl: false, tier: 3 },
];

export const NATIVE_LANGUAGE_CODES = NATIVE_LANGUAGES.map((l) => l.code) as [string, ...string[]];

export function findLanguage(code: string): NativeLanguage | undefined {
  return NATIVE_LANGUAGES.find((l) => l.code === code);
}
