import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

interface Props {
  page: number;
  totalPages: number;
  last: boolean;
  onPageChange: (page: number) => void;
}

/** Prev/next controls under a dashboard list; renders nothing when everything fits on one page. */
export function DashboardPager({ page, totalPages, last, onPageChange }: Props) {
  const { t } = useTranslation();
  if (totalPages <= 1) return null;
  return (
    <div className="mt-3 flex items-center justify-end gap-2 text-xs text-text-light">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t("pager.previous_page")}
        disabled={page === 0}
        onClick={() => onPageChange(page - 1)}
      >
        <ChevronLeft className="w-4 h-4" />
      </Button>
      <span>
        {page + 1} / {totalPages}
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t("pager.next_page")}
        disabled={last}
        onClick={() => onPageChange(page + 1)}
      >
        <ChevronRight className="w-4 h-4" />
      </Button>
    </div>
  );
}
