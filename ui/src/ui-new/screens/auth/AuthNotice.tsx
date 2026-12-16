import type { ReactNode } from "react";
import { IconTile, Stack, Text } from "@/ui-new/ds";

/** What an auth form shows once it's done, such as "check your email". */
export function AuthNotice({ icon, children, action }: { icon: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <Stack gap="md" align="start" role="status">
      <IconTile icon={icon} tone="success" />
      <Text tone="muted">{children}</Text>
      {action}
    </Stack>
  );
}
