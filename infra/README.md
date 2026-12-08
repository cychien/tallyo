# infra

Terraform for what outlives a deployable (spec 9): the ClickHouse host on Lightsail Singapore,
the shared queues and KV namespace, the ClickHouse DNS record, and generated passwords. Workers
own their own config through wrangler.

```sh
cd infra
terraform init -backend-config=backend.hcl        # copy backend.hcl.example
terraform workspace select -or-create staging
terraform plan -var environment=staging -var-file=staging.tfvars -out plan.out
```

Credentials: `AWS_PROFILE` (or keys) for AWS, `CLOUDFLARE_API_TOKEN` with Zone DNS edit, Zone SSL
edit, Workers Routes edit, Workers Scripts edit, Workers KV edit, Queues edit, Hyperdrive edit and Tag
edit, and `NEON_API_KEY`.

Costs: `pnpm costs [YYYY-MM]` prints what Tallyo cost in a month, per provider and item. The AWS account
holds only Tallyo; the Cloudflare account and the Neon organization are shared with other projects, so
it counts the Cloudflare resources tagged `service=tallyo` (`pnpm cf:tags`, run by `deploy.sh`) and the
Neon projects named `tallyo*`, and splits shared fees by usage. It also needs Billing read and Account
Analytics read on the Cloudflare token, and `ce:GetCostAndUsage` on the AWS user
(Cost Explorer charges $0.01 a call).

Other projects read the monthly totals per provider from the costs Worker (`workers/costs`):
`curl -H "Authorization: Bearer $(tofu output -raw costs_api_key)" https://ops.gettallyo.com/costs`. Its
crons record the previous month on the 1st, while Cloudflare's analytics still hold the whole month
(they keep 32 days), and on the 4th, after AWS posts the month's tax. It reads with its own keys, which
`deploy.sh` puts from `COSTS_CLOUDFLARE_API_TOKEN` (Billing, Account Analytics, Tag and Zone Read),
`COSTS_AWS_ACCESS_KEY_ID` and `COSTS_AWS_SECRET_ACCESS_KEY` (an IAM user allowed only
`ce:GetCostAndUsage`). `pnpm costs YYYY-MM --publish` records a month by hand.

The same Worker serves Tallyo's monthly revenue at `/revenue`: Polar's `revenue` (paid orders before tax
and fees), `net_revenue` (after Polar's and the processor's fees) and `orders`, which Polar converts to USD
at each day's rate. The same crons record it, and `POST /revenue/YYYY-MM` recomputes any finished month
for free, since Polar keeps every order. It reads with `COSTS_POLAR_ACCESS_TOKEN`, a Polar production
organization token allowed only `metrics:read`.

A small host (`clickhouse_bundle = "medium_3_0"`, 4 GB) sets `clickhouse_query_memory_bytes` to about a
third of its RAM; a bigger bundle later is a variable change, and the data disk carries over. Neon's
free plan needs `neon_history_retention_seconds = 21600`. `neon_org_id` names the Neon organization that owns the project.

Mail: onboard the zone once under Compute > Email Service > Email Sending (Workers Paid). The app sends
through its `EMAIL` binding from `MAIL_FROM`, `noreply@<zone>` by default. After the plan is applied,
`infra/deploy.sh <environment>` does the rest: writes the KV id and hostnames into the Worker and
app configs (commit them), runs the ClickHouse and Postgres migrations, puts every secret, and
deploys the collector, the pipeline and the app. It reads the app's secrets (Better Auth, Polar)
from the environment; the script's header lists them.

Sites' own short-link domains (production): enable Cloudflare for SaaS on the tallyo.link zone once
(SSL/TLS > Custom Hostnames; 100 hostnames free, then US$0.10 a month each), apply the plan (it adds
`cname.tallyo.link` and makes it the fallback origin), then deploy the link Worker (its catch-all route
serves the custom hostnames) and pass `LINK_DOMAINS_TOKEN`, a token with Zone > SSL and Certificates >
Edit on tallyo.link, to `deploy.sh`. An apex domain needs a DNS provider that supports ALIAS, ANAME or
CNAME flattening: plain A records need Cloudflare's Enterprise apex proxying.

Later ClickHouse config changes: `infra/clickhouse/apply-config.sh <host ip>`, never a new instance.
