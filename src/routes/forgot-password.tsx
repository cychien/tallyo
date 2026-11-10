import { createFileRoute } from "@tanstack/react-router";
import * as z from "zod";

import { SplitLayout } from "../components/split-layout.js";
import { CardWall } from "../features/auth/card-wall.js";
import { ForgotPassword } from "../features/auth/password-reset.js";

export const Route = createFileRoute("/forgot-password")({
  staticData: {
    description: "Asks for an email and mails a password reset link, valid for an hour, when the address has an account. `email` prefills the field.",
  },
  validateSearch: z.object({ email: z.string().optional().catch(undefined) }),
  component: Forgot,
});

function Forgot() {
  return (
    <SplitLayout art={<CardWall variant="sign-in" />}>
      <ForgotPassword email={Route.useSearch().email} />
    </SplitLayout>
  );
}
