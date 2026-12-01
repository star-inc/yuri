import type {ModelMessage, ToolSet} from "ai";

export interface ConversationEntry {
    messages: ModelMessage[];
    turns: number;
    lastAccessedAt: number;
}

export interface ConversationStoreOptions {
    maxChannels?: number;
    ttlMs?: number;
    maxTurnsPerEpoch?: number;
}

/**
 * Bounded, TTL-aware in-memory conversation store with LRU eviction.
 */
export class ConversationStore {
    private readonly entries = new Map<string, ConversationEntry>();
    private readonly maxChannels: number;
    private readonly ttlMs: number;
    private readonly maxTurnsPerEpoch: number;

    /**
     * Create a new ConversationStore.
     * @param {ConversationStoreOptions} options Store limits and TTL config.
     */
    constructor(options: ConversationStoreOptions = {}) {
        this.maxChannels = options.maxChannels ?? 500;
        this.ttlMs = options.ttlMs ?? 2 * 60 * 60 * 1000;
        this.maxTurnsPerEpoch = options.maxTurnsPerEpoch ?? 30;
    }

    /**
     * Remove expired entries and evict least-recently-used channels.
     * @param {number} now Current timestamp in milliseconds.
     */
    prune(now: number = Date.now()): void {
        for (const [key, entry] of this.entries) {
            if (now - entry.lastAccessedAt > this.ttlMs) {
                this.entries.delete(key);
            }
        }
        while (this.entries.size > this.maxChannels) {
            const oldestKey = this.entries.keys().next().value;
            if (oldestKey === undefined) break;
            this.entries.delete(oldestKey);
        }
    }

    /**
     * Begin a new turn, pruning stale entries and refreshing LRU order.
     * @param {string} channelId Channel or session identifier.
     * @param {number} now Current timestamp in milliseconds.
     * @return {ModelMessage[]} Snapshot of prior messages for this turn.
     */
    prepareTurn(channelId: string, now: number = Date.now()): ModelMessage[] {
        this.prune(now);
        const existing = this.entries.get(channelId);
        if (!existing || existing.turns >= this.maxTurnsPerEpoch) {
            this.entries.delete(channelId);
            this.entries.set(channelId, {
                messages: [],
                turns: 1,
                lastAccessedAt: now,
            });
            this.prune(now);
            return [];
        }

        this.entries.delete(channelId);
        existing.turns += 1;
        existing.lastAccessedAt = now;
        this.entries.set(channelId, existing);
        return [...existing.messages];
    }

    /**
     * Persist the updated message list after a successful model response.
     * @param {string} channelId Channel or session identifier.
     * @param {ModelMessage[]} messages Complete updated message array.
     * @param {number} now Current timestamp in milliseconds.
     */
    commitMessages(
        channelId: string,
        messages: ModelMessage[],
        now: number = Date.now(),
    ): void {
        const existing = this.entries.get(channelId);
        const turns = existing?.turns ?? 1;
        this.entries.delete(channelId);
        this.entries.set(channelId, {
            messages,
            turns,
            lastAccessedAt: now,
        });
        this.prune(now);
    }

    /**
     * Reset conversation history for a channel.
     * @param {string} channelId Channel or session identifier.
     */
    reset(channelId: string): void {
        this.entries.delete(channelId);
    }

    /**
     * Read current stored messages for a channel.
     * @param {string} channelId Channel or session identifier.
     * @param {number} now Current timestamp in milliseconds.
     * @return {ModelMessage[]} Stored message array.
     */
    getHistory(channelId: string, now: number = Date.now()): ModelMessage[] {
        const entry = this.entries.get(channelId);
        if (!entry) return [];
        if (now - entry.lastAccessedAt > this.ttlMs) {
            this.entries.delete(channelId);
            return [];
        }
        return [...entry.messages];
    }

    /**
     * Number of active channels currently stored.
     * @return {number} Active channel count.
     */
    get size(): number {
        return this.entries.size;
    }
}

/**
 * Strip reasoning fields from assistant messages in outgoing request bodies.
 * @param {Record<string, unknown>} args Outgoing OpenAI-compatible payload.
 * @return {Record<string, unknown>} Sanitized request payload.
 */
export function stripReasoningContentFromMessages(
    args: Record<string, unknown>,
): Record<string, unknown> {
    if (!Array.isArray(args.messages)) {
        return args;
    }

    return {
        ...args,
        messages: args.messages.map((msg: unknown) => {
            if (
                typeof msg === "object" &&
                msg !== null &&
                "role" in msg &&
                (msg as {role?: unknown}).role === "assistant"
            ) {
                const cleaned = {...(msg as Record<string, unknown>)};
                delete cleaned.reasoning_content;
                delete cleaned.reasoning;
                return cleaned;
            }
            return msg;
        }),
    };
}

/**
 * Assemble a ToolSet object while filtering out unconfigured (null) tools.
 * @param {Record<string, unknown>} entries Tool map entries.
 * @return {ToolSet} Filtered ToolSet containing only active tools.
 */
export function buildToolSet(
    entries: Record<string, ToolSet[string] | null>,
): ToolSet {
    const result: ToolSet = {};
    for (const [name, definition] of Object.entries(entries)) {
        if (definition) {
            result[name] = definition;
        }
    }
    return result;
}
