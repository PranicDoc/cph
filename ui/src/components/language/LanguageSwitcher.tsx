import { Languages } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LANGUAGES, changeLanguage, isLanguageCode } from "@/i18n";
import { cn } from "@/lib/utils";

interface LanguageSwitcherProps {
  /** "icon" shows only the globe-style icon (tight top bars); "full" adds the language's own name. */
  variant?: "icon" | "full";
  align?: "start" | "center" | "end";
  className?: string;
}

/**
 * Lets anyone switch the app's language at any time. Each language is listed in its own script
 * (தமிழ், हिन्दी …) so people can find theirs without reading English.
 */
export function LanguageSwitcher({ variant = "full", align = "end", className }: LanguageSwitcherProps) {
  const { t, i18n } = useTranslation("language");
  const current = LANGUAGES.find((l) => l.code === i18n.language) ?? LANGUAGES[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size={variant === "icon" ? "icon" : "sm"}
          aria-label={`${t("change")}: ${current.nativeName}`}
          title={t("change")}
          data-testid="language-switcher"
          className={cn(variant === "full" && "gap-1.5", className)}
        >
          <Languages aria-hidden="true" />
          {variant === "full" && <span lang={current.code}>{current.nativeName}</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="min-w-44">
        <DropdownMenuLabel>{t("label")}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup
          value={current.code}
          onValueChange={(value) => {
            if (isLanguageCode(value)) void changeLanguage(value);
          }}
        >
          {LANGUAGES.map((language) => (
            <DropdownMenuRadioItem key={language.code} value={language.code}>
              <span lang={language.code}>{language.nativeName}</span>
              {language.code !== "en" && (
                <span className="ml-auto pl-3 text-xs text-muted-foreground">{language.englishName}</span>
              )}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default LanguageSwitcher;
