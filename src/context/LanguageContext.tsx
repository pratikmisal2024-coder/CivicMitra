import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { BN } from '../i18n/locales/bn';
import { EN } from '../i18n/locales/en';
import { ES } from '../i18n/locales/es';
import { FR } from '../i18n/locales/fr';
import { GU } from '../i18n/locales/gu';
import { HI } from '../i18n/locales/hi';
import { KN } from '../i18n/locales/kn';
import { ML } from '../i18n/locales/ml';
import { MR } from '../i18n/locales/mr';
import { PA } from '../i18n/locales/pa';
import { TA } from '../i18n/locales/ta';
import { TE } from '../i18n/locales/te';
import { UR } from '../i18n/locales/ur';
import {
  LanguageCode,
  LanguageOption,
  SUPPORTED_LANGUAGES,
  TranslationDict,
  TranslationKey,
} from '../i18n/types';
import { ComplaintStatus, IssueCategory, PriorityLevel } from '../types/civic';

export { SUPPORTED_LANGUAGES };
export type { LanguageCode, LanguageOption, TranslationKey };

const TRANSLATIONS: Record<LanguageCode, TranslationDict> = {
  en: EN,
  mr: MR,
  hi: HI,
  gu: GU,
  ta: TA,
  te: TE,
  kn: KN,
  bn: BN,
  pa: PA,
  ml: ML,
  ur: UR,
  es: ES,
  fr: FR,
};

const STORAGE_KEY = 'civicmitra_lang_v1';

interface LanguageContextValue {
  language: LanguageCode;
  setLanguage: (code: LanguageCode) => void;
  t: (key: TranslationKey) => string;
  tStatus: (status: ComplaintStatus) => string;
  tPriority: (priority: PriorityLevel) => string;
  tCategory: (category: IssueCategory) => string;
  tDepartment: (dept: string) => string;
  languages: readonly LanguageOption[];
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function loadInitialLanguage(): LanguageCode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY) as LanguageCode | null;
    if (saved && SUPPORTED_LANGUAGES.some((l) => l.code === saved)) {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<LanguageCode>(loadInitialLanguage);

  const setLanguage = useCallback((code: LanguageCode) => {
    setLanguageState(code);
    try {
      localStorage.setItem(STORAGE_KEY, code);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    const meta = SUPPORTED_LANGUAGES.find((l) => l.code === language) ?? SUPPORTED_LANGUAGES[0];
    document.documentElement.lang = meta.code;
    document.documentElement.dir = meta.dir;
  }, [language]);

  const t = useCallback(
    (key: TranslationKey): string => {
      return TRANSLATIONS[language]?.[key] ?? EN[key];
    },
    [language]
  );

  const tStatus = useCallback(
    (status: ComplaintStatus): string => {
      switch (status) {
        case 'Submitted':
          return t('statusSubmitted');
        case 'Assigned':
          return t('statusAssigned');
        case 'In Progress':
          return t('statusInProgress');
        case 'Resolved':
          return t('statusResolved');
        default:
          return status;
      }
    },
    [t]
  );

  const tPriority = useCallback(
    (priority: PriorityLevel): string => {
      switch (priority) {
        case 'High':
          return t('priorityHigh');
        case 'Medium':
          return t('priorityMedium');
        case 'Low':
          return t('priorityLow');
        default:
          return priority;
      }
    },
    [t]
  );

  const tCategory = useCallback(
    (category: IssueCategory): string => {
      switch (category) {
        case 'Water':
          return t('catWater');
        case 'Roads':
          return t('catRoads');
        case 'Electricity':
          return t('catElectricity');
        case 'Cleanliness':
          return t('catCleanliness');
        case 'Public Property':
          return t('catPublicProperty');
        default:
          return category;
      }
    },
    [t]
  );

  const tDepartment = useCallback(
    (dept: string): string => {
      const lower = dept.toLowerCase();
      if (lower.includes('water') || lower.includes('sewage')) return t('deptWater');
      if (lower.includes('road') || lower.includes('infrastructure')) return t('deptRoads');
      if (lower.includes('electric') || lower.includes('light')) return t('deptElectricity');
      if (lower.includes('sanitation') || lower.includes('waste')) return t('deptCleanliness');
      if (lower.includes('park') || lower.includes('asset') || lower.includes('property')) {
        return t('deptPublicProperty');
      }
      return dept;
    },
    [t]
  );

  return (
    <LanguageContext.Provider
      value={{
        language,
        setLanguage,
        t,
        tStatus,
        tPriority,
        tCategory,
        tDepartment,
        languages: SUPPORTED_LANGUAGES,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used inside LanguageProvider');
  }
  return ctx;
}
