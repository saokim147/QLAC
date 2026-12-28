import { Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useTranslate } from '@/i18n/translate';
import { useThemeStore } from '@/stores/theme-store';

export function ThemeSwitch() {
  const tr = useTranslate();
  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);

  const label = theme === 'dark' ? tr('Chế độ sáng') : tr('Chế độ tối');
  const ThemeIcon = theme === 'dark' ? Sun : Moon;

  return (
    <Button
      variant="outline"
      size="icon-sm"
      aria-label={label}
      title={label}
      data-testid="theme-switch"
      onClick={toggleTheme}
    >
      <ThemeIcon />
    </Button>
  );
}
