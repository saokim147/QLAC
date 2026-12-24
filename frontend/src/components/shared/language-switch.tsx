import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useTranslate } from '@/i18n/translate';
import { isLanguage, LANGUAGES, useLanguageStore, type Language } from '@/stores/language-store';

const LANGUAGE_NAMES: Record<Language, string> = { vi: 'Tiếng Việt', en: 'English' };

export function LanguageSwitch() {
  const tr = useTranslate();
  const language = useLanguageStore((s) => s.language);
  const switchLanguage = useLanguageStore((s) => s.switchLanguage);

  return (
    <ToggleGroup
      aria-label={tr('Ngôn ngữ')}
      data-testid="language-switch"
      variant="outline"
      size="sm"
      spacing={0}
      value={[language]}
      onValueChange={([next]) => {
        if (isLanguage(next)) switchLanguage(next);
      }}
    >
      {LANGUAGES.map((code) => (
        <ToggleGroupItem
          key={code}
          value={code}
          lang={code}
          aria-label={LANGUAGE_NAMES[code]}
          title={LANGUAGE_NAMES[code]}
          data-testid={`language-${code}`}
          className="text-xs uppercase aria-pressed:bg-primary aria-pressed:text-primary-foreground"
        >
          {code}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
