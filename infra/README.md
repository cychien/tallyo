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
edit, Workers Routes edit, Workers Scripts edit, Workers KV edit and Queues edit, and `NEON_API_KEY`.

A small host (`clickhouse_bundle = "medium_3_0"`, 4 GB) sets `clickhouse_query_memory_bytes` to about a
third of its RAM; a bigger bundle later is a variable change, and the data disk carries over. Neon's
free plan needs `neon_history_retention_seconds = 21600`. `neon_org_id` names the Neon organization that owns the project.

Mail: onboard the zone once under Compute > Email Service > Email Sending (Workers Paid). The app sends
through its `EMAIL` binding from `MAIL_FROM`, `noreply@<zone>` by default. After the plan is applied,
`infra/deploy.sh <environment>` does the rest: writes the KV id and hostnames into the Worker and
app configs (commit them), runs the ClickHouse and Postgres migrations, puts every secret, and
deploys the collector, the pipeline and the app. It reads the app's secrets (Better Auth, Polar)
from the environment; the script's header lists them.

Later ClickHouse config changes: `infra/clickhouse/apply-config.sh <host ip>`, never a new instance.
