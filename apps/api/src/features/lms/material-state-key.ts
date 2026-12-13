import { sha256Hex } from '../../shared/crypto';

/** Preserve deployed keys for delimiter-free IDs; encode opaque IDs unambiguously. */
export function materialStateKey(prefix: string, ...parts: (string | number)[]) {
  return sha256Hex(parts.every(part => !String(part).includes(':'))
    ? prefix + parts.join(':') : JSON.stringify([prefix, ...parts]));
}
