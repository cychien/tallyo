import { createFileRoute } from "@tanstack/react-router";
import * as z from "zod";

import { SplitLayout } from "../components/split-layout.js";
import { CardWall } from "../features/auth/card-wall.js";
import { ResetPassword } from "../features/auth/password-reset.js";

export const Route = createFileRoute("/reset-password")({
  staticData: {
    description:
      "Where a password reset email's link lands: sets a new password (other devices are signed out), or says the link expired or was used and offers a new one.",
  },
  validateSearch: z.object({ token: z.string().optional().catch(undefined), error: z.string().optional().catch(undefined) }),
  component: Reset,
});

function Reset() {
  const { token, error } = Route.useSearch();
  return (
    <SplitLayout art={<CardWall variant="sign-in" />}>
      <ResetPassword token={token} error={error} />
    </SplitLayout>
  );
}
