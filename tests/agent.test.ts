import {describe, expect, it} from "bun:test";
import {tool} from "ai";
import {z} from "zod";
import {
    buildToolSet,
    ConversationStore,
    stripReasoningContentFromMessages,
} from "../src/agents/helpers.ts";
import {currentTimeTool} from "../src/agents/tools/time.ts";

describe("stripReasoningContentFromMessages", () => {
    it("strips reasoning fields from assistant messages", () => {
        const payload = {
            model: "test-model",
            messages: [
                {role: "user", content: "hi"},
                {
                    role: "assistant",
                    content: "hello",
                    reasoning_content: "secret",
                    reasoning: "hidden",
                },
            ],
        };
        const cleaned = stripReasoningContentFromMessages(payload);
        const messages = cleaned.messages as Record<string, unknown>[];
        expect(messages[1]).toEqual({role: "assistant", content: "hello"});
    });
});

describe("buildToolSet", () => {
    it("omits null entries", () => {
        const dummy = tool({
            description: "dummy",
            inputSchema: z.object({}),
            execute: async () => "ok",
        });
        const set = buildToolSet({a: dummy, b: null});
        expect(Object.keys(set)).toEqual(["a"]);
    });
});

describe("ConversationStore", () => {
    it("enforces LRU eviction, TTL expiration, and turn resets", () => {
        const store = new ConversationStore({
            maxChannels: 2,
            ttlMs: 1000,
            maxTurnsPerEpoch: 2,
        });

        store.prepareTurn("c1", 100);
        store.commitMessages("c1", [{role: "user", content: "1"}], 100);

        store.prepareTurn("c2", 101);
        store.commitMessages("c2", [{role: "user", content: "2"}], 101);

        // Touch c1 so c2 is evicted when c3 arrives
        store.prepareTurn("c1", 102);
        store.prepareTurn("c3", 103);
        store.commitMessages("c3", [{role: "user", content: "3"}], 103);

        expect(store.size).toBe(2);
        expect(store.getHistory("c2", 104)).toEqual([]);
        expect(store.getHistory("c1", 104)).toHaveLength(1);

        // TTL expiration
        expect(store.getHistory("c1", 2000)).toEqual([]);
    });
});

describe("currentTimeTool", () => {
    it("returns formatted time JSON", async () => {
        const out = await currentTimeTool.execute!(
            {locale: "zh-TW", timeZone: "Asia/Taipei"},
            {toolCallId: "t1", messages: []} as never,
        );
        const parsed = JSON.parse(String(out));
        expect(parsed.timeZone).toBe("Asia/Taipei");
        expect(typeof parsed.iso).toBe("string");
    });
});
