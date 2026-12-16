import type * as ollama from 'ollama';

export declare namespace OllamaChat {
    export interface Tool extends ollama.Tool {
        function: {
            name: string;
            description?: string;
            parameters?: any;
            /** The literal function that should run due to a ToolCall from the model. */
            callback?: OllamaChat.ToolCallback;
        };
    }

    export type ToolCallback = (call: OllamaChat.ToolCall) => OllamaChat.ToolResponse | string | Promise<OllamaChat.ToolResponse | string>;

    export interface ToolCall extends ollama.ToolCall {
        /**
         * Context provided for tools to use.
         * ChatRequest can provide functions or class instances for pre-defined tool callbacks to use.
         */
        tool_context?: object;
    }
    
    export interface ToolMessage extends Omit<ollama.Message, 'tool_calls'> {
        role: "tool";
        tool_name: string;
    }
    
    export interface ToolResponse extends Partial<OllamaChat.ToolMessage> {
        content: string;
    }

    export interface MessageChunk {
        /** The part of the content generated in this chunk (`chat`) */
        content?: string;
        /** The part of the response generated in this chunk (`generate`) */
        response?: string;
        /** The part of the thinking generated in this chunk (`chat` & `generate`) */
        thinking?: string;
        /** The tool_calls in this chunk (`chat`) */
        tool_calls?: OllamaChat.ToolCall[];
    }

    export interface GenerateRequest extends ollama.GenerateRequest {
        stream?: true;
        /** Abort timeout in milliseconds */
        timeout?: number;
    }

    export interface GenerateResponse extends ollama.GenerateResponse {
        response: string;
        thinking?: string;
        chunk?: OllamaChat.MessageChunk;
    }

    export interface ChatRequest extends ollama.ChatRequest {
        messages?: OllamaChat.Message[];
        stream?: true;
        tools?: OllamaChat.Tool[];
        /** Abort timeout in milliseconds */
        timeout?: number;
        /**
         * Context provided for tools to use.
         * Provide functions or class instances here for pre-defined tool callbacks to use.
         */
        tool_context?: object;
    }

    export interface Message extends ollama.Message {
        /** Only present when accessed inside of ChatStreamCallback */
        chunk?: OllamaChat.MessageChunk;
    }

    export interface ChatResponse extends ollama.ChatResponse {
        /**
         * Additional messages related to this response. 
         * If a Message is created due to a ChatStreamCallback, it will also be included here.
         */
        messages?: OllamaChat.Message[];
    }

    /**
     * Return an array of messages to cause a recursive chat generation.
     */
    export type ChatStreamCallback = (response: OllamaChat.ChatResponse) => OllamaChat.Message[] | undefined | Promise<OllamaChat.Message[] | undefined>;
    export type GenerateStreamCallback = (response: OllamaChat.GenerateResponse) => void | Promise<void>;

    // internal types
    /**
     * Use ChatRequest instead. Do not use this.
     * @private
     */
    export interface InternalChatRequest extends ChatRequest {
        __internal?: {
            timeoutId?: ReturnType<typeof setTimeout>;
            timeoutTarget?: {
                target: ollama.AbortableAsyncIterator<ollama.ChatResponse>,
            };
            messages?: OllamaChat.Message[];
        };
    }
}
