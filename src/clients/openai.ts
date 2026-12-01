// openai is a client for the OpenAI-compatible AI provider

import type {ModelMessage} from "ai";

import {ConversationStore} from "../agents/helpers.ts";
import {createYuriAgent} from "../agents/yuri.ts";

const {
    OPENAI_BASE_URL: baseUrl,
    OPENAI_API_KEY: apiKey,
    OPENAI_CHAT_MODEL: chatModel,
    OPENAI_TEMPERATURE: rawTemperature,
    SYSTEM_PROMPT: systemPrompt,
} = process.env;

if (!apiKey || !chatModel || !systemPrompt) {
    throw new Error(
        "Missing OPENAI_API_KEY, OPENAI_CHAT_MODEL, " +
        "or SYSTEM_PROMPT environment variables",
    );
}

const resolvedApiKey: string = apiKey;
const resolvedChatModel: string = chatModel;
const resolvedSystemPrompt: string = systemPrompt;

const parsedTemperature = rawTemperature !== undefined ?
    Number(rawTemperature) :
    undefined;
const temperature = parsedTemperature !== undefined &&
        Number.isFinite(parsedTemperature) ?
    parsedTemperature :
    undefined;

const AGENT_TIMEOUT_MS = Number(process.env.AGENT_TIMEOUT_MS) || 60_000;
const EMPTY_RESPONSE_FALLBACK =
    "I'm speechless at the moment, please try again later.";

const conversationStore = new ConversationStore({
    maxChannels: Number(process.env.AGENT_MAX_CHANNELS) || 500,
    ttlMs: Number(process.env.AGENT_CONVERSATION_TTL_MS) || 2 * 60 * 60 * 1000,
    maxTurnsPerEpoch: 30,
});

/**
 * Reset the in-memory conversation history for a channel.
 * @param {string} chatId Channel or session identifier.
 */
export function resetConversation(chatId: string): void {
    conversationStore.reset(chatId);
}

/**
 * Read the current in-memory message history for a channel.
 * @param {string} chatId Channel or session identifier.
 * @return {ModelMessage[]} Stored message array.
 */
export function getConversationHistory(chatId: string): ModelMessage[] {
    return conversationStore.getHistory(chatId);
}

/**
 * Chat with the AI via the Vercel AI SDK ToolLoopAgent.
 * @param {string} chatId The chat ID to maintain conversation context.
 * @param {string} prompt The prompt to send to the AI.
 * @return {Promise<string>} The response text from the AI.
 */
export async function chatWithAI(
    chatId: string,
    prompt: string,
): Promise<string> {
    const history = conversationStore.prepareTurn(chatId);
    const agent = createYuriAgent({
        model: resolvedChatModel,
        apiKey: resolvedApiKey,
        baseURL: baseUrl,
        temperature,
        systemPrompt: resolvedSystemPrompt,
    });

    const userMessage: ModelMessage = {role: "user", content: prompt};
    const streamResult = await agent.stream({
        messages: [...history, userMessage],
        abortSignal: AbortSignal.timeout(AGENT_TIMEOUT_MS),
    });

    const [rawText, response] = await Promise.all([
        streamResult.text,
        streamResult.response,
    ]);

    conversationStore.commitMessages(chatId, [
        ...history,
        userMessage,
        ...response.messages,
    ]);

    const replyText = rawText.trim();
    return replyText || EMPTY_RESPONSE_FALLBACK;
}

/**
 * Stream incremental AI response deltas while maintaining conversation memory.
 * @param {string} chatId The chat ID to maintain conversation context.
 * @param {string} prompt The prompt to send to the AI.
 * @yields {string} Incremental text delta strings.
 * @return {Promise<string>} The final trimmed response text.
 */
export async function* chatWithAIStream(
    chatId: string,
    prompt: string,
): AsyncGenerator<string, string, void> {
    const history = conversationStore.prepareTurn(chatId);
    const agent = createYuriAgent({
        model: resolvedChatModel,
        apiKey: resolvedApiKey,
        baseURL: baseUrl,
        temperature,
        systemPrompt: resolvedSystemPrompt,
    });

    const userMessage: ModelMessage = {role: "user", content: prompt};
    const streamResult = await agent.stream({
        messages: [...history, userMessage],
        abortSignal: AbortSignal.timeout(AGENT_TIMEOUT_MS),
    });

    let accumulated = "";
    for await (const delta of streamResult.textStream) {
        if (delta) {
            accumulated += delta;
            yield delta;
        }
    }

    const response = await streamResult.response;
    conversationStore.commitMessages(chatId, [
        ...history,
        userMessage,
        ...response.messages,
    ]);

    const finalText = accumulated.trim();
    return finalText || EMPTY_RESPONSE_FALLBACK;
}
