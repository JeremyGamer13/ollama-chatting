# ollama-chatting
Wrapper around [`ollama`](https://www.npmjs.com/package/ollama) to make chat history and timeouts built-in.

Originally implemented OpenAI's API thanks to [the work done by others](#originally-built-upon). Due to the recent addition of tools and other complicated features implemented in the Ollama REST API, I have decided to make this a wrapper around their library instead.

## Requirements
Node 20.19.0 or above (Node 22-24 LTS recommended)

CommonJS will continue to be supported unless Ollama drops it

## Modifications
- Chat history is baked into the `chat` method (accessible via `OllamaChat.history`)
- Request timeouts are built into `generate` and `chat` via `request.timeout` (milliseconds)
    - Request timeouts are enforced as a single timer across all recursive requests (seen in the `chat` method)
- Streaming is handled through callbacks (internally, streaming is enforced; simply await the method with no callback to utilize it as if streaming were disabled)
    - This is for simplicity (especially when dealing with the library having to handle chat history automatically)
    - When streaming callbacks return a truthy value, it is assumed to be an array of Ollama `Message`s and will be added to `OllamaChat.history`.
        - This is to simplify tool calling on tools that do not have a direct `callback`.
        - The `chat` method will be called again with the new `OllamaChat.history` and the final result of `chat` will be the last message generated.
            - To access intermediate messages, get them from `ChatResponse.messages`
- Tools can define their callbacks directly at definition
    - Define `callback` within a `Tool` to have `OllamaChat` automatically handle the tool callback.
    - Specify a `tool_context` within `chat` calls to pass functions and class instances to predefined tool callbacks.
        - Tools can mutate the `tool_context` for recursive calls for simplicity and convenience.
    - Errors within a tool callback will be given back to the AI model and warned. Catch them within the callback to prevent this behavior.
    - `chat` will automatically re-run the request with the tool result added to the `OllamaChat.history`.
        - To access intermediate messages, get them from `ChatResponse.messages`

**One important limitation,** timeouts only apply *after* Ollama starts generating tokens. A one minute model load + two minute timeout = three minutes of max response time.
This is a limitation with Ollama's module itself.

This still allows you to place timeouts on "stuck generations" like the model repeating zero infinitely.

## Example
### Basic Streaming
```js
const Ollama = require("ollama-chatting");
const OllamaChat = new Ollama({ host: "http://localhost:11434" });

// OllamaChat.chat() returns a Promise<ChatResponse>
const response = await OllamaChat.chat({
    model: 'gemma4:e4b',
    think: true,
    messages: [{
        role: "user",
        content: "Can you write a long introduction of yourself?"
    }],
}, (chunk) => {
    // chunk.message.content & chunk.message.thinking contain stitched together versions of all the chunks so far.
    // to access this specific chunk's generation, we use chunk.message.chunk
    if (chunk.message.chunk.thinking) process.stdout.write(chunk.message.chunk.thinking);
    if (chunk.message.chunk.content) process.stdout.write(chunk.message.chunk.content);
});

// response is returned after all chunks are finished
console.log(response);
```
### Tools
You can define a callback for your tools to use beforehand:
```js
const Ollama = require("ollama-chatting");
const OllamaChat = new Ollama({ host: "http://localhost:11434" });

const tools = [
    {
        type: 'function',
        function: {
            name: 'get_temperature',
            description: 'Get the current temperature for a city in degrees Fahrenheit',
            parameters: {
                type: 'object',
                required: ['city'],
                properties: {
                    city: { type: 'string', description: 'The name of the city' },
                },
            },
            callback: async (call) => {
                // This callback can be asynchronous, it just needs to return a ToolResponse at the end.
                return { content: `54°F ${call.function.arguments.city}` };
            },
        },
    },
];

const response = await OllamaChat.chat({
    model: 'gemma4:e4b',
    think: true,
    tools,
    messages: [{
        role: "user",
        content: "Please get the current temperature in Austin, Texas."
    }],
}, (chunk) => {
    if (chunk.message.chunk.thinking) process.stdout.write(chunk.message.chunk.thinking);
    if (chunk.message.chunk.content) process.stdout.write(chunk.message.chunk.content);
});

// This response will only return the last message in the chain of messages.
// To obtain all previous messages, get response.messages
console.log(response);
```

If you need to pass information from the chat call to the tool, use the `tool_context` parameter.

This example passes a fictional `ItemHandler` class instance to a tool to perform actions with.

Define a tool that expects it:
```js
const tools = [
    {
        type: 'function',
        function: {
            name: 'delete_item',
            description: 'Search for an item and delete it',
            parameters: {
                type: 'object',
                required: ['id'],
                properties: {
                    id: { type: 'string', description: 'The ID of the item' },
                },
            },
            callback: async (call) => {
                // The ChatRequest object can provide tool_context for us to use here.
                const itemHandler = call.tool_context.itemHandler;
                await itemHandler.delete(call.function.arguments.id);
                return { content: `Deleted the item under ${call.function.arguments.id}` };
            },
        },
    },
];
```

and use it in the `chat` call:

```js
// In this fictional codebase, assume ItemHandler is specific to where this code is running
const MyItemHandler = new ItemHandler();

const response = await OllamaChat.chat({
    model: 'gemma4:e4b',
    think: true,
    tools,
    tool_context: {
        // tool_context can be an object containing anything, including functions or class instances.
        // Anything within tool_context is not passed to the model; it is only intended to be used inside of ToolCallback for tools to implement interfaces with the context.
        itemHandler: MyItemHandler
    },
    messages: [{
        role: "user",
        content: "Please delete the item under the ID of 'bad_item'."
    }],
});
```

### Tools (through ChatStreamCallback)
If necessary, you can still reply to tools within stream handling:
```js
const Ollama = require("ollama-chatting");
const OllamaChat = new Ollama({ host: "http://localhost:11434" });

// Regular array of ollama compliant tools
const tools = [
    {
        type: 'function',
        function: {
            name: 'get_temperature',
            description: 'Get the current temperature for a city in degrees Fahrenheit',
            parameters: {
                type: 'object',
                required: ['city'],
                properties: {
                    city: { type: 'string', description: 'The name of the city' },
                },
            },
        },
    },
];

const response = await OllamaChat.chat({
    model: 'gemma4:e4b',
    think: true,
    tools,
    messages: [{
        role: "user",
        content: "Please get the current temperature in Austin, Texas."
    }],
}, async (chunk) => {
    // ChatStreamCallback can also be asynchronous.
    if (chunk.message.chunk.thinking) process.stdout.write(chunk.message.chunk.thinking);
    if (chunk.message.chunk.content) process.stdout.write(chunk.message.chunk.content);
    
    // Remember that chunk.message contains the stitched together information from all previous chunks.
    // Check that this chunk is the final chunk, and get the stitched tool_calls to run.
    if (chunk.done && chunk.message.tool_calls) {
        // To make a tool response, we need to return Message[] in the ChatStreamCallback.
        const newMessages = [];
        for (const call of chunk.message.tool_calls) {
            switch (call.function.name) {
                case "get_temperature":
                    newMessages.push({
                        role: "tool",
                        tool_name: "get_temperature",
                        content: `54°F ${call.function.arguments.city}`,
                    });
                    break;
            }
        }
        return newMessages;
    }
});

// This response will only return the last message in the chain of messages.
// To obtain all previous messages, get response.messages
console.log(response);
```

You can also handle tool calls outside the stream callback and after the response entirely, but this is not recommended for two reasons:
- The model may not be able to call multiple tools properly, if wrongly implemented so only one tool response happens
- The model can only call the tool once

```js
// the user's prompt
const response1 = await OllamaChat.chat({
    model: 'gemma4:e4b',
    think: true,
    tools,
    messages: [{
        role: "user",
        content: "Can you tell me the temperature in celcius for London, UK and then tell me my traffic conditions"
    }],
});

// handle tool calls from the model (recommended to do the above ChatStreamCallback example instead)
const toolMessages = [];
for (const call of response1.message.tool_calls) {
    if (call.function.name === "get_traffic") {
        toolMessages.push({
            role: "tool",
            tool_name: "get_traffic",
            content: "congested",
        });
    }
}
OllamaChat.history.push(...toolMessages);

// allow the model to respond to the tool's response
const response2 = await OllamaChat.chat({
    model: "gemma4:e4b",
    think: true,
    tools,
});

// The earlier response1 message and tool call is not included since response2 is a new call to the chat method.
console.log(response2);
```

This may be a trade-off for simplicity in some cases, but try to use either `tool_context` handling or `ChatStreamCallback` messages instead.

## Typings
### Introduced
```ts
// tool interfaces & types
type ToolCallback = (call: ollama.ToolCall) => OllamaChat.ToolResponse | Promise<OllamaChat.ToolResponse>;

// request & response interfaces & types
interface MessageChunk {
    /** The part of the content generated in this chunk (`chat`) */
    content?: string;
    /** The part of the response generated in this chunk (`generate`) */
    response?: string;
    /** The part of the thinking generated in this chunk (`chat` & `generate`) */
    thinking?: string;
    /** The tool_calls in this chunk (`chat`) */
    tool_calls?: ollama.ToolCall[];
}

// stream callback types
/**
 * Return an array of messages to cause a recursive chat generation.
 */
type ChatStreamCallback = (response: OllamaChat.ChatResponse) => OllamaChat.Message[] | undefined | Promise<OllamaChat.Message[] | undefined>;
type GenerateStreamCallback = (response: OllamaChat.GenerateResponse) => void | Promise<void>;
```

### Modified (Ollama)
```ts
// ollama.Ollama extension
declare class OllamaChat extends ollama.Ollama {
    /**
     * The saved history of the chat so far.
     * To add messages without causing generations, add to this array.
     * Touching this array during generations may result in undefined behavior.
     */
    history: OllamaChat.Message[];

    /**
     * Chats with the model. The request object can contain messages with images that are either
     * Uint8Arrays or base64 encoded strings. The images will be base64 encoded before sending the
     * request.
     * @param request - The request object.
     * @returns The response object.
     */
    chat(request: OllamaChat.ChatRequest, streamCallback?: OllamaChat.ChatStreamCallback): Promise<OllamaChat.ChatResponse>;
    /**
     * Generates a response from a text prompt.
     * @param request The request object.
     * @param streamCallback
     * @returns The response object.
     */
    generate(request: OllamaChat.GenerateRequest, streamCallback?: OllamaChat.GenerateStreamCallback): Promise<OllamaChat.GenerateResponse>;
}

// tool interfaces & types
interface Tool extends ollama.Tool {
    function: {
        name: string;
        description?: string;
        parameters?: any;
        /** The literal function that should run due to a ToolCall from the model. */
        callback?: OllamaChat.ToolCallback;
    };
}

interface ToolCall extends ollama.ToolCall {
    /**
     * Context provided for tools to use.
     * ChatRequest can provide functions or class instances for pre-defined tool callbacks to use.
     */
    tool_context?: object;
}

interface ToolMessage extends Omit<ollama.Message, 'tool_calls'> {
    role: "tool";
    tool_name: string;
}

interface ToolResponse extends Partial<OllamaChat.ToolMessage> {
    content: string;
}

// request & response interfaces & types
interface GenerateRequest extends ollama.GenerateRequest {
    stream?: true;
    /** Abort timeout in milliseconds */
    timeout?: number;
}

interface GenerateResponse extends ollama.GenerateResponse {
    response: string;
    thinking?: string;
    chunk?: OllamaChat.MessageChunk;
}

interface ChatRequest extends ollama.ChatRequest {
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

interface Message extends ollama.Message {
    /** Only present when accessed inside of ChatStreamCallback */
    chunk?: OllamaChat.MessageChunk;
}

interface ChatResponse extends ollama.ChatResponse {
    /**
     * Additional messages related to this response. 
     * If a Message is created due to a ChatStreamCallback, it will also be included here.
     */
    messages?: OllamaChat.Message[];
}
```

## Migration
### 1.x to 2.0.0
Undocumented; nobody else could use v1 at any time.

### 2.x to 3.0.0
- Only Node 20.19.0 or above is allowed.
    - This change was made to closer match Ollama's library code (using ESM + TypeScript for implementation)
    - CommonJS will continue to be supported unless Ollama drops it
- `ToolCallback` can return either a `string` or a `ToolResponse`
    - This change was made incase there ever becomes a need for Ollama to add more than just text responses to tools
- Some types were updated to use the right classes, which may not match with which types you reference in your code

## Originally built upon
ollama-chatting was made using a lot of existing work.
Thanks to:
- 14-3dgar and LOLEMO (credited by PenguinAI) for TurboGPT: https://github.com/14-3dgar/turboGPT
- Anonymous-cat1 for temporarily fixing TurboGPT at some point: https://github.com/Anonymous-cat1/WorkingTurboGPT
- PenguinGPT and PenguinAI by Ruby Team, MubiLop, and others for PenguinAI: https://github.com/PenguinAI-Ext

ollama-chatting is now a wrapper around [`ollama`](https://www.npmjs.com/package/ollama).

## License

[MIT](https://choosealicense.com/licenses/mit/)
