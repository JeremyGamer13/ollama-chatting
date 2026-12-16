/*!
ollama-chatting was made using a lot of existing work.
Thanks to:
- 14-3dgar and LOLEMO (credited by PenguinAI) for TurboGPT: https://github.com/14-3dgar/turboGPT
- Anonymous-cat1 for temporarily fixing TurboGPT at some point: https://github.com/Anonymous-cat1/WorkingTurboGPT
- PenguinGPT and PenguinAI by Ruby Team, MubiLop, and others for PenguinAI: https://github.com/PenguinAI-Ext

ollama-chatting is a wrapper around [`ollama`](https://www.npmjs.com/package/ollama).
*/
/** */
import { Ollama } from "ollama";
import type * as ollama from 'ollama';

import type { OllamaChat as OllamaChatTypes } from "./types.d.ts";

class OllamaChat extends Ollama {
    /**
     * The saved history of the chat so far.
     * To add messages without causing generations, add to this array.
     * Touching this array during generations may result in undefined behavior.
     */
    history: ollama.Message[];

    constructor(config:ollama.Config) {
        super(config);

        this.history = [];
    }

    /**
     * Chats with the model. The request object can contain messages with images that are either
     * Uint8Arrays or base64 encoded strings. The images will be base64 encoded before sending the
     * request.
     * @param request - The request object.
     * @returns The response object.
     */
    // @ts-expect-error - Property 'chat' in type 'OllamaChat' is not assignable to the same property in base type 'Ollama'.
    async chat(request:OllamaChatTypes.InternalChatRequest, streamCallback:OllamaChatTypes.ChatStreamCallback):Promise<OllamaChatTypes.ChatResponse> {
        // NOTE: timeout & tool_context is not in ollama's spec so updates may override this name
        // NOTE: __internal is used to pass timeoutId along tool generations
        const { messages, tools, tool_context, timeout, __internal, ...properties } = request;
        const internalLeftover = request.__internal || {};
        this.history.push(...(messages || []));

        // chat with history
        // NOTE: This returns an AbortableAsyncIterable<ChatResponse> in current `ollama`, so `response` is a controller and `await response` is a message chunk
        const response = await super.chat({
            messages: this.history,
            ...(tools !== undefined ? { tools } : {}),
            ...properties,
            stream: true,
        });

        // handle timeout (ollama's AbortableAsyncIterable will cancel the request server-side upon .abort()) (for simplicty we always do setTimeout even if no timeout is provided)
        // NOTE: response.abort() stops ollama early on the server-side, but it seems to acknowledge it as a 200 OK rather than the usual 499 "Client Closed Request"
        // NOTE: timeoutTarget is a funky way of telling the first recursive call to abort the latest request instead of the first request
        const timeoutTarget = internalLeftover.timeoutTarget ? internalLeftover.timeoutTarget : { target: response };
        const timeoutId = internalLeftover.timeoutId ? internalLeftover.timeoutId : setTimeout(() => {
            if (timeout) timeoutTarget.target.abort();
        }, timeout || 0);
        timeoutTarget.target = response;

        try {
            // response is AbortableAsyncIterable<ChatResponse>
            // return response with chunked message put together
            let inThinking = false;
            let messageContent = "";
            let messageThinking: string | undefined;

            // NOTE: for tools, either the tools will have callbacks or the streamCallback can handle them manually
            let messageToolCalls: OllamaChatTypes.ToolCall[] | undefined;
            let recursiveMessages: OllamaChatTypes.Message[] | undefined;
            for await (const chunk of response) {
                if (chunk.message.thinking && !inThinking)
                    inThinking = true;

                if (chunk.message.thinking) {
                    if (!messageThinking)
                        messageThinking = "";
                    messageThinking += chunk.message.thinking;
                } else if (chunk.message.content) {
                    if (inThinking)
                        inThinking = false;
                    messageContent += chunk.message.content;
                }

                if (chunk.message.tool_calls) {
                    messageToolCalls = chunk.message.tool_calls;
                }

                // stitch together an incomplete response from the model using all the chunks so far
                const stitchedResponse = {
                    ...chunk,
                    message: {
                        ...chunk.message,
                        content: messageContent,
                        ...(messageThinking ? { thinking: messageThinking } : {}),
                        ...(messageToolCalls ? { tool_calls: messageToolCalls } : {}),
                    },
                    ...(internalLeftover.messages ? { messages: internalLeftover.messages } : {}),
                };
                if (streamCallback) {
                    const chunkResponse = {
                        ...stitchedResponse,
                        message: {
                            ...stitchedResponse.message,
                            // NOTE: chunk is not in ollama's spec so updates may override this name
                            chunk: {
                                ...(chunk.message.content ? { content: chunk.message.content } : {}),
                                ...(chunk.message.thinking ? { thinking: chunk.message.thinking } : {}),
                                ...(chunk.message.tool_calls ? { tool_calls: chunk.message.tool_calls } : {}),
                            },
                        }
                    };

                    // NOTE: streamCallback can return its own messages to continue the chain
                    try {
                        const newMessages = await streamCallback(chunkResponse);
                        if (newMessages && Array.isArray(newMessages) && newMessages.length > 0) {
                            recursiveMessages = newMessages;
                        }
                    } catch (err) {
                        response.abort();
                        throw err;
                    }
                }

                // if we are done generating then stitchedResponse should contain everything
                if (chunk.done) {
                    this.history.push(stitchedResponse.message);

                    // handle recursiveness (directly caused by streamCallback)
                    if (recursiveMessages) {
                        this.history.push(...recursiveMessages);
                    }
                    // handle recursiveness (caused by tool.function.callback functions)
                    const toolsUsed = [];
                    if (messageToolCalls && tools) {
                        for (const call of messageToolCalls) {
                            // execute the appropriate tool
                            const usedTool = tools.find(tool => tool.function.name === call.function.name);
                            if (!usedTool || !usedTool.function.callback) continue; // Assume this tool was handled by streamCallback

                            // add the tool result to the messages
                            let toolResult: OllamaChatTypes.ToolMessage = {
                                role: "tool",
                                tool_name: call.function.name,
                                content: "",
                            };
                            try {
                                const toolCall: OllamaChatTypes.ToolCall = {
                                    ...call,
                                    ...(tool_context !== undefined ? { tool_context } : {}),
                                };
                                const toolResponse = await usedTool.function.callback(toolCall);
                                const toolResponseObject: OllamaChatTypes.ToolResponse = typeof toolResponse !== "string" ? toolResponse
                                    : { content: toolResponse };
                                toolResult = {
                                    ...toolResult,
                                    ...toolResponseObject
                                };
                            } catch (err) {
                                console.warn(usedTool.function.name, err);
                                toolResult.content = `${err}`;
                            }

                            // push to chat history and state the tool was used
                            toolsUsed.push(toolResult);
                            this.history.push(toolResult);
                        }
                    }
                    // see if either recursive reasons have occurred
                    if (recursiveMessages || toolsUsed.length > 0) {
                        // recursively run .chat with our internal state
                        return await this.chat({
                            messages: [],
                            ...(tools !== undefined ? { tools } : {}),
                            ...(tool_context !== undefined ? { tool_context } : {}),
                            ...properties,

                            // NOTE: private state
                            __internal: {
                                timeoutId: timeoutId,
                                timeoutTarget: timeoutTarget,
                                messages: [
                                    // NOTE: In order, we get the last messages, the AI message, streamCallback messages, and tool callbacks
                                    ...(internalLeftover.messages ? internalLeftover.messages : []),
                                    stitchedResponse.message,
                                    ...(recursiveMessages ? recursiveMessages : []),
                                    ...toolsUsed
                                ],
                            }
                        }, streamCallback);
                    }

                    // NOTE: we are on the final response OR there were no recursive calls in the first place
                    return stitchedResponse;
                }
            }

            // NOTE: As far as i know, olama never allows this to be reached, but TS wants us to handle it
            throw new Error("Generation finished without done chunk");
        } finally {
            clearTimeout(timeoutId);
        }
    }

    /**
     * Generates a response from a text prompt.
     * @param request The request object.
     * @param streamCallback
     * @returns The response object.
     */
    // @ts-expect-error - Property 'generate' in type 'OllamaChat' is not assignable to the same property in base type 'Ollama'.
    async generate(request:OllamaChatTypes.GenerateRequest, streamCallback?:OllamaChatTypes.GenerateStreamCallback):Promise<OllamaChatTypes.GenerateResponse> {
        const { timeout, ...properties } = request;
        const response = await super.generate({
            ...properties,
            stream: true,
        });

        // handle timeout (ollama's AbortableAsyncIterable will cancel the request server-side upon .abort())
        const timeoutId = setTimeout(() => timeout ? response.abort() : null, timeout || 0);
        try {
            // response is AbortableAsyncIterable<GenerateResponse>
            // return response with chunked message put together
            let inThinking = false
            let messageResponse = "";
            let messageThinking;
            let messageImage: string | undefined;
            for await (const chunk of response) {
                if (chunk.thinking && !inThinking)
                    inThinking = true;

                if (chunk.thinking) {
                    if (!messageThinking)
                        messageThinking = "";
                    messageThinking += chunk.thinking;
                } else if (chunk.response) {
                    if (inThinking)
                        inThinking = false;
                    messageResponse += chunk.response;
                }

                // NOTE: This currently only allows for one image to be returned from a model
                if (chunk.image)
                    messageImage = chunk.image;

                // stitch together an incomplete response from the model using all the chunks so far
                const stitchedResponse: OllamaChatTypes.GenerateResponse = {
                    ...chunk,
                    response: messageResponse,
                    ...(messageThinking ? { thinking: messageThinking } : {}),
                    ...(messageImage ? { image: messageImage } : {}),
                    // NOTE: this is not in ollama's message structure so updates may override this name
                    chunk: {
                        ...(chunk.response ? { response: chunk.response } : {}),
                        ...(chunk.thinking ? { thinking: chunk.thinking } : {}),
                    }
                };
                if (streamCallback) {
                    try {
                        await streamCallback(stitchedResponse);
                    } catch (err) {
                        response.abort();
                        throw err;
                    }
                }

                // if we are done generating then stitchedResponse should contain everything
                if (chunk.done)
                    return stitchedResponse;
            }

            // NOTE: As far as i know, olama never allows this to be reached, but TS wants us to handle it
            throw new Error("Generation finished without done chunk");
        } finally {
            clearTimeout(timeoutId);
        }
    }
}

export default OllamaChat;
export { OllamaChat as 'module.exports' };
