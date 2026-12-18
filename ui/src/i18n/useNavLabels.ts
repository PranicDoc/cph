import { useMemo } from "react";
import { useTranslation } from "react-i18next";

interface Labelled {
  label: string;
  labelKey?: string;
}

/**
 * Returns the menu items with their labels in the current language. Items without a `labelKey`,
 * or whose key has no translation yet, keep their English label.
 */
export function useTranslatedNavItems<T extends Labelled>(items: T[]): T[] {
  const { t, i18n } = useTranslation("nav");
  return useMemo(
    () => items.map((item) => (item.labelKey ? { ...item, label: t(item.labelKey, { defaultValue: item.label }) } : item)),
    // i18n.language makes the labels follow a language switch.
    [items, t, i18n.language],
  );
}

/** Translates a sidebar heading such as "Access" or "Content"; unknown headings stay as they are. */
export function useNavGroupLabel(): (group: string) => string {
  const { t } = useTranslation("nav");
  return (group: string) => t(`groups.${group.toLowerCase()}`, { defaultValue: group });
}
