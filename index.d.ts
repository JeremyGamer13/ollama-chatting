import type * as ollama from 'ollama';
import type { Ollama as OllamaBase } from 'ollama';

import type { OllamaChat as OllamaChatTypes } from "./types.ts";

declare class OllamaChat extends (OllamaBase as new () => Omit<OllamaBase, 'chat' | 'generate'>) {
    constructor(config?: ollama.Config);

    /**
     * The saved history of the chat so far.
     * To add messages without causing generations, add to this array.
     * Touching this array during generations may result in undefined behavior.
     */
    history: OllamaChatTypes.Message[];

    chat(request: OllamaChatTypes.ChatRequest, streamCallback?: OllamaChatTypes.ChatStreamCallback): Promise<OllamaChatTypes.ChatResponse>;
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
