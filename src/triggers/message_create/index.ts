import type * as discordjs from "discord.js";
import {client} from "../../clients/discord.ts";
import {chatWithAI} from "../../clients/openai.ts";
import {buildMessageChunks} from "../../utils/text.ts";

type Message = discordjs.Message;

const TYPING_INTERVAL_MS = 8_000;
const channelQueues = new Map<string, Promise<void>>();

/**
 * Keep the Discord typing indicator alive while an async task runs.
 * @param {object} channel Discord channel supporting sendTyping.
 * @param {Function} task Async operation to execute.
 * @return {Promise<*>} Result of the task.
 */
async function withTypingIndicator<T>(
    channel: Message["channel"],
    task: () => Promise<T>,
): Promise<T> {
    if (!("sendTyping" in channel)) {
        return task();
    }
    await channel.sendTyping().catch(() => {});
    const timer = setInterval(() => {
        void channel.sendTyping().catch(() => {});
    }, TYPING_INTERVAL_MS);
    try {
        return await task();
    } finally {
        clearInterval(timer);
    }
}

/**
 * Serialize interactive AI replies per channel to preserve ordering.
 * @param {string} channelId Target Discord channel ID.
 * @param {function(): Promise<void>} task Handler task to enqueue.
 * @return {Promise<void>} Resolves when the queued task finishes.
 */
function enqueueChannelReply(
    channelId: string,
    task: () => Promise<void>,
): Promise<void> {
    const previous = channelQueues.get(channelId) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(task);
    channelQueues.set(channelId, next);
    void next.finally(() => {
        if (channelQueues.get(channelId) === next) {
            channelQueues.delete(channelId);
        }
    });
    return next;
}

/**
 * Message create event handler.
 * @param {Message} message The message object.
 * @return {Promise<void>} Resolves when handling completes.
 */
export default async (message: Message): Promise<void> => {
    const botId = client.user?.id;
    if (!botId || message.author.bot || message.author.id === botId) {
        return;
    }

    let referencedMessage: Message | null = null;
    if (message.reference?.messageId) {
        try {
            referencedMessage = await message.channel.messages.fetch(
                message.reference.messageId,
            );
        } catch (error) {
            console.warn("Failed to fetch referenced message:", error);
        }
    }

    const isMentioned = message.mentions.users.has(botId);
    const isReplyingToBot = referencedMessage?.author.id === botId;
    if (message.guild && !isMentioned && !isReplyingToBot) {
        return;
    }

    const inputContent = message.content
        .replace(new RegExp(`<@!?${botId}>`, "g"), "")
        .trim();
    if (!inputContent) {
        await message.reply({
            content: "= = What are you doing? Please speak clearly!",
            allowedMentions: {repliedUser: false},
        });
        return;
    }

    await enqueueChannelReply(message.channel.id, async () => {
        let requestContent = "";
        if (referencedMessage?.content) {
            requestContent += `<referencedContent>
            ${referencedMessage.content}
        </referencedContent>`;
        }
        requestContent += `<inputContent>
        ${inputContent}
    </inputContent>`;

        try {
            const responseContent = await withTypingIndicator(
                message.channel,
                () => chatWithAI(message.channel.id, requestContent),
            );
            if (!responseContent) {
                await message.reply({
                    content: "= = I'm a bit busy right now, can we chat later?",
                    allowedMentions: {repliedUser: false},
                });
                return;
            }

            const slices = buildMessageChunks(responseContent, 1900, Infinity);
            const firstSlice = slices.shift() ??
                "= = I'm a bit busy right now, can we chat later?";

            try {
                await message.reply({
                    content: firstSlice,
                    allowedMentions: {repliedUser: false},
                });
            } catch (replyError) {
                console.warn(
                    "reply() failed, falling back to channel.send():",
                    replyError,
                );
                if ("send" in message.channel) {
                    await message.channel.send(firstSlice);
                }
            }

            if ("send" in message.channel) {
                for (const slice of slices) {
                    await message.channel.send(slice);
                }
            }
        } catch (error) {
            console.error("Failed to generate AI response:", error);
            try {
                await message.reply({
                    content: "= = Something went wrong, please try again!",
                    allowedMentions: {repliedUser: false},
                });
            } catch {
                if ("send" in message.channel) {
                    await message.channel.send(
                        "= = Something went wrong, please try again!",
                    ).catch(() => {});
                }
            }
        }
    });
};
