import { useCallback } from "react";
import { ResolvedLanguage, resolveLanguage } from "../store/preferences";
import { useEditorStore } from "../store/useEditorStore";
import { en } from "./en";
import { ptBR, TranslationKey } from "./pt-BR";

export type { TranslationKey };

const DICTIONARIES: Record<ResolvedLanguage, Record<TranslationKey, string>> = {
  "pt-BR": ptBR,
  en,
};

export function translate(
  lang: ResolvedLanguage,
  key: TranslationKey,
  vars?: Record<string, string | number>
): string {
  const dict = DICTIONARIES[lang] ?? en;
  let text = dict[key] ?? en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.split(`{${k}}`).join(String(v));
    }
  }
  return text;
}

export function useT() {
  const langPref = useEditorStore((s) => s.preferences.language);
  const resolved = resolveLanguage(langPref);
  return useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) =>
      translate(resolved, key, vars),
    [resolved]
  );
}
