export interface MarkdownSegment {
    type: "text" | "code";
    content: string;
}

/**
 * Slice plain text into snippets not exceeding `maxLength`.
 * @param {string} content The text content to slice.
 * @param {number} maxLength Maximum character length per snippet.
 * @param {string} separator Line separator used to split content.
 * @return {string[]} Array of sliced snippets.
 */
export function sliceContent(
    content: string,
    maxLength: number,
    separator: string = "\n",
): string[] {
    if (maxLength <= 0 || !content) return [];

    const snippets: string[] = [];
    let current = "";

    const flushCurrent = () => {
        const trimmed = current.trim();
        if (trimmed) snippets.push(trimmed);
        current = "";
    };

    const splitIntoChunks = (str: string) => {
        for (let i = 0; i < str.length; i += maxLength) {
            const part = str.slice(i, i + maxLength).trim();
            if (part) snippets.push(part);
        }
    };

    const lines = content.split(separator);
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i] ?? "";
        const isLast = i === lines.length - 1;
        const lineWithSep = isLast ? line : line + separator;

        if (!current && lineWithSep.length > maxLength) {
            splitIntoChunks(lineWithSep);
            continue;
        }

        if (!current || current.length + lineWithSep.length <= maxLength) {
            current = current ? current + lineWithSep : lineWithSep;
        } else {
            flushCurrent();
            if (lineWithSep.length <= maxLength) {
                current = lineWithSep;
            } else {
                splitIntoChunks(lineWithSep);
            }
        }
    }

    flushCurrent();
    return snippets;
}

/**
 * Parse markdown content into alternating text and fenced code block segments.
 * @param {string} content Raw markdown text.
 * @return {MarkdownSegment[]} Array of parsed segments.
 */
export function parseMarkdown(content: string): MarkdownSegment[] {
    const segments: MarkdownSegment[] = [];
    const lines = content.split("\n");
    let currentLines: string[] = [];
    let inCodeBlock = false;
    let codeBlockTicks = "";

    for (const line of lines) {
        if (!inCodeBlock) {
            const match = line.match(/^(\s*)(`{3,})([^`]*)$/);
            if (match) {
                if (currentLines.length > 0) {
                    segments.push({
                        type: "text",
                        content: currentLines.join("\n"),
                    });
                    currentLines = [];
                }
                inCodeBlock = true;
                codeBlockTicks = match[2] ?? "";
                currentLines.push(line);
            } else {
                currentLines.push(line);
            }
        } else {
            const match = line.match(/^(\s*)(`{3,})\s*$/);
            if (match && (match[2] ?? "").length >= codeBlockTicks.length) {
                currentLines.push(line);
                segments.push({
                    type: "code",
                    content: currentLines.join("\n"),
                });
                currentLines = [];
                inCodeBlock = false;
                codeBlockTicks = "";
            } else {
                currentLines.push(line);
            }
        }
    }

    if (currentLines.length > 0) {
        segments.push({
            type: inCodeBlock ? "code" : "text",
            content: currentLines.join("\n"),
        });
    }

    return segments;
}

/**
 * Slice a single fenced code block line-by-line while preserving fences.
 * @param {string} codeBlock The fenced code block content.
 * @param {number} maxLength Maximum character length per chunk.
 * @return {string[]} Array of sliced fenced code block chunks.
 */
function sliceCodeBlock(codeBlock: string, maxLength: number): string[] {
    const lines = codeBlock.split("\n");
    if (lines.length <= 2) {
        return sliceContent(codeBlock, maxLength);
    }

    const opening = lines[0] ?? "```";
    const closing = lines[lines.length - 1] ?? "```";
    const wrapLen = opening.length + 1 + closing.length + 1;

    if (wrapLen >= maxLength) {
        return sliceContent(codeBlock, maxLength);
    }

    const innerMaxLength = maxLength - wrapLen;
    const bodyLines = lines.slice(1, -1);
    const chunks: string[] = [];
    let currentBody: string[] = [];
    let currentBodyLen = 0;

    const flushBody = () => {
        if (currentBody.length === 0) return;
        chunks.push(`${opening}\n${currentBody.join("\n")}\n${closing}`);
        currentBody = [];
        currentBodyLen = 0;
    };

    for (const line of bodyLines) {
        if (line.length > innerMaxLength) {
            flushBody();
            for (let i = 0; i < line.length; i += innerMaxLength) {
                const part = line.slice(i, i + innerMaxLength);
                chunks.push(`${opening}\n${part}\n${closing}`);
            }
            continue;
        }

        const delimiterLen = currentBody.length > 0 ? 1 : 0;
        if (currentBodyLen + delimiterLen + line.length > innerMaxLength) {
            flushBody();
        }

        currentBody.push(line);
        currentBodyLen += (currentBody.length > 1 ? 1 : 0) + line.length;
    }

    flushBody();
    return chunks;
}

/**
 * Group markdown atoms into chunks not exceeding `maxLength`.
 * @param {MarkdownSegment[]} atoms Parsed text and code atoms.
 * @param {number} maxLength Maximum character length per chunk.
 * @return {string[]} Grouped chunks.
 */
function groupAtoms(atoms: MarkdownSegment[], maxLength: number): string[] {
    const chunks: string[] = [];
    let currentChunk: MarkdownSegment[] = [];
    let currentLen = 0;

    const flush = () => {
        if (currentChunk.length === 0) return;
        chunks.push(currentChunk.map((item) => item.content).join("\n\n"));
        currentChunk = [];
        currentLen = 0;
    };

    for (const atom of atoms) {
        const atomLen = atom.content.length;

        if (atomLen > maxLength) {
            flush();
            if (atom.type === "code") {
                chunks.push(...sliceCodeBlock(atom.content, maxLength));
            } else {
                chunks.push(...sliceContent(atom.content, maxLength));
            }
            continue;
        }

        const delimiterLen = currentChunk.length > 0 ? 2 : 0;
        if (currentLen + delimiterLen + atomLen > maxLength) {
            flush();
        }

        currentChunk.push(atom);
        currentLen += (currentChunk.length > 1 ? 2 : 0) + atomLen;
    }

    flush();
    return chunks;
}

/**
 * Split content into at most `limit` message chunks suitable for chat delivery.
 * Preserves fenced code blocks and splits paragraphs naturally on `\n\n`.
 * @param {string} content The message content to split.
 * @param {number} maxLength Maximum character length per message.
 * @param {number} limit Maximum number of messages (Infinity for no cap).
 * @return {string[]} Array of message strings, each <= maxLength.
 */
export function buildMessageChunks(
    content: string,
    maxLength: number,
    limit: number = Infinity,
): string[] {
    if (maxLength <= 0 || !content || !content.trim()) {
        return [];
    }

    const segments = parseMarkdown(content);
    const atoms: MarkdownSegment[] = [];

    for (const seg of segments) {
        if (seg.type === "code") {
            atoms.push(seg);
        } else {
            const parts = seg.content.split("\n\n");
            for (const part of parts) {
                const trimmed = part.trim();
                if (trimmed) {
                    atoms.push({type: "text", content: trimmed});
                }
            }
        }
    }

    let raw: string[];
    if (content.length > maxLength) {
        raw = groupAtoms(atoms, maxLength);
    } else {
        raw = atoms.map((a) => a.content);
        if (raw.length === 0) {
            const trimmed = content.trim();
            if (trimmed) {
                raw = [trimmed];
            }
        }
    }

    if (raw.length <= limit) {
        return raw;
    }

    const groups: string[] = [];
    const baseSize = Math.floor(raw.length / limit);
    const extra = raw.length % limit;
    let index = 0;

    for (let i = 0; i < limit; i++) {
        const groupSize = i < extra ? baseSize + 1 : baseSize;
        const groupChunks = raw.slice(index, index + groupSize);
        groups.push(groupChunks.join("\n\n"));
        index += groupSize;
    }

    return groups;
}
