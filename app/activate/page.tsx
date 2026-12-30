import type { Metadata } from "next";
import { LoginScene } from "@/components/login";
import { CredentialLinkView } from "@/components/login/CredentialLinkView";

// The page an activation link opens (identity-context-svc ACTIVATION_LINK_PATH).
// The token is a credential: never sent on as a referrer.
export const metadata: Metadata = {
  title: "Activate your account",
  referrer: "no-referrer",
};

export default async function ActivatePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <LoginScene>
      <CredentialLinkView purpose="activation" token={token ?? ""} />
    </LoginScene>
  );
}
