"""Build immutable public-code bundles; never package application .env or DB values."""
import argparse
import hashlib
import json
import subprocess
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = [
    "cutover-internal-auth.cjs", "cutover-final-context.cjs",
    "cutover-postwrite-recovery.mjs", "cutover-recovery-child.cjs", "cutover-recovery-snapshot.cjs",
    "cutover-postgres-activity.mjs", "cutover-postgres-fence.mjs",
    "cutover-owned-api-traffic.cjs",
    "cutover-api-traffic.cjs",
    "embedding-release-preflight.cjs",
    "cutover-deployment-freeze.cjs", "cutover-owned-deployment-freeze.cjs",
    "cutover-consumer-control.cjs",
    "cutover-consumer-prepare.cjs",
    "cutover-sqs-consumers.cjs",
    "aws-canonical-migration.cjs", "owned-d1-migration.cjs", "migration-backend.cjs", "protect-api-deployment.cjs",
    "background-migration-fence.cjs", "background-queue-admission.cjs", "background-workflow-admission.cjs", "background-maintenance.cjs",
    "background-maintenance-store.cjs", "background-maintenance-transport.cjs", "canonical-background-maintenance.cjs",
    "apply-operations-auth.cjs", "neon-admin.cjs", "neon-fence-audit.mjs", "neon-policy.cjs", "neon-profiles.json", "with-neon-credentials.py",
    "d1-resource-smoke-guard.cjs", "d1-resource-journal.cjs",
    "production-smoke.mjs", "operations-magic-link.cjs", "production-smoke-policy.cjs", "production-smoke-result.cjs", "production-smoke-store.cjs", "aws-production-smoke.cjs", "owned-production-smoke.cjs", "production-stream-proof.cjs",
    "backup-restore.mjs", "backup-archive.mjs", "backup-download.mjs", "backup-d1-run.mjs", "backup-d1-export.mts", "provision-public-demo.mjs", "public-demo-policy.cjs",
]


def archive(destination, files):
    with zipfile.ZipFile(destination, "w", zipfile.ZIP_DEFLATED) as output:
        for source, name in sorted(files, key=lambda pair: pair[1]):
            if not source.is_file() or source.is_symlink():
                raise ValueError("Bundle files must be regular files: " + str(source))
            info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            output.writestr(info, source.read_bytes())
    return hashlib.sha256(destination.read_bytes()).hexdigest()


def operator_files():
    operator = [(ROOT / ".github/scripts" / name, ".github/scripts/" + name) for name in SCRIPTS]
    for name in ["package.json", "package-lock.json", "Dockerfile", "fixtures/smoke.mp4", "fixtures/README.md"]:
        operator.append((ROOT / ".github/operations-tools" / name, ".github/operations-tools/" + name))
    for name in ["runtime/job.cjs", "runtime/stage-proof.cjs", "runtime/cutover-hold.cjs", "runtime/backup.cjs", "runtime/setup-job.cjs", "runtime/policy.cjs", "fetch_migration.py"]:
        operator.append((ROOT / "infra/db-maintenance" / name, "infra/db-maintenance/" + name))
    for name in ["neon-security.sql", "operations-auth.sql"]:
        operator.append((ROOT / "infra/sql" / name, "infra/sql/" + name))
    # Minimal read-only export/fence-audit graph, not the application dependency tree.
    operator.append((ROOT / "infra/db-maintenance/operator-package.json", "package.json"))
    for name in ["scripts/d1-postgres-login-fence.ts", "scripts/migrations/d1/postgres-login-fence.ts", "scripts/migrations/d1/postgres-cutover-activity.ts", "scripts/d1-migration-manifest.ts", "scripts/d1-export.ts", "scripts/d1-preserve-legacy.ts",
                 "scripts/d1-production-recovery.ts", "scripts/migrations/d1/recovery-authorization.ts",
                 "scripts/migrations/d1/postwrite-recovery.ts", "scripts/migrations/d1/fenced-postgres-transaction.ts",
                 "scripts/migrations/d1/recover-visual-artifacts.ts", "scripts/migrations/d1/visual-artifacts.ts", "src/shared/media-path.ts", "src/domain/media/media-path.ts",
                 "scripts/migrations/d1/write-fence.ts",
                 "scripts/migrations/d1/export.ts", "scripts/migrations/d1/manifest.ts",
                 "scripts/migrations/d1/archive-format.ts", "scripts/migrations/d1/sequence-format.ts",
                 "scripts/migrations/d1/verify-archive.ts", "scripts/migrations/d1/preserved-tables.ts", "scripts/migrations/d1/verified-postgres-source.ts", "scripts/migrations/d1/private-input.ts", "src/persistence/postgres/read-snapshot.ts"]:
        operator.append((ROOT / "apps/api" / name, "apps/api/" + name))
    for dialect in ["drizzle", "drizzle-d1"]:
        meta = ROOT / "apps/api" / dialect / "meta"
        journal = json.loads((meta / "_journal.json").read_text())
        index = journal["entries"][-1]["idx"]
        if type(index) is not int or not 0 <= index <= 9999:
            raise ValueError("Invalid migration snapshot index")
        for name in ["_journal.json", f"{index:04d}_snapshot.json"]:
            operator.append((meta / name, f"apps/api/{dialect}/meta/{name}"))
    for name in ["content/course.json", *["public/lessons/" + key + ".mp4" for key in ["japanese", "math", "science", "social", "english"]]]:
        operator.append((ROOT / "apps/demo-video" / name, "apps/demo-video/" + name))
    return operator


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "infra/db-maintenance/dist")
    parser.add_argument("--allow-dirty", action="store_true", help="Local validation only; do not deploy dirty bundles")
    args = parser.parse_args()
    dirty = subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT, text=True)
    if dirty and not args.allow_dirty:
        raise SystemExit("Commit and review all source changes before building a deployment bundle")
    source = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    directory = args.output.resolve()
    directory.mkdir(parents=True, exist_ok=True)
    runtime = ROOT / "infra/db-maintenance/runtime"
    if not (runtime / "node_modules/@aws-sdk/client-sfn/package.json").is_file():
        raise SystemExit("Install locked runtime dependencies with npm ci --ignore-scripts first")
    broker = [(runtime / name, name) for name in ["broker.cjs", "stage-proof.cjs", "cutover-hold.cjs", "policy.cjs", "package.json", "package-lock.json"]]
    broker += [(p, p.relative_to(runtime).as_posix()) for p in (runtime / "node_modules").rglob("*") if p.is_file()]
    definition = subprocess.check_output(["node", str(ROOT / "infra/db-maintenance/state-machine.cjs"), "--production", "--d1-only"], text=True)
    canonical = json.dumps(json.loads(definition), sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    pin = directory / "cutover-definition.json"
    pin.write_text(json.dumps({"sha256": hashlib.sha256(canonical.encode()).hexdigest()}) + "\n")
    broker.append((pin, "cutover-definition.json"))
    operator_hash = archive(directory / "operator.zip", operator_files())
    broker_hash = archive(directory / "broker.zip", broker)
    manifest = {"source_commit": source, "dirty": bool(dirty), "operator_sha256": operator_hash, "broker_sha256": broker_hash}
    (directory / "state-machine.json").write_text(definition)
    manifest["state_machine_sha256"] = hashlib.sha256(definition.encode()).hexdigest()
    (directory / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    variables = {"source_commit": source, "operator_zip": str(directory / "operator.zip"), "broker_zip": str(directory / "broker.zip"),
                 "retire_neon_maintenance": True, "provision_backup_archive": True,
                 "enable_d1_migrations": True, "enable_d1_production_smoke": True}
    (directory / "terraform.tfvars.json").write_text(json.dumps(variables, indent=2) + "\n")
    print(json.dumps({"bundles": str(directory), **manifest}))


if __name__ == "__main__":
    main()
