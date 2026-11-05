import { useActionMutation, useActionQuery } from "@parlor/client/react";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";

import { t } from "./i18n/index.js";
import { activeOrg, refusesStoredOrg, setActiveOrg } from "./org.js";
import { Button, Card, ErrorText, Field, Input } from "./ui.js";

/**
 * Pages below run in one org. The gate makes sure the browser picked one the user belongs to
 * (the x-tallyo-org header every call carries) before they render, and offers to create the
 * first org when there is none.
 */
export function OrgGate({ children }: { readonly children: ReactNode }) {
  const orgs = useActionQuery("listMyOrgs", {});
  const queryClient = useQueryClient();
  const [chosen, setChosen] = useState(activeOrg);
  const valid = orgs.data?.some((org) => org.id === chosen) ?? false;
  const stale = refusesStoredOrg(orgs.error, chosen);

  useEffect(() => {
    if (!stale) return;
    setActiveOrg(null);
    setChosen(null);
    void queryClient.invalidateQueries();
  }, [stale, queryClient]);

  useEffect(() => {
    if (!orgs.data || orgs.data.length === 0 || valid) return;
    const first = orgs.data[0]!.id;
    setActiveOrg(first);
    setChosen(first);
    void queryClient.invalidateQueries();
  }, [orgs.data, valid, queryClient]);

  if (orgs.isPending || stale) return null;
  if (orgs.error) return <ErrorText error={orgs.error} />;
  if (orgs.data.length === 0) return <CreateFirstOrg />;
  if (!valid) return null;
  return <>{children}</>;
}

function CreateFirstOrg() {
  const [name, setName] = useState("");
  const create = useActionMutation("createOrg");
  const queryClient = useQueryClient();
  return (
    <div className="mx-auto max-w-md space-y-6 pt-10">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">歡迎使用 Tallyo</h1>
        <p className="text-sm leading-relaxed text-zinc-600">先建立一個組織。網站、成員和帳單都屬於組織，建立後有 14 天免費試用，不需要信用卡。</p>
      </div>
      <Card>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            create.mutate(
              { name },
              {
                onSuccess: (org) => {
                  setActiveOrg(org.id);
                  void queryClient.invalidateQueries();
                },
              },
            );
          }}
        >
          <Field label="組織名稱">
            <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="例如：好物商店" required maxLength={80} autoFocus />
          </Field>
          <ErrorText error={create.error} />
          <Button tone="primary" type="submit" disabled={create.isPending || name.trim() === ""} className="w-full">
            {t("orgs.create")}
          </Button>
        </form>
      </Card>
    </div>
  );
}

/**
 * The header's org picker. Switching reloads the app, so nothing opened in the old org lives
 * on: cached answers, the sync stream and the agent sidebar's conversations all carry it.
 */
export function OrgSwitcher() {
  const orgs = useActionQuery("listMyOrgs", {});
  const current = activeOrg();
  if (!orgs.data || orgs.data.length === 0) return null;
  if (orgs.data.length === 1) return <span className="text-sm text-zinc-600">{orgs.data[0]!.name}</span>;
  return (
    <select
      aria-label="組織"
      className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm"
      value={current ?? ""}
      onChange={(event) => {
        setActiveOrg(event.target.value);
        window.location.assign("/");
      }}
    >
      {orgs.data.map((org) => (
        <option key={org.id} value={org.id}>
          {org.name}
        </option>
      ))}
    </select>
  );
}
