import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { commonSkillContent, commonSkillEntry } from '../src/features/mcp/common-skill.generated';

describe('common development skill distribution artifact', () => {
  it('ships exactly the maintained source with a complete verifiable manifest', () => {
    const source = readFileSync(new URL('../skills/videoq-informed-development/SKILL.md', import.meta.url), 'utf8');
    expect(commonSkillContent).toBe(source);
    expect(commonSkillEntry.frontmatter).toEqual(parse(source.split('---\n')[1]));
    expect(commonSkillEntry.uri).toBe(`skill://${commonSkillEntry.frontmatter.name}/SKILL.md`);
    expect(commonSkillEntry.resources).toEqual([{
      uri: commonSkillEntry.uri,
      digest: `sha256:${createHash('sha256').update(source).digest('hex')}`,
      size: Buffer.byteLength(source),
    }]);
    execFileSync(process.execPath, ['scripts/build-common-skill.mjs', '--check']);
  });
});
