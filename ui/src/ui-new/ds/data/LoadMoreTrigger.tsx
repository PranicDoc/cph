import { useEffect, useRef } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "../actions/Button";
import { Inline } from "../layout/Stack";
import { Text } from "../typography/Text";

/**
 * The end of an endless list. When it scrolls into view it asks for the next page; it also shows
 * a "Load more" button for keyboards and screen readers, and a spinner while a page is loading.
 */
export function LoadMoreTrigger({
  hasMore,
  loading,
  onLoadMore,
  label = "Load more",
}: {
  hasMore: boolean;
  loading: boolean;
  onLoadMore: () => void;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const latest = useRef(onLoadMore);
  latest.current = onLoadMore;

  useEffect(() => {
    const node = ref.current;
    if (!node || !hasMore || loading || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) latest.current();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loading]);

  if (!hasMore && !loading) return null;
  return (
    <div ref={ref}>
      <Inline justify="center" className="py-4">
        {loading ? (
          <Inline gap="xs" role="status">
            <Loader2 className="size-4 animate-spin text-[var(--hl-accent-text)]" aria-hidden="true" />
            <Text as="span" size="sm" tone="muted">
              Loading more
            </Text>
          </Inline>
        ) : (
          <Button intent="ghost" size="sm" onClick={onLoadMore}>
            {label}
          </Button>
        )}
      </Inline>
    </div>
  );
}
