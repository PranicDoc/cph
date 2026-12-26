import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/context/AuthContext";
import { LANGUAGES, changeLanguage, currentLanguage, type LanguageCode } from "@/i18n";
import { hasAnsweredLanguage, markLanguageAnswered, writeLanguage } from "@/i18n/storage";
import { skipCurrentRelease } from "@/lib/release";
import { cn } from "@/lib/utils";

/**
 * Asks a signed-in person, once per browser, which language they want. English is chosen
 * unless they already picked another language here (on the sign-in page, say). Picking a
 * language changes the app straight away so they can see it before they continue.
 */
export function FirstLanguagePrompt() {
  const { isAuthenticated, user } = useAuth();
  const userId = user?.id;
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<LanguageCode>(() => currentLanguage());
  const { t } = useTranslation("language");

  useEffect(() => {
    if (isAuthenticated && userId && !hasAnsweredLanguage(userId)) {
      setSelected(currentLanguage());
      setOpen(true);
    } else {
      setOpen(false);
    }
  }, [isAuthenticated, userId]);

  if (!userId) return null;

  const choose = (code: LanguageCode) => {
    setSelected(code);
    void changeLanguage(code);
  };

  const finish = () => {
    writeLanguage(selected);
    markLanguageAnswered(userId);
    void skipCurrentRelease(userId);
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : finish())}>
      <DialogContent showCloseButton={false} className="sm:max-w-md" data-testid="first-language-prompt">
        <DialogHeader>
          <DialogTitle>{t("picker_title")}</DialogTitle>
          <DialogDescription>{t("picker_description")}</DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label={t("label")} className="grid grid-cols-2 gap-2">
          {LANGUAGES.map((language) => {
            const isSelected = language.code === selected;
            return (
              <button
                key={language.code}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => choose(language.code)}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors",
                  "focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  isSelected ? "border-primary bg-primary/5" : "border-border hover:bg-muted",
                )}
              >
                <span className="flex flex-col">
                  <span lang={language.code} className="text-base font-medium">
                    {language.nativeName}
                  </span>
                  {language.code !== "en" && (
                    <span className="text-xs text-muted-foreground">{language.englishName}</span>
                  )}
                </span>
                {isSelected && <Check className="size-4 text-primary" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
        {selected !== "en" && <p className="text-xs text-muted-foreground">{t("partial_note")}</p>}
        <DialogFooter>
          <Button onClick={finish}>{t("continue")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default FirstLanguagePrompt;
