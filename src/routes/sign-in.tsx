import { ensureActionQueryData } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";

import { SplitLayout } from "../components/split-layout.js";
import { AuthForm } from "../features/auth/auth-form.js";
import { CardWall } from "../features/auth/card-wall.js";
import { authSearchSchema, LINK_NEEDS_VERIFICATION, safeNext } from "../features/auth/flow.js";
import { LinkGoogle } from "../features/auth/link-google.js";
import { skipWhenSignedIn } from "../features/auth/skip-when-signed-in.js";

export const Route = createFileRoute("/sign-in")({
  staticData: {
    description:
      "Sign in with an email and a password, or with Google when this deployment offers it. Returns to `next` afterwards; links to sign-up.",
  },
  validateSearch: authSearchSchema,
  beforeLoad: skipWhenSignedIn,
  loader: ({ context }) => ensureActionQueryData(context, "authOptions", {}).catch(() => null),
  component: SignIn,
});

function SignIn() {
  const search = Route.useSearch();
  return (
    <SplitLayout art={<CardWall variant="sign-in" />}>
      {search.error === LINK_NEEDS_VERIFICATION && search.error_description ? (
        <LinkGoogle token={search.error_description} next={safeNext(search.next)} />
      ) : (
        <AuthForm mode="sign-in" search={search} />
      )}
    </SplitLayout>
  );
}
