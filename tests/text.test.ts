import {describe, expect, it} from "bun:test";
import {
    buildMessageChunks,
    parseMarkdown,
    sliceContent,
} from "../src/utils/text.ts";

describe("sliceContent", () => {
    it("returns empty array for empty content or non-positive maxLength", () => {
        expect(sliceContent("", 100)).toEqual([]);
        expect(sliceContent("hello", 0)).toEqual([]);
    });

    it("splits long plain text within maxLength", () => {
        const text = Array.from({length: 8}, (_, i) => `line-${i}`).join("\n");
        const chunks = sliceContent(text, 20);
        expect(chunks.length).toBeGreaterThan(1);
        for (const chunk of chunks) {
            expect(chunk.length).toBeLessThanOrEqual(20);
        }
    });
});

describe("parseMarkdown and buildMessageChunks", () => {
    it("parses alternating text and fenced code block segments", () => {
        const md = "intro\n```ts\nconst a = 1;\n```\noutro";
        expect(parseMarkdown(md)).toEqual([
            {type: "text", content: "intro"},
            {type: "code", content: "```ts\nconst a = 1;\n```"},
            {type: "text", content: "outro"},
        ]);
    });

    it("splits paragraphs on double newlines while keeping code blocks intact", () => {
        const md = "part 1\n\npart 2\n\n```ts\nconst a = 1;\n\nconst b = 2;\n```";
        expect(buildMessageChunks(md, 1900, Infinity)).toEqual([
            "part 1",
            "part 2",
            "```ts\nconst a = 1;\n\nconst b = 2;\n```",
        ]);
    });

    it("slices oversized code blocks with balanced fences", () => {
        const codeLines = Array.from({length: 10}, (_, i) => `const x${i} = ${i};`).join("\n");
        const md = `start\n\n\`\`\`ts\n${codeLines}\n\`\`\`\n\nend`;
        const chunks = buildMessageChunks(md, 80, Infinity);
        expect(chunks.length).toBeGreaterThan(2);
        for (const chunk of chunks) {
            expect(chunk.length).toBeLessThanOrEqual(80);
            const fences = (chunk.match(/```/g) || []).length;
            expect(fences % 2).toBe(0);
        }
    });
});
