import { describe, expect, it, vi } from 'vitest';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { callRagEvidenceTool } from '../src/lib/rag-mcp-tools';

const options = () => ({ addSource: vi.fn(), collectContext: vi.fn(), selectedVideoIds: () => [61] });

describe('MCP execution progress boundary', () => {
  it('does not start usage when the selected-video guard rejects before dispatch', async () => {
    const callTool = vi.fn();
    const progress = vi.fn();
    await expect(callRagEvidenceTool({ callTool } as unknown as Client, new AbortController().signal,
      'search_scenes', { query: 'GPT', video_ids: [60] }, options(), undefined, false, progress))
      .rejects.toMatchObject({ name: 'LlmProviderError' });
    expect(callTool).not.toHaveBeenCalled();
    expect(progress).not.toHaveBeenCalled();
  });

  it('does not start usage for an already cancelled operation', async () => {
    const controller = new AbortController();
    controller.abort();
    const callTool = vi.fn();
    const progress = vi.fn();
    await expect(callRagEvidenceTool({ callTool } as unknown as Client, controller.signal,
      'search_scenes', { query: 'GPT' }, options(), undefined, false, progress)).rejects.toThrow();
    expect(callTool).not.toHaveBeenCalled();
    expect(progress).not.toHaveBeenCalled();
  });

  it.each([false, true])('tracks an actual MCP dispatch and its error result (isError=%s)', async isError => {
    const progress = vi.fn();
    const callTool = vi.fn().mockImplementation(() => {
      expect(progress).toHaveBeenCalledExactlyOnceWith('running');
      return { isError, structuredContent: isError ? undefined : { result: 'Evidence' } };
    });
    await callRagEvidenceTool({ callTool } as unknown as Client, new AbortController().signal,
      'search_scenes', { query: 'GPT' }, options(), undefined, false, progress);
    expect(callTool).toHaveBeenCalledTimes(1);
    expect(progress.mock.calls.map(([status]) => status)).toEqual(['running', isError ? 'error' : 'complete']);
  });

  it('preserves an actual backend failure as a failed execution', async () => {
    const progress = vi.fn();
    const callTool = vi.fn().mockRejectedValue(new Error('Backend failed'));
    await expect(callRagEvidenceTool({ callTool } as unknown as Client, new AbortController().signal,
      'search_scenes', { query: 'GPT' }, options(), undefined, false, progress)).rejects.toThrow('Backend failed');
    expect(progress.mock.calls.map(([status]) => status)).toEqual(['running', 'error']);
  });
});
