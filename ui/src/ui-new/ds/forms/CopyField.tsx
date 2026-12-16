import { Check, Copy } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "../actions/Button";
import { Inline } from "../layout/Stack";
import { TextField } from "./TextField";

/**
 * A read-only value with a Copy button, such as a link to share. While the value is loading it
 * shows a placeholder bar, and Copy stays off.
 */
export function CopyField({
  label,
  value,
  loading,
  help,
  copiedMessage = "Copied to clipboard",
}: {
  label: ReactNode;
  value: string;
  loading?: boolean;
  help?: ReactNode;
  copiedMessage?: string;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(t);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(copiedMessage);
    } catch {
      toast.error("Copy failed. Select the text and copy it yourself.", { duration: 5000 });
    }
  };

  return (
    <Inline gap="xs" align="end" wrap={false}>
      {loading ? (
        <Skeleton className="h-11 flex-1 rounded-xl" aria-label="Loading" />
      ) : (
        <TextField label={label} help={help} value={value} readOnly fieldClassName="min-w-0 flex-1" onFocus={(e) => e.currentTarget.select()} />
      )}
      <Button intent="secondary" icon={copied ? <Check /> : <Copy />} disabled={loading || !value} onClick={copy} className="shrink-0">
        {copied ? "Copied" : "Copy"}
      </Button>
    </Inline>
  );
}
