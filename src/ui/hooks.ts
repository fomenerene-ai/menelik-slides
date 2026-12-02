import { useMemo } from 'react';
import { useStore } from '../core/store';
import { getTheme } from '../core/themes';
import type { ThemeId } from '../core/model';

export function useTheme(id: ThemeId | undefined) {
  const brand = useStore((s) => s.settings.brand);
  return useMemo(() => getTheme(id ?? 'corporate', brand), [id, brand]);
}

/** Logo affiché seulement avec le thème « Ma charte ». */
export function useLogo(id: ThemeId | undefined) {
  const logo = useStore((s) => s.settings.brand.logo);
  return id === 'brand' ? logo : undefined;
}

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((res) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => res(input.files?.[0] ?? null);
    input.click();
  });
}
