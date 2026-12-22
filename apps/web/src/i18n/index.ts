import type { Language } from '@system/core';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import ru from './locales/ru.json';
import uz from './locales/uz.json';

export const LANGUAGE_NAMES: Record<Language, string> = {
  ru: 'Русский',
  en: 'English',
  uz: 'Oʻzbekcha',
};

void i18n.use(initReactI18next).init({
  resources: { ru: { translation: ru }, en: { translation: en }, uz: { translation: uz } },
  lng: 'ru',
  fallbackLng: 'ru',
  interpolation: { escapeValue: false }, // React escapes output
  returnNull: false,
});

export default i18n;
