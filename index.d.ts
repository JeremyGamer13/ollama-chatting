// NOTE: Must import files that also exist on the exact same path in dist or building will be broken
import type * as ollama from 'ollama';
import type { Ollama as OllamaBase } from 'ollama';

import type { OllamaChat as OllamaChatTypes } from "./types.d.ts";

declare class OllamaChat extends (OllamaBase as new () => Omit<OllamaBase, 'chat' | 'generate'>) {
    constructor(config?: ollama.Config);

    /**
     * The saved history of the chat so far.
     * To add messages without causing generations, add to this array.
     * Touching this array during generations may result in undefined behavior.
     */
    history: OllamaChatTypes.Message[];

    /**
     * Chats with the model. The request object can contain messages with images that are either
     * Uint8Arrays or base64 encoded strings. The images will be base64 encoded before sending the
     * request.
     * @param request - The request object.
     * @returns The response object.
     */
    chat(request: OllamaChatTypes.ChatRequest, streamCallback?: OllamaChatTypes.ChatStreamCallback): Promise<OllamaChatTypes.ChatResponse>;
    /**
     * Generates a response from a text prompt.
     * @param request The request object.
     * @param streamCallback
     * @returns The response object.
     */
    generate(request: OllamaChatTypes.GenerateRequest, streamCallback?: OllamaChatTypes.GenerateStreamCallback): Promise<OllamaChatTypes.GenerateResponse>;
}

declare namespace OllamaChat {
    export type Tool = OllamaChatTypes.Tool;
    export type ToolCallback = OllamaChatTypes.ToolCallback;
    export type ToolCall = OllamaChatTypes.ToolCall;
    export type ToolMessage = OllamaChatTypes.ToolMessage;
    export type ToolResponse = OllamaChatTypes.ToolResponse;
    export type MessageChunk = OllamaChatTypes.MessageChunk;
    export type GenerateRequest = OllamaChatTypes.GenerateRequest;
    export type GenerateResponse = OllamaChatTypes.GenerateResponse;
    export type ChatRequest = OllamaChatTypes.ChatRequest;
    export type Message = OllamaChatTypes.Message;
    export type ChatResponse = OllamaChatTypes.ChatResponse;
    export type ChatStreamCallback = OllamaChatTypes.ChatStreamCallback;
    export type GenerateStreamCallback = OllamaChatTypes.GenerateStreamCallback;
}

export = OllamaChat;
