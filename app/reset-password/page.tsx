import type { Metadata } from "next";
import { LoginScene } from "@/components/login";
import { CredentialLinkView } from "@/components/login/CredentialLinkView";

// The page an approved reset link opens (identity-context-svc
// PASSWORD_RESET_LINK_PATH). The token is a credential: never sent on as a
// referrer.
export const metadata: Metadata = {
  title: "Choose a new password",
  referrer: "no-referrer",
};

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <LoginScene>
      <CredentialLinkView purpose="reset" token={token ?? ""} />
    </LoginScene>
  );
}
