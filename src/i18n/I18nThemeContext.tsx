import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { Language, ThemeMode } from '../../shared/types';
import ar from './strings.ar.json';
import en from './strings.en.json';
import de from './strings.de.json';

export type StringKey = keyof typeof ar;

const DICTS: Record<Language, Record<StringKey, string>> = {
  ar,
  en: en as Record<StringKey, string>,
  de: de as Record<StringKey, string>,
};

interface I18nThemeContextValue {
  language: Language;
  dir: 'rtl' | 'ltr';
  theme: ThemeMode;
  resolvedTheme: 'dark' | 'light';
  setLanguage: (lang: Language) => void;
  setTheme: (theme: ThemeMode) => void;
  t: (key: StringKey, vars?: Record<string, string | number>) => string;
}

const I18nThemeContext = createContext<I18nThemeContextValue | null>(null);

export function I18nThemeProvider({
  initialLanguage = 'ar',
  initialTheme = 'dark',
  children,
}: {
  initialLanguage?: Language;
  initialTheme?: ThemeMode;
  children: React.ReactNode;
}) {
  const [language, setLanguageState] = useState<Language>(initialLanguage);
  const [theme, setThemeState] = useState<ThemeMode>(initialTheme);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)').matches : true
  );

  useEffect(() => {
    setLanguageState(initialLanguage);
  }, [initialLanguage]);

  useEffect(() => {
    setThemeState(initialTheme);
  }, [initialTheme]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const dir: 'rtl' | 'ltr' = language === 'ar' ? 'rtl' : 'ltr';
  const resolvedTheme: 'dark' | 'light' = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
  }, [language, dir]);

  useEffect(() => {
    if (resolvedTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [resolvedTheme]);

  const value = useMemo<I18nThemeContextValue>(() => {
    const dict = DICTS[language] ?? DICTS.ar;
    return {
      language,
      dir,
      theme,
      resolvedTheme,
      setLanguage: setLanguageState,
      setTheme: setThemeState,
      t: (key, vars) => {
        let str = dict[key] ?? DICTS.en[key] ?? String(key);
        if (vars) {
          for (const [k, v] of Object.entries(vars)) {
            str = str.replaceAll(`{${k}}`, String(v));
          }
        }
        return str;
      },
    };
  }, [language, dir, theme, resolvedTheme]);

  return <I18nThemeContext.Provider value={value}>{children}</I18nThemeContext.Provider>;
}

export function useI18n(): I18nThemeContextValue {
  const ctx = useContext(I18nThemeContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nThemeProvider');
  return ctx;
}
