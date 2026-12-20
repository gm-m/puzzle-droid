import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject } from '@angular/core';
import type { AppLanguage } from '../models/settings.models';
import { SettingsService } from '../services/settings.service';
import { TRANSLATIONS_EN } from './translations.en';
import { TRANSLATIONS_IT, type TranslationKey } from './translations.it';

export type { TranslationKey } from './translations.it';

const DICTIONARIES: Record<AppLanguage, Record<TranslationKey, string>> = {
  it: TRANSLATIONS_IT,
  en: TRANSLATIONS_EN,
};

@Injectable({
  providedIn: 'root',
})
export class I18nService {
  private readonly document = inject(DOCUMENT);
  private readonly settingsService = inject(SettingsService);

  readonly lang = computed<AppLanguage>(() => {
    const value = this.settingsService.settings().language;
    return value === 'en' || value === 'it' ? value : 'it';
  });
  readonly locale = computed(() => (this.lang() === 'en' ? 'en-US' : 'it-IT'));

  constructor() {
    effect(() => {
      const lang = this.lang();
      const doc = this.document;
      if (!doc) {
        return;
      }
      if (doc.documentElement) {
        doc.documentElement.lang = lang;
      }
      doc.title = DICTIONARIES[lang]['app.title'];
      doc
        .querySelector('meta[name="description"]')
        ?.setAttribute('content', DICTIONARIES[lang]['app.description']);
    });
  }

  setLanguage(language: AppLanguage): void {
    this.settingsService.updateSettings({ language });
  }

  t(key: TranslationKey, params?: Record<string, string | number>): string {
    const lang = this.lang();
    let template = DICTIONARIES[lang]?.[key] ?? DICTIONARIES.it[key] ?? key;
    if (params) {
      for (const [paramKey, value] of Object.entries(params)) {
        template = template.replaceAll(`{{${paramKey}}}`, String(value));
      }
    }
    return template;
  }

  formatDate(value: number | Date, options?: Intl.DateTimeFormatOptions): string {
    return new Date(value).toLocaleString(this.locale(), options);
  }

  formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
    return new Intl.NumberFormat(this.locale(), options).format(value);
  }
}
