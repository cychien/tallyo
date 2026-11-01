import { useActionMutation } from "@parlor/client/react";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { setActiveOrg } from "../org.js";
import { Button, Card, ErrorText } from "../ui.js";

export const Route = createFileRoute("/invite/$token")({
  staticData: {
    description: "Accept an invitation to an organization with the token from the email.",
  },
  component: AcceptInvitation,
});

function AcceptInvitation() {
  const { token } = Route.useParams();
  const accept = useActionMutation("acceptInvitation");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return (
    <div className="mx-auto max-w-md pt-10">
      <Card title="加入組織">
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-zinc-600">你收到加入 Tallyo 組織的邀請。請確認目前登入的帳號就是收到邀請的 Email。</p>
          <ErrorText error={accept.error} />
          <Button
            tone="primary"
            className="w-full"
            disabled={accept.isPending}
            onClick={() =>
              accept.mutate(
                { token },
                {
                  onSuccess: ({ orgId }) => {
                    setActiveOrg(orgId);
                    queryClient.clear();
                    void navigate({ to: "/" });
                  },
                },
              )
            }
          >
            接受邀請
          </Button>
        </div>
      </Card>
    </div>
  );
}
