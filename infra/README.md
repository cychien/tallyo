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
edit, Workers KV edit and Queues edit. After the plan is applied:

1. Commit `edge_config_kv_id` into `workers/collect/wrangler.jsonc` and `parlor.config.ts`.
2. `pnpm ch:migrate` with `CLICKHOUSE_URL`, `CLICKHOUSE_OWNER_PASSWORD` and the role passwords
   from `terraform output -json`.
3. `wrangler secret put` the pipeline's `CLICKHOUSE_PIPELINE_PASSWORD` and `JOBS_SECRET`.

Later ClickHouse config changes: `infra/clickhouse/apply-config.sh <host ip>`, never a new instance.
