import { LmsSyncError } from '../application/lms-sync-error';
import { pairingProofMatches, validPairingAuthentication } from '../domain/lms/pairing-exchange';
import {z} from 'zod';
import {isPublicHttpsUrl} from './public-https-url';
import {materialsServiceSchema} from './lms-contracts';
export const moodleUrlSchema = z.url().max(2048).refine(value => {
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash && isPublicHttpsUrl(value);
}, "A public HTTPS Moodle URL (port 443) is required").transform(value => value.replace(/\/+$/, ""));
const codeChallengeSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const pairingRequestSchema = z.object({ moodleUrl: moodleUrlSchema, codeChallenge: codeChallengeSchema.optional() }).strict();
export async function pairingCodeChallenge(verifier: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  return btoa(String.fromCharCode(...hash)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export async function requireProof(challenge: unknown, verifier?: string, mode: 'legacy' | 'materials' = 'legacy'): Promise<void> {
  if (!await pairingProofMatches(challenge,verifier,pairingCodeChallenge,mode)) {
    throw new LmsSyncError(401, "INVALID_PAIRING_CODE");
  }
}
export const pairingExchangeSchema = z.object({
  secret: z.string().regex(/^[a-f0-9]{64}$/), issuer: moodleUrlSchema,
  clientId: z.string().trim().min(1).max(255), deploymentId: z.string().regex(/^[1-9][0-9]{0,17}$/),
  syncToken: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  mode: z.enum(["legacy", "materials"]).default("legacy"),
  codeVerifier: z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/).optional(),
  materialsService: materialsServiceSchema.optional(),
}).strict().refine(value => validPairingAuthentication(value,(endpoint,issuer)=>new URL(endpoint).origin===new URL(issuer).origin), "Invalid connection authentication mode");
export const pairingPayloadSchema = z.object({ ownerUserId: z.string().min(1), moodleUrl: moodleUrlSchema, mode: z.enum(["legacy", "materials"]).default("legacy"), codeChallenge: codeChallengeSchema.optional() });
export { PAIRING_SECONDS } from '../domain/lms/moodle-pairing';
