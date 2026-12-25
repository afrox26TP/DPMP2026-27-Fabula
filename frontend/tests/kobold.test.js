// klient KoboldCpp (llm/kobold.js): cteni proudu SSE, chyby serveru a Stop
import { chat, contextSize, stop, tokens } from "../../llm/kobold.js"

const data = (content, finish_reason = null) => `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason }] })}\n\n`
// odpoved, ktera prijde po kusech (chunks)
const stream = (...chunks) => new Response(new ReadableStream({ start(c) { chunks.forEach(chunk => c.enqueue(new TextEncoder().encode(chunk))); c.close() } }))

test("a reply is put together from chunks that end in the middle of a line", async () => {
  const whole = data("Hel") + data("lo") + data(undefined, "length") + "data: [DONE]\n\n", pieces = []
  vi.stubGlobal("fetch", async () => stream(whole.slice(0, 30), whole.slice(30, 95), whole.slice(95)))
  expect(await chat([], 10, {}, piece => pieces.push(piece))).toEqual({ text: "Hello", cut: true }) // "length" = useknuto limitem tokenu
  expect(pieces.join("")).toBe("Hello")
})

test("the request carries the messages, the token limit and the samplers", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => stream(data("Hi", "stop"))))
  expect(await chat([{ role: "user", content: "Hello" }], 10, { temperature: 0.4 })).toEqual({ text: "Hi", cut: false })
  expect(fetch.mock.calls[0][0]).toBe("/api/llm/v1/chat/completions") // v prohlizeci pres branu backendu
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ messages: [{ role: "user", content: "Hello" }], max_tokens: 10, stream: true, temperature: 0.4 })
})

test("errors say what happened and what to do", async () => {
  vi.stubGlobal("fetch", async () => new Response("", { status: 502 })) // brana se ke KoboldCpp nedovolala
  await expect(tokens("a")).rejects.toThrow("KoboldCpp is not running. Start it with start.bat.")
  vi.stubGlobal("fetch", async () => new Response("", { status: 500 }))
  await expect(contextSize()).rejects.toThrow("KoboldCpp /api/extra/true_max_context_length returned 500")
  vi.stubGlobal("fetch", async () => { throw new TypeError("fetch failed") })
  await expect(contextSize()).rejects.toThrow("KoboldCpp is not running at /api/llm")
  vi.stubGlobal("fetch", async () => stream(data("Hel"))) // spojeni skoncilo driv nez odpoved
  await expect(chat([], 10)).rejects.toThrow("did not finish the reply")
})

test("Stop aborts the running request, the next one runs again", async () => {
  vi.stubGlobal("fetch", (url, { signal }) => new Promise((resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason))))
  const pending = contextSize()
  stop()
  await expect(pending).rejects.toMatchObject({ name: "AbortError" })
  vi.stubGlobal("fetch", async (url, { signal }) => Response.json({ value: signal.aborted ? 0 : 16384 }))
  expect(await contextSize()).toBe(16384)
})
