# Terraform never holds secret values

Status: design constraint for every Terraform root in `infra/` (#1971, #1975).
Enforced in CI by the [secret guard](#enforcement) (#1974). Existing state is
inventoried by the [state inventory](#inventory-of-existing-state) (#1973).

**Terraform plans and state must not contain the value of any secret.** Terraform
creates infrastructure and grants permissions. It may reference a secret by ID,
name or ARN, but the value itself is created, stored, rotated and read outside
Terraform. Encryption of the state backend and access control are kept as
defence in depth. They are not the control that keeps secrets safe.

Why: Terraform stores every resource attribute, data source result, root
variable and output in the plan file and the state, including values marked
`sensitive`. Anyone who can read the state or a saved plan can read them
([Manage sensitive data](https://developer.hashicorp.com/terraform/language/manage-sensitive-data)).

## Responsibilities

| Component | Responsible for | Never does |
|---|---|---|
| Terraform | Infrastructure, permissions, resource IDs and configuration; secret *containers* (for example an SSM parameter shell or a Secrets Store reference) | Receive, store, output or read a secret value |
| Secret stores: Workers Secrets, Cloudflare Secrets Store, AWS SSM SecureString | Storing secret values and their rotation | Expose values to Terraform data sources |
| CI/CD and operators | Writing and rotating values in the secret store, outside Terraform (`wrangler secrets-store secret create`, `aws ssm put-parameter`) | Pass values as Terraform variables, tfvars or binding text |
| Application | Reading the value at runtime from a binding (`env.X`, `await env.X.get()`) or a parameter | Depend on Terraform outputs for secret values |

## Principles

1. **Secrets are outside Terraform.** Manage the container or the reference
   in Terraform and the value in the secret store. Examples in this repository:
   - `infra/secrets.tf` manages SSM SecureString parameter shells with the
     write-only `value_wo` placeholder. Real values are written with the AWS CLI.
   - API Worker releases inherit existing Worker secrets by version, or bind a
     Cloudflare Secrets Store secret by store ID and secret name
     (`secrets_store_secret`). They never send `secret_text` with a value
     ([YouTube description import, #1972](../design/youtube-description-import.md#setting-the-production-key-1972)).
2. **When Terraform must pass a value, use only ephemeral values and
   write-only arguments.** Use an `ephemeral = true` variable, ephemeral
   resource or ephemeral output, passed only to a write-only argument (`*_wo`)
   with its `*_wo_version` trigger. Terraform omits these from the plan and the state
   ([write-only arguments](https://developer.hashicorp.com/terraform/language/manage-sensitive-data/write-only),
   [ephemeral values](https://developer.hashicorp.com/terraform/language/manage-sensitive-data/ephemeral)).
   They require Terraform 1.11+ (this repository pins 1.15.1). A provider argument that is
   *Sensitive* but not *write-only* is still stored. For example,
   `cloudflare_worker_version.bindings[].text` and
   `cloudflare_secrets_store_secret.value` in Cloudflare provider 5.29 are not
   write-only, so neither may carry a secret.
3. **`sensitive = true` only hides values in CLI output.** It does not
   protect plans or state, and `terraform output -json` still prints the value.
   Use it for values that are private but not secret (for example
   `email_addresses` in `infra/cloudflare/email-cron.tf`). Those values remain in
   state and are covered by the backend protections below.
4. **Data sources can leak into state.** A data source result is stored in
   the state. Do not read secret values with data sources such as
   `aws_ssm_parameter` (with decryption), `aws_secretsmanager_secret_version`
   or similar. Refer to the secret by name, ID or ARN and let the runtime read it.
   Use ephemeral resources only when a value is unavoidable during the run.
5. **Provider credentials are short-lived where possible and never reach the
   plan or state.** Pass credentials as environment variables or ephemeral
   variables, not as resource arguments. See
   [Provider credentials](#provider-credentials).
6. **State is in an encrypted remote backend with least-privilege access.**
   This is defence in depth, not a reason to store secrets. See
   [State backend](#state-backend-defence-in-depth).

## Enforcement

[`.github/scripts/terraform-secret-guard.cjs`](../../.github/scripts/terraform-secret-guard.cjs)
reads `terraform show -json <plan>` and fails when the next state would
contain secret material. It checks resource `after` values; data sources,
including those read during plan, which Terraform lists only in `prior_state`;
the values of all root variables (a `-var-file` value is stored in the saved plan
even when nothing references it), walked with the same rules as resources; and
outputs. It reports only the rule, resource address and
attribute path, and never prints a value. Rules:

| Rule | Blocks |
|---|---|
| `secret-binding-value` | A `secret_text` / `secret_key` binding with `text`, `key_base64` or `key_jwk` |
| `secret-attribute` | Known non-write-only secret attributes, such as `aws_iam_access_key.secret`, `aws_ssm_parameter.value`, `aws_secretsmanager_secret_version.secret_string`, `cloudflare_api_token.value`, `cloudflare_secrets_store_secret.value`, `random_password.result` and `tls_private_key.private_key_pem` |
| `secret-named-attribute` | Any attribute or map key that is named like a secret, such as `password`, `*_secret`, `*_token`, `api_key`, `private_key` or `DATABASE_URL`, and has a value: a string or number, or a list/object that contains one. This includes Lambda environment variables. `*_wo`, `*_id` and `*_name` do not match |
| `secret-variable` / `secret-output` | A root variable or output named like a secret that carries a value. Declare such a variable with `ephemeral = true`, so it is absent from the plan |

Before any plan, [`terraform-secret-config-lint.cjs`](../../.github/scripts/terraform-secret-config-lint.cjs)
checks every `.tf` file under `infra/` on each pull request (`terraform-plan.yml`), without credentials.
It blocks a secret-named variable or output without `ephemeral = true` (`secret-variable`, `secret-output`),
a data source that reads a secret value (`secret-data-source`), a resource that generates a secret such as
`random_password` (`secret-resource`), and a non-write-only secret argument such as
`aws_ssm_parameter.value` (`secret-argument`; use `value_wo`). It reports file, line and block address only.

Other `sensitive` values are counted as notices and do not fail. Managed-resource values that
are already in the prior state are listed as `EXISTING` and do not block (data
sources are re-read on every plan, so they block). This
lets a change that removes them be applied.

Wired paths:

| Path | Where the guard runs |
|---|---|
| API, web, docs and maintenance Worker releases (`cd.yml`, `cloudflare-maintenance.yml`) | `terraform-cloudflare-release.cjs`, before apply |
| Cloudflare foundation and state bucket (`cloudflare-infrastructure.yml`) | `terraform-cloudflare-foundation.cjs`, before apply |
| `infra/` root (`terraform-apply.yml`) | `infra/scripts/terraform_preflight.py`, in the approval preflight and again on the saved plan that the apply jobs apply (`--apply`) |
| Daily drift check (`operations.yml`) | `terraform-drift.py`, which adds only the number of blocked findings to the report (run the guard privately for addresses and paths) |
| API release reconciliation (`reconcile-api-release.yml`) | `reconcile-api-release.cjs`, which checks the imported state before pushing it |
| Operator-run roots (`infra/identity`, `infra/bootstrap`, `infra/db-maintenance/terraform`, `infra/search-evaluation`) | Manual. Run the command below before applying a saved plan |

Operator command (private temporary directory; the plan file is deleted afterwards):

```bash
umask 077; work="$(mktemp -d)"; root=infra/identity
node infra/bin/terraform-r2.cjs -chdir="$root" plan -input=false -out="$work/review.tfplan"
node infra/bin/terraform-r2.cjs -chdir="$root" show -json "$work/review.tfplan" \
  | node .github/scripts/terraform-secret-guard.cjs plan --root "$root" -
# Apply "$work/review.tfplan" only if the guard exits 0, then: rm -rf "$work"
```

### Exceptions

An exception is allowed only when no write-only or reference-based alternative
exists. Add it to
[`.github/terraform-secret-allowlist.json`](../../.github/terraform-secret-allowlist.json)
in a reviewed pull request. Each entry must include all of these fields:

- `root`, `rule`, `address` and `path`. Use `*` to match one address or path segment, such as `bindings[*].text`.
- `reason`: why the value must be in state. Write at least 20 characters.
- `protection`: how the value is limited and rotated. Write at least 20 characters.
- `issue` (`#n`) and `reviewed` (`YYYY-MM-DD`).

Never record the value. Unused entries are reported as `UNUSED-ALLOWLIST`. Remove
them. The list is empty as of 2026-12-10.

## Provider credentials

| Provider | Current credential | State |
|---|---|---|
| AWS | GitHub Actions OIDC `role-to-assume` (short-lived session credentials); separate plan, deploy and DB-request roles | Done |
| R2 backend | `TF_STATE_R2_ACCESS_KEY_ID` / `TF_STATE_R2_SECRET_ACCESS_KEY`, which is a bucket-scoped S3 token passed through a private credentials file by `infra/bin/terraform-r2.cjs` | Long-lived |
| Cloudflare | Account API tokens in GitHub Environment secrets, passed as `CLOUDFLARE_API_TOKEN`. The REST provider receives `var.cloudflare_api_token`, declared `ephemeral = true`, so it is absent from plans and state | Long-lived, with expiry |

**Can Cloudflare tokens be short-lived?** The Cloudflare API can create
tokens with `not_before` / `expires_on` and client IP conditions
([Create tokens via API](https://developers.cloudflare.com/fundamentals/api/how-to/create-via-api/)),
but only by using another token that can create tokens. We found no
documented way to exchange a GitHub OIDC token for a Cloudflare API token
(not verified against an official statement that it is unsupported).
Options:

1. **Current policy (adopted):** use one long-lived token per purpose, such as release, foundation or
   maintenance, with the smallest permission set and account scope. Each token has an
   `expires_on` of about 90 days, recorded in `.github/cloudflare-token-expiry.json`
   and monitored by Operations. Rotate it with
   [CLOUDFLARE_TOKEN_ROTATION.md](../../infra/CLOUDFLARE_TOKEN_ROTATION.md), and
   revoke the old token after the switch. Store tokens in GitHub Environment secrets
   (`production-app`, `production-infra`) behind environment protection. IP
   conditions are not practical for GitHub-hosted runners, because their addresses change.
2. **Mint per job (not adopted):** a job would create a short-lived token for each run with
   a parent token. The parent token needs *API Tokens Edit*, can create tokens with any
   permission of its owner, and is itself long-lived. This would increase the risk
   if it leaked. Reconsider if the parent can be held outside GitHub, for example in
   AWS SSM behind an OIDC role, and minted tokens are limited to minutes.
3. **Federation:** adopt it if Cloudflare provides OIDC federation for API
   tokens.

## State backend (defence in depth)

- All active state is stored in the private R2 bucket `videoq-terraform-state-prod`
  ([TERRAFORM.md](../../infra/TERRAFORM.md)). R2 encrypts all objects and metadata at rest
  with AES-256-GCM, without configuration
  ([R2 data security](https://developers.cloudflare.com/r2/reference/data-security/)).
  No public domain or CORS is enabled.
- Access: the R2 token is scoped to the state bucket. The plan and drift
  jobs use the read-only AWS role, but the same read-write R2 token. Create a
  separate *Object Read only* token for read-only jobs
  (`TF_STATE_R2_READONLY_ACCESS_KEY_ID` / `TF_STATE_R2_READONLY_SECRET_ACCESS_KEY`). The
  inventory workflow already prefers it.
- R2 does not implement S3 bucket versioning. `GetBucketVersioning` is a
  compatibility stub
  ([R2 release notes](https://developers.cloudflare.com/r2/platform/release-notes/)).
  Older copies exist only under `history/<state-key>/`, saved before each
  apply by `terraform-r2.cjs`. A bucket lock keeps each copy for 90 days and
  blocks deletion and overwrite during that time
  ([bucket locks](https://developers.cloudflare.com/r2/buckets/bucket-locks/)).
  **A secret that has reached a history snapshot cannot be deleted before the
  lock expires. Rotate the secret instead.**
- The retired AWS S3 state bucket (`infra/bootstrap`) was emptied of all versions and deleted on
  2026-12-12 (#1973), after every value found in it was rotated. Nothing remains to inventory there.

## Inventory of existing state

[`terraform-state-inventory.cjs`](../../.github/scripts/terraform-state-inventory.cjs)
lists every object in the state bucket and sends GET requests only. It classifies
objects as state, lock, history, backup or other, parses every state, and reports
for each state key which secret-bearing attributes are present: rule, address and
path, never values. Lock objects are counted but never read.

- **Scheduled / manual:** the `Terraform State Secret Inventory` workflow runs
  every Monday and on `workflow_dispatch`. Its permissions are `contents: read`, and it uses no
  environment, Terraform or provider credentials. It fails while any current
  state contains secret material that is not on the allowlist. Set `history: true` to
  also inspect `history/` snapshots. They are reported and do not fail the run.
- **Local state or backup file:**
  `node .github/scripts/terraform-secret-guard.cjs state --root infra/<root> <file>`.

Old versions and backups, recorded without values:

1. R2 history: run the workflow with `history: true`. Its summary lists each
   state key with the number of snapshots, the oldest and newest dates, and which snapshots contain secret
   material. To list the snapshots yourself, use the R2 profile from `terraform-r2.cjs`:
   `aws s3api list-objects-v2 --endpoint-url https://<account-id>.r2.cloudflarestorage.com --bucket videoq-terraform-state-prod --prefix history/ --query 'Contents[].[Key,LastModified]'`.
   To check the lock rules: `npx wrangler r2 bucket lock list videoq-terraform-state-prod`.
2. Legacy AWS bucket, using an operator session:
   `aws s3api get-bucket-versioning --bucket <legacy-state-bucket>` and
   `aws s3api list-object-versions --bucket <legacy-state-bucket> --query '[Versions,DeleteMarkers][].[Key,VersionId,LastModified]'`.
   Download a version only into a `umask 077` temporary directory with
   `get-object --version-id`, run the guard in `state` mode, and delete the file.
   Never open the file with `cat`, `jq .` or an editor.
3. Local copies: find `*.tfstate`, `*.tfstate.backup`, `*.tfplan` and
   `errored.tfstate` on operator machines (`infra/.gitignore` already excludes them
   from Git), inspect them with the guard, and delete them after recording the result.
4. Record each state key in a private tracker, not in this public repository:
   the secret type (rule, address, path), the versions or dates that contain it, the
   rotation or revocation date, and the decision for old copies (delete, or keep with a reason).

### Archived state versions (offline runbook)

[`terraform-state-archive-inventory.cjs`](../../.github/scripts/terraform-state-archive-inventory.cjs)
inspects many downloaded versions at once, offline. It reports per state key which
secret attributes were present, in which version IDs and between which dates, and
prints a rotation checklist by resource type. It never prints values, makes no
network request and does not delete anything. An operator runs it on their own machine:

```sh
umask 077; work=$(mktemp -d); cd "$work"
bucket=<legacy-state-bucket>
aws s3api list-object-versions --bucket "$bucket" --output text \
  --query 'Versions[?ends_with(Key, `.tfstate`)].[Key,VersionId,LastModified]' > versions.tsv
printf 'key\tversion_id\tlast_modified\tfile\n' > manifest.tsv
n=0; while IFS=$'\t' read -r key version modified; do
  n=$((n+1)); aws s3api get-object --bucket "$bucket" --key "$key" --version-id "$version" "v$n.json" >/dev/null
  printf '%s\t%s\t%s\t%s\n' "$key" "$version" "$modified" "v$n.json" >> manifest.tsv
done < versions.tsv
node <repo>/.github/scripts/terraform-state-archive-inventory.cjs manifest.tsv --json report.json
```

Copy the Markdown report and `report.json` (values are not included) into the
private tracker, then `rm -rf "$work"`. Exit code 1 means secret material was found.
Then work through the printed checklist:

1. Rotate or revoke each listed secret at its issuer and record the date. For
   encryption or signing keys, plan a rotation that keeps existing data
   decryptable and sessions valid before replacing them.
2. Confirm that the old value no longer works.
3. Decide for each archived version: delete it (`aws s3api delete-object
   --version-id`, or retire the whole bucket), or keep it with a reason and owner.
   R2 `history/` snapshots cannot be deleted while the bucket lock holds them, so
   rotation is the only remedy there.
4. Record the bucket encryption and the principals and CI that can read it.

Known items to check: `videoq/prod/workers/api.tfstate` with
`YOUTUBE_DATA_API_KEY`, before the #1972 migration, and its history snapshots. Check
`videoq/prod/identity.tfstate` history and the legacy bucket for
`aws_iam_access_key.secret` from before its `removed` block. Check
`videoq/prod/cloudflare.tfstate` for `email_addresses`, which is private
but not secret.

## Review checklist for infrastructure changes

- [ ] No variable, tfvars, binding text, data source or output carries a secret
      value. References use an ID, name or ARN.
- [ ] Any unavoidable value uses an ephemeral variable or resource with a `*_wo` argument and `*_wo_version`.
- [ ] `sensitive = true` is used only to hide private, non-secret values in CLI output.
- [ ] New provider credentials come through the environment or ephemeral variables, with the least permissions and an expiry.
- [ ] The secret guard passes. Any allowlist entry has a reason, protection, issue and review date.
- [ ] Plans, state and tfvars stay in private temporary files and are never uploaded as artifacts or printed.
