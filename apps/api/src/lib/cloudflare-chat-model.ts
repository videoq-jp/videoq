import { ChatCloudflareWorkersAI, type ChatCloudflareWorkersAICallOptions, type ChatCloudflareWorkersAIParams } from '@videoq-jp/langchainjs-cloudflare';
import { AIMessageChunk, isAIMessage, type BaseMessage } from '@langchain/core/messages';
import { ChatGenerationChunk, type ChatResult } from '@langchain/core/outputs';
import type { CallbackManagerForLLMRun } from '@langchain/core/callbacks/manager';
import type { AnswerCostLedger } from './answer-cost-ledger';
import { LlmProviderError } from './openai';
import { deadlineSignal } from './request-timeout';

/** VideoQ policy only. Native requests, reasoning/tool conversion and SSE decoding
 * belong to the published Cloudflare integration. */
export class VideoQCloudflareChatModel extends ChatCloudflareWorkersAI {
  constructor(params: ChatCloudflareWorkersAIParams, private readonly policy: {
    timeoutMs: number; separateToolSchema: boolean; costLedger?: AnswerCostLedger;
    purpose: 'answer_model' | 'skill_generation' | 'conversation_summary';
  }) { super(params); }

  private options(options: ChatCloudflareWorkersAICallOptions): ChatCloudflareWorkersAICallOptions {
    return { ...options, signal: deadlineSignal(this.policy.timeoutMs, options.signal) };
  }
  private repair(result: ChatResult): ChatResult {
    for (const generation of result.generations) {
      // Serving workaround for cloudflare/ai#695, scoped to our search tool.
      if (!isAIMessage(generation.message)) continue;
      for (const call of generation.message.tool_calls ?? []) {
        if (call.name === 'search_scenes' && (call.args.video_ids === 'null' || call.args.video_ids === 'None')) call.args.video_ids = null;
      }
    }
    return result;
  }
  private async trackedGenerate(messages: BaseMessage[], options: ChatCloudflareWorkersAICallOptions): Promise<ChatResult> {
    const call = this.policy.costLedger?.begin(this.policy.purpose, this.model);
    try {
      const result = this.repair(await super._generate(messages, options));
      call?.complete(result.llmOutput?.usage);
      return result;
    } catch (error) {
      if (options.signal?.aborted) { call?.interrupt(); options.signal.throwIfAborted(); }
      call?.fail(); throw error;
    }
  }
  private async decide(messages: BaseMessage[], options: ChatCloudflareWorkersAICallOptions): Promise<ChatResult | undefined> {
    if (!this.policy.separateToolSchema || !options.tools?.length || !options.response_format) return;
    const result = await this.trackedGenerate(messages, { ...options, response_format: undefined });
    const message = result.generations[0]?.message;
    if (!message || !isAIMessage(message) || message.invalid_tool_calls?.length || !['stop', 'tool_calls'].includes(String(message.response_metadata.finish_reason))) throw new LlmProviderError('Local tool decision refused or incomplete.');
    if (message.tool_calls?.length) {
      // Tool preambles are not terminal structured answers.
      message.content = '';
      return result;
    }
    return undefined;
  }
  override async _generate(messages: BaseMessage[], options: this['ParsedCallOptions']): Promise<ChatResult> {
    const bounded = this.options(options);
    const decision = await this.decide(messages, bounded);
    if (decision) return decision;
    return this.trackedGenerate(messages, this.policy.separateToolSchema && bounded.response_format
      ? { ...bounded, tools: undefined, tool_choice: undefined } : bounded);
  }
  override async *_streamResponseChunks(messages: BaseMessage[], options: this['ParsedCallOptions'], runManager?: CallbackManagerForLLMRun): AsyncGenerator<ChatGenerationChunk> {
    const bounded = this.options(options);
    const decision = await this.decide(messages, bounded);
    if (decision) {
      const message = decision.generations[0].message;
      if (!isAIMessage(message)) throw new LlmProviderError("Invalid tool decision");
      yield new ChatGenerationChunk({text:'',message:new AIMessageChunk({content:'',tool_calls:message.tool_calls,
        tool_call_chunks:message.tool_calls?.map((call,index)=>({name:call.name,id:call.id,args:JSON.stringify(call.args),index,type:'tool_call_chunk'})),
        response_metadata:message.response_metadata,usage_metadata:message.usage_metadata})});
      return;
    }
    const call = this.policy.costLedger?.begin(this.policy.purpose, this.model);
    let usage: unknown;
    try {
      for await (const chunk of super._streamResponseChunks(messages, this.policy.separateToolSchema && bounded.response_format
        ? {...bounded, tools:undefined, tool_choice:undefined} : bounded, runManager)) {
        if (isAIMessage(chunk.message) && chunk.message.usage_metadata) {
          const value=chunk.message.usage_metadata;
          usage={prompt_tokens:value.input_tokens,completion_tokens:value.output_tokens,total_tokens:value.total_tokens};
        }
        yield chunk;
      }
      call?.complete(usage);
    } catch(error) {
      if(bounded.signal?.aborted) {call?.interrupt(usage);bounded.signal.throwIfAborted();}
      call?.fail(usage);throw error;
    }
  }
}
