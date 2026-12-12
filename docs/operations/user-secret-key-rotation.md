# USER_SECRET_ENCRYPTION_KEY rotation

`USER_SECRET_ENCRYPTION_KEY` (AES-256-GCM, 32 bytes as base64url) protects
secrets stored in the database. Envelopes carry no key id, so rotation uses an
optional decrypt-only predecessor:

| Variable | Used for |
| --- | --- |
| `USER_SECRET_ENCRYPTION_KEY` | All encryption, and the first decryption attempt |
| `USER_SECRET_ENCRYPTION_KEY_PREVIOUS` (optional) | Decryption fallback only; never used to encrypt |

Both the API (`apps/api/src/lib/secret-encryption.ts`) and the Lambda worker
(`apps/worker/worker_python/pipeline/user_secret_envelope.py`, loaded from SSM
`/videoq/prod/app` by `secrets_bootstrap.py`) try the current key first, then
the previous key. The AES-GCM additional data (purpose) is unchanged, so a
ciphertext from one row can still not be replayed into another. When the
variable is absent or empty, behavior is identical to the single-key setup
(dev and on-prem need no change).

## Stored ciphertexts covered

| Report key | Location | AAD / purpose rebuilt from |
| --- | --- | --- |
| `users.searchapi_api_key` | `users.searchapi_api_key_encrypted` (`v1`) | none (v1 has no AAD) |
| `lti_tool_keys.key_ring` | `lti_tool_keys.encrypted_key_ring` (`v2`) | constant `videoq:lti-tool-keys:v1` |
| `lti_credentials.classroom_account` | `lti_credentials` kind `classroom-account`, `$.envelope` | `classroom-account:<row id>` |
| `lti_credentials.classroom_session` | kind `session` with `transport: classroom`, `$.classroom.accountEnvelope` | `classroom-session:<row id>` |
| `lti_credentials.teaching_classroom_proof` | kind `teaching-connect` with `classroomProof`, `$.classroomProof.accountEnvelope` | constant `teaching-classroom` |

LTI sessions and Moodle teaching tickets contain no ciphertext and are not
counted. A row whose ciphertext location or AAD cannot be rebuilt is counted as
`unrebuildable`; a row neither key can open is `undecryptable`. Neither is
modified. (`lti_credentials` rows are short-lived; such rows normally expire.)

## Re-encryption command (D1)

`apps/api/scripts/d1-rotate-user-secrets.ts` connects to the remote D1 database
through a temporary wrangler platform proxy (the same pattern as
`d1-write-fence.ts`). It reads the keys from an operator-owned `0600` file
outside the repository:

```json
{"current":"<new key>","previous":"<old key>"}
```

```bash
cd apps/api
# Read-only: counts what still needs the old key.
npm run db:d1:rotate-user-secrets -- --mode dry-run --keys /secure/rotation-keys.json \
  --account-id <cloudflare account id> --database-name videoq-prod-db \
  --database-id 587bd210-6d9d-4f32-abb7-a490013e65d3
# Writes: compare-and-swap per row; safe to re-run.
npm run db:d1:rotate-user-secrets -- --mode apply --keys /secure/rotation-keys.json \
  --account-id <cloudflare account id> --database-name videoq-prod-db \
  --database-id 587bd210-6d9d-4f32-abb7-a490013e65d3 \
  --confirm-database 587bd210-6d9d-4f32-abb7-a490013e65d3
```

Output is JSON counts per kind (`scanned`, `current`, `previous`, `rotated`,
`conflicted`, `undecryptable`, `unrebuildable`) plus `remainingPrevious`. Key
material, ciphertext and plaintext are never printed. `apply` exits with code 2
while `remainingPrevious > 0` (for example a concurrent update caused a
`conflicted` row); re-run it. Rows already on the current key are left
untouched, so the command is idempotent.

## Switch order

Do not skip or reorder steps: if any reader lacks the key that wrote a row,
that row becomes unreadable.

1. **Deploy this code** to the API Worker (`videoq-api`, wrangler env
   `production`) and the Lambda worker. With no `_PREVIOUS` set, nothing changes.
2. **Set `USER_SECRET_ENCRYPTION_KEY_PREVIOUS` = old key** on the API
   (`wrangler secret put USER_SECRET_ENCRYPTION_KEY_PREVIOUS --env production`)
   and in the SSM `/videoq/prod/app` JSON for Lambda. Lambda reads SSM at cold
   start: publish a new version / force a cold start so every container has it.
   Readers now accept both keys while still writing with the old one.
3. **Set `USER_SECRET_ENCRYPTION_KEY` = new key, Lambda first, then the API.**
   Update the SSM JSON and force cold starts so every Lambda container has
   current = new / previous = old *before* the API starts writing with the new
   key; otherwise a warm Lambda (current = previous = old) cannot read a
   `users.searchapi_api_key` the API just re-saved. Lambda never encrypts, so
   switching it first is safe. Then `wrangler secret put
   USER_SECRET_ENCRYPTION_KEY --env production`. New writes use the new key;
   old rows still decrypt through `_PREVIOUS`.
4. **Run the re-encryption**: `--mode dry-run`, then `--mode apply`. The keys
   file `current` must be byte-identical to the key now deployed as
   `USER_SECRET_ENCRYPTION_KEY` (and `previous` to `_PREVIOUS`); a different
   `current` would re-encrypt rows to a key no reader has. In the dry-run,
   rows written after step 3 must show up as `current`.
5. **Verify**: run `--mode dry-run` again and confirm `remainingPrevious` is `0`
   (every kind has `previous: 0`). Investigate any `undecryptable` or
   `unrebuildable` counts before continuing; those rows were not readable with
   the old key either, or will become unreadable when `_PREVIOUS` is removed.
6. **Remove `USER_SECRET_ENCRYPTION_KEY_PREVIOUS`** from the API
   (`wrangler secret delete ... --env production`) and from SSM, then cold-start
   Lambda. Destroy the old key from the private keys file and any other store.

Rollback before step 6: swap the two values back (current = old, previous = new)
and re-run the command; it re-encrypts in the other direction. Swap Lambda
(SSM + cold start) before the API, as in step 3.

## On-prem edition

The Node runtime accepts `USER_SECRET_ENCRYPTION_KEY_PREVIOUS` (validated as a
32-byte base64url key when set), so the decrypt fallback works there too. The
re-encryption command targets D1 only; on-prem PostgreSQL installations should
not start a rotation until a PostgreSQL runner exists. Leaving the variable
unset keeps the current single-key behavior.
