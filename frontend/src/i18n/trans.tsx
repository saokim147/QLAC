import { Fragment, type ReactNode } from 'react';
import { selectTemplate, type MessageKey, type ParamNames } from '@/i18n/translate';
import { useLanguageStore } from '@/stores/language-store';

interface TransProps<K extends MessageKey> {
  message: K;
  values: Record<ParamNames<K>, ReactNode>;
}

export function Trans<K extends MessageKey>({ message, values }: TransProps<K>) {
  const language = useLanguageStore((s) => s.language);
  const nodes: Record<string, ReactNode> = values;
  return selectTemplate(language, message)
    .split(/\{(\w+)\}/)
    .map((part, index) => <Fragment key={index}>{index % 2 === 0 ? part : nodes[part]}</Fragment>);
}
