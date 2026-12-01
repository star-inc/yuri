import {
    ToolLoopAgent,
    stepCountIs,
    type ToolSet,
} from "ai";
import {createOpenAICompatible} from "@ai-sdk/openai-compatible";

import {
    buildToolSet,
    stripReasoningContentFromMessages,
} from "./helpers.ts";
import {baseToolSet} from "./tools/index.ts";

const DEFAULT_MAX_STEPS = Number(process.env.AGENT_MAX_STEPS) || 10;

export interface YuriAgentConfig {
    model: string;
    apiKey: string;
    baseURL?: string;
    temperature?: number;
    systemPrompt: string;
    maxSteps?: number;
    extraTools?: ToolSet;
}

/**
 * Create a Vercel AI SDK ToolLoopAgent configured with OpenAI-compatible
 * reasoning sanitization and registered tools.
 * @param {YuriAgentConfig} config The agent configuration.
 * @return {ToolLoopAgent} The configured ToolLoopAgent instance.
 */
export function createYuriAgent(config: YuriAgentConfig) {
    const provider = createOpenAICompatible({
        name: "openai-compatible",
        baseURL: config.baseURL || "https://api.openai.com/v1",
        apiKey: config.apiKey,
        transformRequestBody: stripReasoningContentFromMessages,
    });

    const tools: ToolSet = buildToolSet({
        ...baseToolSet,
        ...(config.extraTools ?? {}),
    });

    return new ToolLoopAgent({
        model: provider(config.model),
        instructions: config.systemPrompt,
        tools,
        temperature: config.temperature,
        stopWhen: stepCountIs(config.maxSteps ?? DEFAULT_MAX_STEPS),
    });
}
