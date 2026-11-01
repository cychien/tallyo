import { useActionMutation, useActionQuery, useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { t } from "../i18n/index.js";
import { activeOrg } from "../org.js";
import { Badge, Button, Card, CopyBlock, ErrorText, Field, formatDate, Input, Notice, PageTitle, Select } from "../ui.js";

export const Route = createFileRoute("/org")({
  staticData: {
    description: "The current organization: its name, members and their roles, pending invitations, and API keys for outside agents and programs.",
  },
  component: Org,
});

type Role = "viewer" | "admin" | "owner";

function Org() {
  const { data: orgs } = useActionSuspenseQuery("listMyOrgs", {});
  const org = orgs.find((candidate) => candidate.id === activeOrg()) ?? orgs[0]!;
  const canAdmin = org.role !== "viewer";
  return (
    <div className="space-y-6">
      <PageTitle>{org.name}</PageTitle>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Members myRole={org.role} />
        <div className="space-y-6">
          {canAdmin ? <Invite myRole={org.role} /> : null}
          {canAdmin ? <ApiKeys myRole={org.role} /> : null}
          {canAdmin ? <Rename name={org.name} /> : null}
        </div>
      </div>
    </div>
  );
}

function Members({ myRole }: { readonly myRole: Role }) {
  const { data: members } = useActionSuspenseQuery("listMembers", {});
  const change = useActionMutation("changeMemberRole");
  const remove = useActionMutation("removeMember");
  const canAdmin = myRole !== "viewer";
  return (
    <Card title={`成員（${members.length}）`}>
      <ul className="divide-y divide-zinc-100">
        {members.map((member) => (
          <li key={member.userId} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="truncate font-medium text-zinc-900">{member.name}</p>
              <p className="truncate text-xs text-zinc-500">{member.email}</p>
            </div>
            <div className="flex items-center gap-2">
              {canAdmin ? (
                <Select
                  aria-label={`${member.name} 的角色`}
                  className="w-auto py-1 text-xs"
                  value={member.role}
                  disabled={change.isPending || (member.role === "owner" && myRole !== "owner")}
                  onChange={(event) => change.mutate({ userId: member.userId, role: event.target.value as Role })}
                >
                  {(["viewer", "admin", "owner"] as const).map((role) => (
                    <option key={role} value={role} disabled={role === "owner" && myRole !== "owner"}>
                      {t(`role.${role}`)}
                    </option>
                  ))}
                </Select>
              ) : (
                <Badge>{t(`role.${member.role}`)}</Badge>
              )}
              {canAdmin ? (
                <Button
                  tone="quietDanger"
                  className="px-2 py-1 text-xs"
                  disabled={remove.isPending}
                  onClick={() => {
                    if (window.confirm(`把 ${member.name} 移出組織？`)) remove.mutate({ userId: member.userId });
                  }}
                >
                  移除
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <ErrorText error={change.error ?? remove.error} />
    </Card>
  );
}

function Invite({ myRole }: { readonly myRole: Role }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("viewer");
  const invite = useActionMutation("inviteMember");
  const pending = useActionQuery("listInvitations", {});
  const revoke = useActionMutation("revokeInvitation");
  return (
    <Card title="邀請成員">
      <div className="space-y-4">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            invite.mutate({ email, role }, { onSuccess: () => setEmail("") });
          }}
        >
          <div className="min-w-48 flex-1">
            <Field label="Email">
              <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" required />
            </Field>
          </div>
          <Select aria-label="角色" className="w-auto" value={role} onChange={(event) => setRole(event.target.value as Role)}>
            <option value="viewer">{t("role.viewer")}</option>
            <option value="admin">{t("role.admin")}</option>
            {myRole === "owner" ? <option value="owner">{t("role.owner")}</option> : null}
          </Select>
          <Button tone="primary" type="submit" disabled={invite.isPending}>
            寄出邀請
          </Button>
        </form>
        <ErrorText error={invite.error ?? revoke.error} />
        {(pending.data ?? []).length > 0 ? (
          <ul className="divide-y divide-zinc-100 border-t border-zinc-100">
            {pending.data!.map((invitation) => (
              <li key={invitation.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="truncate">
                  {invitation.email} <span className="text-xs text-zinc-500">· {t(`role.${invitation.role}`)} · {formatDate(invitation.expiresAt)} 到期</span>
                </span>
                <Button tone="ghost" className="px-2 py-1 text-xs" onClick={() => revoke.mutate({ invitationId: invitation.id })}>
                  撤回
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Card>
  );
}

function ApiKeys({ myRole }: { readonly myRole: Role }) {
  const keys = useActionQuery("listApiKeys", {});
  const create = useActionMutation("createApiKey");
  const revoke = useActionMutation("revokeApiKey");
  const [name, setName] = useState("");
  const [role, setRole] = useState<"viewer" | "admin">("viewer");
  const [unattended, setUnattended] = useState(false);
  return (
    <Card title="API 金鑰">
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-zinc-600">給外部 agent 或程式用，以這個組織和指定角色呼叫 Tallyo 的工具（HTTP 與 MCP）。</p>
        {create.data ? (
          <>
            <Notice tone="warning">金鑰只會顯示這一次，請現在保存。</Notice>
            <CopyBlock label={create.data.name} value={create.data.secret} />
          </>
        ) : null}
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            create.mutate({ name, role, unattended }, { onSuccess: () => setName("") });
          }}
        >
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-40 flex-1">
              <Field label="名稱">
                <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="例如：Claude Code" required maxLength={80} />
              </Field>
            </div>
            <Select aria-label="金鑰角色" className="w-auto" value={role} onChange={(event) => setRole(event.target.value as "viewer" | "admin")}>
              <option value="viewer">{t("role.viewer")}</option>
              <option value="admin">{t("role.admin")}</option>
            </Select>
            <Button tone="primary" type="submit" disabled={create.isPending}>
              建立金鑰
            </Button>
          </div>
          {myRole === "owner" ? (
            <label className="flex items-start gap-2 text-sm text-zinc-700">
              <input type="checkbox" className="mt-1" checked={unattended} onChange={(event) => setUnattended(event.target.checked)} />
              <span>允許無人確認執行刪除等需要確認的動作（只有擁有者能開）</span>
            </label>
          ) : null}
        </form>
        <ErrorText error={create.error ?? revoke.error} />
        {(keys.data ?? []).length > 0 ? (
          <ul className="divide-y divide-zinc-100 border-t border-zinc-100">
            {keys.data!.map((key) => (
              <li key={key.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate">
                  {key.name} <code className="font-mono text-xs text-zinc-500">{key.displayPrefix}…</code>{" "}
                  <span className="text-xs text-zinc-500">
                    · {t(`role.${key.role}`)}
                    {key.unattended ? " · 無人確認" : ""} · {key.lastUsedAt ? `最後使用 ${formatDate(key.lastUsedAt)}` : "尚未使用"}
                  </span>
                </span>
                <Button
                  tone="quietDanger"
                  className="px-2 py-1 text-xs"
                  onClick={() => {
                    if (window.confirm(`撤銷金鑰「${key.name}」？使用它的程式會立刻失效。`)) revoke.mutate({ keyId: key.id });
                  }}
                >
                  撤銷
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Card>
  );
}

function Rename({ name: current }: { readonly name: string }) {
  const [name, setName] = useState(current);
  const rename = useActionMutation("renameOrg");
  return (
    <Card title="組織名稱">
      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          rename.mutate({ name });
        }}
      >
        <div className="flex-1">
          <Input aria-label="組織名稱" value={name} onChange={(event) => setName(event.target.value)} required maxLength={80} />
        </div>
        <Button type="submit" disabled={rename.isPending || name.trim() === current}>
          改名
        </Button>
      </form>
      <ErrorText error={rename.error} />
    </Card>
  );
}
