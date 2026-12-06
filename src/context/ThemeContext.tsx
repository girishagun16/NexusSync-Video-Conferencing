import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { ThemePreference } from '../types';

interface ThemeContextValue {
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemePreference>('midnight-navy');

  const applyThemeClasses = useCallback((nextTheme: ThemePreference) => {
    const root = document.documentElement;
    if (nextTheme === 'light') {
      root.classList.remove('dark', 'theme-obsidian');
    } else if (nextTheme === 'obsidian') {
      root.classList.add('dark', 'theme-obsidian');
    } else {
      root.classList.add('dark');
      root.classList.remove('theme-obsidian');
    }
  }, []);

  useEffect(() => {
    applyThemeClasses(theme);
  }, [theme, applyThemeClasses]);

  const setTheme = useCallback((next: ThemePreference) => {
    setThemeState(next);
  }, []);

  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
};

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}
