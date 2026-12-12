> Production moved to D1/Vectorize and the VideoQ Neon project was retired on
> 2026-11-17. The PostgreSQL credential design below is a historical recovery
> reference. Neon GitHub workflow entry points were removed and the rotation
> schedule is disabled. Current D1 operation is described in
> [database maintenance](db-maintenance/README.md).

## Retired Neon parameters

The SSM parameters named below held legacy credentials that leaked, and SSM keeps
every old version until the parameter is deleted. They are no longer read by
the production Lambda (`/videoq/prod/app` only) and no longer declared by Terraform:

| Parameter | Terraform root |
|---|---|
| `/videoq/prod/db` | `infra` (`aws_ssm_parameter.db`, now `count = 0` in prod) |
| `/videoq/prod/worker-db` and `/videoq/security/prod/{db-migration,db-backup,db-audit,db-smoke,db-demo,db-admin,db-rotation,hyperdrive-credentials}` | `infra/identity` (`removed` blocks in `retired-neon-parameters.tf`) |

Non-production environments keep `/videoq/<env>/db` and `/videoq/<env>/worker-db`.
Operator steps (operator credential, never print values):

1. `node infra/bin/terraform-r2.cjs -chdir=infra plan -var-file=<prod tfvars> -out=prod.plan`;
   check that the only SSM change is destroying `aws_ssm_parameter.db[0]`
   (moved from `aws_ssm_parameter.db`), run the secret guard, then apply that plan.
2. `node infra/bin/terraform-r2.cjs -chdir=infra/identity plan -out=identity.plan`;
   check that it destroys exactly the nine `retained_secret_{2,4,5,6,7,8,12,13,14}`
   parameters, run the secret guard with `--root infra/identity`, then apply.
3. Delete any of the ten parameters that a plan did not destroy (not in state):
   `aws ssm delete-parameter --region ap-northeast-1 --name <name>`.
4. Confirm with `aws ssm describe-parameters --region ap-northeast-1
   --parameter-filters Key=Name,Option=Equals,Values=<name>` (metadata only) that
   each returns no parameter.

# Production database access

The service keeps Cloudflare Workers → Hyperdrive → Neon. PostgreSQL password
authentication remains; passwords live in Hyperdrive/SSM and rotate independently
of the stable roles that own objects or hold grants. All direct connections use
`sslmode=verify-full`. Lambda explicitly uses the Amazon Linux CA bundle;
backup pg_dump receives a read-only mount of the runner CA bundle. Hyperdrive retains its existing server-certificate validation
and query caching stays disabled.

## Purpose boundaries

The authoritative profile map is [.github/scripts/neon-profiles.json](../.github/scripts/neon-profiles.json).

| Consumer | Stable access role | Credential location | GitHub Environment |
|---|---|---|---|
| Workers API | `videoq_api_access` | Hyperdrive and `/videoq/prod/db` | none |
| Lambda | `videoq_worker_access` | `/videoq/prod/worker-db` | none |
| Migrations | `videoq_migrate_20260918` (schema owner) | `/videoq/security/prod/db-migration` | `production-db-migration` |
| Logical backup/restore | `videoq_backup_access` | `/videoq/security/prod/db-backup` | `production-db-backup` |
| Public demo audit | `videoq_audit_access` | `/videoq/security/prod/db-audit` | `production-db-audit` |
| Production smoke | `videoq_smoke_access` | `/videoq/security/prod/db-smoke` | `production-db-smoke` |
| Public demo preparation | `videoq_demo_access` | `/videoq/security/prod/db-demo` | `production-db-demo` |

Each GitHub Environment permits only canonical `main`. Migration, backup, smoke
and maintenance jobs store a request-role ARN in
`AWS_GITHUB_ACTIONS_DB_REQUEST_ROLE_ARN`; these roles can invoke only their fixed
AWS starter alias. They cannot fetch SSM values, upload executable bundles,
start arbitrary builds, or update AWS maintenance code/roles. The demo/audit
Environments retain their separate exact-parameter readers in
`AWS_GITHUB_ACTIONS_NEON_ROLE_ARN`. AWS job roles enforce the same purpose map.
The application Environment has no database credential. PR workflows never
receive AWS planning credentials or production state. The main-only planning role
explicitly denies protected SSM values/history and recursive parameter reads.
Lambda can read its own DB parameter and application settings, and cannot read
API, migration, audit or backup credentials.

The API has DML on current application tables, without access to retired Django
and OAuth tables. It cannot create/drop objects or access the migration ledger.
When initializing this profile after application migrations, reapply the current
`sql/neon-security.sql` through the administration connection. Default privileges
cover only future tables; its explicit whitelist also grants access to existing
LTI credentials/keys, LMS bindings, Q&A and teacher-operation receipts. Reapplying
the profile is idempotent. The isolated Moodle database-grants integration test
uses the actual profile with a non-superuser API login and checks both runtime
operations and permission denials.
The worker inherits the existing column-scoped processing/deletion permissions
through `videoq_worker_20261014`, plus the current embedding-table grants. That
legacy role becomes NOLOGIN; it is retained for its grants. New worker tables and
columns require an explicit privilege review in their schema change.

The Moodle grants integration test also delivers an API-produced explicit
transcript-clear job to the actual Python worker under a separate non-superuser
login. It checks atomic failure when one embedding-table DELETE is denied,
same-job retry and duplicate delivery, sentinel preservation, and denial of
password reads, ownership/role changes and DDL. Its isolated legacy role includes
only the video-read/job-lease baseline needed for indexing. This does not
reconstruct all deployed legacy grants or prove transcription/AI processing;
the completed rows and vectors are synthetic authorization fixtures, and an
embedding-provider call fails the test.

Backup has SELECT on application, migration, security and conversation-memory
tables, including the smoke identity registry. The logical dump/restore selects
`public`, `drizzle`, `videoq_security` and `chat_memory` consistently for the source
inventory, dump and restored-constraint checks. The synthetic restore fixture
covers all four schemas, cross-schema foreign keys, vectors, JSONB and binary
checkpoint values. This source change requires the canonical-main maintenance
deployment before it changes the production backup job.
Optional verified-backup preservation uses a separate private versioned S3 bucket
and backup-only object permissions; see `infra/db-maintenance/README.md`.
The default restore test still deletes the dump, so success alone does not prove
that a durable preservation copy exists.
Audit can SELECT only views for the dedicated public demo. It cannot read password
hashes or execute the demo preparation function.

Smoke can SELECT only views for identities recorded in the private smoke registry.
Matching an `ops_smoke_*` username alone does not grant eligibility. SECURITY
DEFINER functions can create a test identity with fixed quotas, reset only that
identity's credential, shorten its session and delete it after video cleanup.
The smoke login has no direct writes to users/accounts/sessions and cannot read
password hashes. Demo preparation has a separate function that validates the fixed
demo identity and preserves usage counters. Public EXECUTE is revoked; functions
use an explicit search_path and qualified object names. These controls are in
[infra/sql/neon-security.sql](sql/neon-security.sql).

## AWS execution and automatic rotation

EventBridge Scheduler checks ages daily; credentials rotate at 90 days. Step
Functions Standard sequences scoped CodeBuild jobs and waits without keeping a
build running during the invocation grace period. Manual requests use
the historical Neon workflow (removed after retirement), which
invoked the fixed AWS starter and observed metadata. GitHub receives no DB URL,
DB administrator credential or Hyperdrive maintenance token from this flow.

1. Persist encrypted recovery material before creating new purpose LOGIN roles.
2. Verify actual allowed operations and SQLSTATE 42501 denials. Migration URLs set
   the stable schema-owner role at connection startup.
3. Change Hyperdrive's origin login, preserve TLS, keep caching disabled, update
   the exact SSM parameters, and refresh Lambda with its dedicated parameter.
4. Run AWS production smoke, logical backup/restore and read-only demo audit.
5. Wait at least the maximum Lambda invocation lifetime (15 minutes) plus one
   minute after configuration refresh.
6. Refuse retirement while an old role has an active query. Disable old logins,
   clear passwords, terminate only idle sessions and prove old credentials fail.
7. Recheck current privileges and run production smoke after retirement.
8. Only then remove recovery credentials from the current journal value.

The global DynamoDB lock serializes AWS rotation, migration, backup and smoke.
It does not expire based on elapsed time. Failed rotations block migrations until
explicit recovery; the starter checks execution/build status before resuming.
The workflow never automatically retries credential mutations. Manual `rotate`
resumes the persisted phase; `rollback` restores old consumers, checks production,
waits, disables abandoned candidates and checks production again.

Only metadata enters Step Functions history and starter responses. Credential
reads stay inside AWS job processes; raw SQL/HTTP/subprocess errors are captured.
CLI secret inputs use private temporary files. GitHub masking commands are never
used in CloudWatch. Old SSM versions remain protected; retired passwords no longer
authenticate. The break-glass `neondb_owner` credential remains manually managed
in `/videoq/security/prod/db-admin` outside automatic service-login rotation.

The privileged operator bundle uses an immutable S3 object version. After successful
current-main CI, an invocation-only GitHub role requests the AWS deployment builder
to promote code, source versions and aliases. That builder cannot read SSM secrets
or edit IAM, but approved code can exercise the DB jobs' existing privileges.
Main review remains an administrative trust boundary. IAM/infrastructure and the
independent Terraform state remain operator-managed and inaccessible to GitHub
request roles. Terraform preserves CD-owned versions and definitions.
Migrations and deployments independently validate the requested canonical-main SHA.
AWS execution does not eliminate the risks of malicious approved code or dependencies.

See [AWS database maintenance](db-maintenance/README.md) for packaging, infrastructure,
verification, staged cutover, retirement of old GitHub reader roles and recovery.

## Connection-source restrictions

Production currently uses Neon Free. IP allowlisting is a separate paid rollout
after reviewing the plan and all egress paths. Neon IP Allow requires the Scale plan. Hyperdrive uses shared Cloudflare IP
ranges, not a unique source IP for this account. The current Lambda has no VPC,
and standard GitHub-hosted runners do not provide a dedicated fixed egress IP.
Enabling an allowlist now would block valid production/migration connections.

Prepare fixed egress for Lambda and the production runners, include Hyperdrive,
backup/rotation and emergency administration, and price the Neon plan/networking
before requesting approval for paid changes. Test allowed and denied connections
before restricting the production branch. IP allowlisting supplements database
identity checks; shared Cloudflare ranges do not identify a particular tenant.

### Initialize Hyperdrive maintenance access

Run `infra/scripts/setup_neon_access.py` with the setup administrator identity to
provision the main-only maintenance environment and the separate bootstrap role.
After merging, dispatch `Initialize Neon Maintenance` on main and approve its
existing `production-infra` environment review. This validates the configured
Hyperdrive/Neon target and stores the Cloudflare credential in the protected SSM
parameter `/videoq/security/prod/hyperdrive-credentials`. The bootstrap role can
only write that parameter; scheduled maintenance can read it. Repeat this handoff
when `CLOUDFLARE_INFRA_TOKEN` is renewed. Existing infrastructure review rules are
preserved; scheduled rotation needs no human approval.

Conversation checkpoints use the library-owned `chat_memory` schema. The deployment migration initializes `PostgresSaver` and grants the stable API role schema usage and DML on its checkpoint tables and the public conversation registry/transcript. The backup role receives schema usage and read-only access, including the checkpoint migration table. Runtime roles receive no schema/table creation rights. Reapplying `infra/sql/neon-security.sql` preserves these grants. Local/on-prem installations without the optional stable roles use their configured owner connection.

### Operations login functions

Cloud smoke and public-demo operators use single-use magic links, scoped to their
dedicated identities. `sql/operations-auth.sql` owns these function definitions and
grants. Bootstrap applies `neon-security.sql` followed by `operations-auth.sql` in
one transaction, both as the stable schema owner. When applying the profile
manually, apply both files in that order with the same owner role.

The canonical PostgreSQL migration job applies `operations-auth.sql` after the
application migrations using the existing migration login. A failure blocks the
job before deployment or smoke continues. Deploy the updated maintenance bundle
and complete this migration before running the updated PostgreSQL smoke or demo
operator, or rotating PostgreSQL logins. D1 does not run these PostgreSQL steps;
on-prem password authentication is unchanged. No admin credential is added to the
migration or smoke job.

Local PostgreSQL verification (creates and removes a private disposable cluster):
`VIDEOQ_TEST_PG_BIN=/path/to/postgres/bin node --test .github/scripts/operations-auth.postgres.test.cjs`.
