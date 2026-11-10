import { ensureActionQueryData } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";

import { SplitLayout } from "../components/split-layout.js";
import { AuthForm } from "../features/auth/auth-form.js";
import { CardWall } from "../features/auth/card-wall.js";
import { authSearchSchema } from "../features/auth/flow.js";

export const Route = createFileRoute("/sign-in")({
  staticData: {
    description:
      "Sign in with an email and a password, or with Google when this deployment offers it. Returns to `next` afterwards; links to sign-up.",
  },
  validateSearch: authSearchSchema,
  loader: ({ context }) => ensureActionQueryData(context, "authOptions", {}).catch(() => null),
  component: SignIn,
});

function SignIn() {
  return (
    <SplitLayout art={<CardWall variant="sign-in" />}>
      <AuthForm mode="sign-in" search={Route.useSearch()} />
    </SplitLayout>
  );
}
