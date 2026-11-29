import { defineAgentView } from "@parlor/client";
import { ensureActionQueryData, useActionSuspenseQuery, useAgentView } from "@parlor/client/react";
import { routeActionErrors } from "@parlor/client/router";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import * as z from "zod/mini";

import { EMPTY_DRAFT, type UtmDraft, UtmForm, type UtmOutput, UtmResult } from "../../../features/utm/builder.js";
import { SavedLinks } from "../../../features/utm/saved-links.js";
import { messages } from "../../../i18n/index.js";
import { useCanAdmin } from "../../../lib/active-org.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({ "zh-TW": { title: "UTM 產生器" }, "zh-CN": { title: "UTM 生成器" }, en: { title: "UTM builder" } });

const utmView = defineAgentView({
  name: "utm",
  description:
    "The UTM 產生器 form. destination is a path on the site or a full URL on it; source, medium and campaign are required to save, content and term optional; " +
    "values are lowercased with spaces as `_` as they are typed. tags label the saved URL. output is long (the URL with UTM, copied and saved with saveUtmLink) " +
    "or short (a short link to it, made with createLink). Fill the form for the person to review; saving is theirs. The values in use come from listLinks utmValues.",
  schema: z.object({
    destination: z.string(),
    source: z.string(),
    medium: z.string(),
    campaign: z.string(),
    content: z.string(),
    term: z.string(),
    tags: z.array(z.string()),
    output: z.enum(["long", "short"]),
  }),
  writable: ["destination", "source", "medium", "campaign", "content", "term", "tags", "output"],
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/utm")({
  staticData: {
    description:
      "UTM 產生器: builds the site's URL with utm_source, utm_medium, utm_campaign and optionally utm_content and utm_term, offering the values its links already use. " +
      "The long URL is copied, or copied and saved; a short link to it can be made instead. Below, every saved URL and short link with UTM, last saved first, " +
      "searchable by text or by `campaign:`, `source:`, `medium:`, `content:`, `term:` and `tag:`.",
    views: [utmView],
  },
  loader: ({ context, params }) =>
    Promise.all([ensureActionQueryData(context, "listLinks", { siteId: params.siteId }), ensureActionQueryData(context, "getSite", { siteId: params.siteId })]).catch(
      routeActionErrors(),
    ),
  component: UtmPage,
});

function UtmPage() {
  const { siteId } = Route.useParams();
  const canAdmin = useCanAdmin();
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  const { data: list } = useActionSuspenseQuery("listLinks", { siteId });
  const [draft, setDraft] = useState<UtmDraft>(EMPTY_DRAFT);
  const [output, setOutput] = useState<UtmOutput>("long");
  const [showErrors, setShowErrors] = useState(false);

  const { ref } = useAgentView(utmView, {
    get: () => ({ destination: draft.destination, ...draft.utm, tags: [...draft.tags], output }),
    set: (next) => {
      setDraft((current) => ({
        destination: next.destination ?? current.destination,
        utm: {
          source: next.source ?? current.utm.source,
          medium: next.medium ?? current.utm.medium,
          campaign: next.campaign ?? current.utm.campaign,
          content: next.content ?? current.utm.content,
          term: next.term ?? current.utm.term,
        },
        tags: next.tags ?? current.tags,
      }));
      if (next.output) setOutput(next.output);
    },
  });

  return (
    <Page>
      <PageHeader title={m("title")} />
      <div ref={ref}>
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_404px]">
          <UtmForm
            draft={draft}
            onChange={setDraft}
            onClear={() => {
              setDraft(EMPTY_DRAFT);
              setShowErrors(false);
            }}
            list={list}
            siteDomain={site.domain}
            showErrors={showErrors}
          />
          <UtmResult siteId={siteId} siteDomain={site.domain} list={list} draft={draft} output={output} onOutput={setOutput} canAdmin={canAdmin} onInvalid={() => setShowErrors(true)} />
        </div>
        <SavedLinks siteId={siteId} list={list} canAdmin={canAdmin} />
      </div>
    </Page>
  );
}
