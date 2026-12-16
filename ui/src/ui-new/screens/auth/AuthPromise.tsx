import { Heading, Stack, Text } from "@/ui-new/ds";

/** The brand panel's message beside every sign-in and sign-up form. */
export function AuthPromise() {
  return (
    <Stack gap="md">
      <Heading level={2} size="xl" className="text-white">
        Every session, scan and report in one calm place.
      </Heading>
      <Text className="text-white/80">
        Register patients, record scans and protocols, close cases and send polished reports, from your desk or your
        phone.
      </Text>
    </Stack>
  );
}
