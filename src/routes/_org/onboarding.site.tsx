import { ArrowRight02Icon } from "@hugeicons/core-free-icons";
import { ensureActionQueryData, useActionMutation, useActionQuery, useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute, Navigate, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useRef } from "react";
import * as z from "zod/mini";

import { SplitHeading, SplitLayout } from "../../components/split-layout.js";
import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/feedback.js";
import { SiteTree } from "../../features/onboarding/site-tree.js";
import { OnboardingFooter, StepDots } from "../../features/onboarding/steps.js";
import { SiteFields, useSiteDraft } from "../../features/sites/site-fields.js";
import { errorMessage } from "../../lib/format.js";
import { activeOrg } from "../../org.js";
import { lastSite } from "../../shell/preferences.js";

export const Route = createFileRoute("/_org/onboarding/site")({
  staticData: {
    description:
      "Onboarding step 2 of 3, for a new organization without sites: add its first site (name, domain, timezone default Asia/Taipei, " +
      "reporting currency default TWD), then its install page. An organization that has sites goes home; more sites are added from the site switcher. Admins only.",
  },
  validateSearch: z.object({ domain: z.optional(z.string()) }),
  loader: ({ context }) => ensureActionQueryData(context, "listSites", {}),
  component: AddFirstSite,
});

function AddFirstSite() {
  const { data: liveSites } = useActionSuspenseQuery("listSites", {});
  const orgs = useActionQuery("listMyOrgs", {});
  const org = orgs.data?.find((candidate) => candidate.id === activeOrg()) ?? orgs.data?.[0];
  const create = useActionMutation("createSite");
  const leaving = create.isPending || create.isSuccess;
  // The new site lands in listSites before the install page opens; keep showing the page as it was until then.
  const shownSites = useRef(liveSites);
  if (!leaving) shownSites.current = liveSites;
  const sites = shownSites.current;
  const viewer = org?.role === "viewer";
  const { domain } = Route.useSearch();
  const draft = useSiteDraft({ domain });
  const navigate = useNavigate();

  if (sites.length > 0) return <Navigate to="/" replace />;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const input = draft.validate();
    if (!input) return;
    create.mutate(input, {
      onSuccess: (site) => {
        lastSite.set(site.id);
        void navigate({ to: "/sites/$siteId/install", params: { siteId: site.id } });
      },
    });
  };

  return (
    <SplitLayout art={<SiteTree orgName={org?.name ?? ""} orgAvatar={org?.avatar ?? null} existing={sites} />} legal={false} footer={<OnboardingFooter />}>
      {viewer ? (
        <SplitHeading title="還沒有網站">{`${org?.name ?? "這個組織"}還沒有網站。管理員新增網站並裝好追蹤碼後，報表就會出現在這裡。`}</SplitHeading>
      ) : (
        <>
          <StepDots step={2} total={3} />
          <SplitHeading title="新增你的第一個網站">在組織內新增一個網站吧。</SplitHeading>
          <form className="mt-7" onSubmit={submit} noValidate>
            <SiteFields draft={draft} size="lg" autoFocus />
            {create.error ? (
              <Notice tone="error" className="mt-[18px]">
                {errorMessage(create.error)}
              </Notice>
            ) : null}
            <Button type="submit" variant="primary" size="lg" iconEnd={ArrowRight02Icon} disabled={!draft.filled} loading={leaving} className="mt-6 w-full">
              新增網站
            </Button>
          </form>
        </>
      )}
    </SplitLayout>
  );
}
