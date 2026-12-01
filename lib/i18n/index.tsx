"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { translate, type AppMessage, type Locale } from "./messages";
import type { MessageKey } from "./en";

const KEY = "smart-scheduler-locale";
type I18n = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: MessageKey, params?: AppMessage["params"]) => string;
};
const I18nContext = createContext<I18n | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setCurrentLocale] = useState<Locale>("en");
  const [saveError, setSaveError] = useState(false);

  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(KEY); } catch { /* Browser language remains available. */ }
    const detected = navigator.language.toLowerCase().split("-")[0] === "el" ? "el" : "en";
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCurrentLocale(saved === "en" || saved === "el" ? saved : detected);
  }, []);

  useEffect(() => { document.documentElement.lang = locale; }, [locale]);

  function setLocale(next: Locale) {
    setCurrentLocale(next);
    try { localStorage.setItem(KEY, next); setSaveError(false); }
    catch { setSaveError(true); }
  }

  return <I18nContext.Provider value={{ locale, setLocale, t: (key, params) => translate(locale, key, params) }}>
    {saveError && <p role="alert">{translate(locale, "languageSaveFailed")}</p>}
    {children}
  </I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n requires LocaleProvider");
  return context;
}
