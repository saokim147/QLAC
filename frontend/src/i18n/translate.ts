import { en } from '@/i18n/en';
import { useLanguageStore, type Language } from '@/stores/language-store';

export type MessageKey = keyof typeof en;

export type ParamNames<K extends string> = K extends `${string}{${infer Name}}${infer Rest}`
  ? Name | ParamNames<Rest>
  : never;

export type PlainMessageKey = {
  [K in MessageKey]: [ParamNames<K>] extends [never] ? K : never;
}[MessageKey];

type MessageParams<K extends string> = Record<ParamNames<K>, string | number>;
type TranslateArgs<K extends string> = [ParamNames<K>] extends [never] ? [] : [params: MessageParams<K>];

export type Translate = <K extends MessageKey>(key: K, ...args: TranslateArgs<K>) => string;

const LOCALES: Record<Language, string> = { vi: 'vi-VN', en: 'en-GB' };

export function selectTemplate(language: Language, key: MessageKey, count?: unknown): string {
  if (language === 'vi') return key.split('|')[0];
  const message: string | { one: string; other: string } = en[key];
  if (typeof message === 'string') return message;
  return String(count) === '1' ? message.one : message.other;
}

function createTranslate(language: Language): Translate {
  return (key, ...args) => {
    const params: Partial<Record<string, string | number>> = args[0] ?? {};
    return selectTemplate(language, key, params.count).replace(/\{(\w+)\}/g, (placeholder, name: string) =>
      String(params[name] ?? placeholder),
    );
  };
}

const TRANSLATORS: Record<Language, Translate> = {
  vi: createTranslate('vi'),
  en: createTranslate('en'),
};

export const translate: Translate = (key, ...args) =>
  TRANSLATORS[useLanguageStore.getState().language](key, ...args);

export function useTranslate(): Translate {
  return TRANSLATORS[useLanguageStore((s) => s.language)];
}

export function messageKey(key: PlainMessageKey): PlainMessageKey {
  return key;
}

export function translateIfKnown(text: string): string {
  return text in en ? translate(text as PlainMessageKey) : text;
}

export function getLocale(): string {
  return LOCALES[useLanguageStore.getState().language];
}
