import { ensureActionQueryData } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";

import mascotPeek from "../assets/brand/mascot-peek.webp";
import { SplitLayout } from "../components/split-layout.js";
import { AuthForm } from "../features/auth/auth-form.js";
import { CardWall } from "../features/auth/card-wall.js";
import { authSearchSchema, LINK_NEEDS_VERIFICATION, safeNext, signUpNext } from "../features/auth/flow.js";
import { LinkGoogle } from "../features/auth/link-google.js";
import { warmImages } from "../lib/warm-images.js";

export const Route = createFileRoute("/sign-up")({
  staticData: {
    description:
      "Create an account with a name, an email and a password, or with Google when this deployment offers it. Returns to `next` afterwards; links to sign-in.",
  },
  validateSearch: authSearchSchema,
  loader: ({ context }) => {
    warmImages([mascotPeek]);
    return ensureActionQueryData(context, "authOptions", {}).catch(() => null);
  },
  component: SignUp,
});

function SignUp() {
  const raw = Route.useSearch();
  const search = { ...raw, next: signUpNext(raw) };
  return (
    <SplitLayout art={<CardWall variant="sign-up" />}>
      {search.error === LINK_NEEDS_VERIFICATION && search.error_description ? (
        <LinkGoogle token={search.error_description} next={safeNext(search.next)} />
      ) : (
        <AuthForm mode="sign-up" search={search} />
      )}
    </SplitLayout>
  );
}
