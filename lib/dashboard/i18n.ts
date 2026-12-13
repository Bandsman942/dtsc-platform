import fr from '@/locales/adaptive-dashboard.fr.json';
import en from '@/locales/adaptive-dashboard.en.json';
import { normalizeExperienceLocale } from '@/lib/experience-i18n';

const copies: Record<'fr' | 'en', typeof fr> = { fr, en };

export function getDashboardCopy(locale?: string | null) {
  return copies[normalizeExperienceLocale(locale)];
}

export type DashboardCopy = keyof typeof fr;
