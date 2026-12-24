// klient KoboldCpp – jedine misto, ktere mluvi se serverem

// v prohlizeci jde vse pres branu backendu (docs/02), z node (demo.js) primo na KoboldCpp
const SERVER = globalThis.document ? "/api/llm" : "http://127.0.0.1:5001"
let controller = new AbortController() // stop() jim prerusi rozdelane pozadavky

// GET, nebo POST kdyz je body. vrati JSON, u streamu telo odpovedi
async function call(path, body) {
  const res = await fetch(SERVER + path, { signal: controller.signal, ...(body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) })
    .catch(e => { throw e.name == "AbortError" ? e : new Error(`KoboldCpp is not running at ${SERVER}. Start it with start.bat.`) })
  if (!res.ok) throw new Error(res.status == 502 ? "KoboldCpp is not running. Start it with start.bat." : `KoboldCpp ${path} returned ${res.status}`) // 502 = brana se ke KoboldCpp nedovolala
  return body?.stream ? res.body : res.json()
}

// zastavi rozdelany pozadavek (Stop, odchod z editoru); KoboldCpp pozna zavrene spojeni a prestane generovat
export function stop() {
  controller.abort()
  controller = new AbortController()
}

// pocet tokenu textu podle tokenizeru nacteneho modelu
export const tokens = async text => (await call("/api/extra/tokencount", { prompt: text })).value

// skutecna velikost kontextu, se kterou server bezi
export const contextSize = async () => (await call("/api/extra/true_max_context_length")).value

// posle chat a kousky odpovedi prubezne predava do onText. vrati text a jestli ho usekl limit tokenu
export async function chat(messages, max_tokens, samplers, onText = () => {}) {
  const stream = await call("/v1/chat/completions", { messages, max_tokens, stream: true, ...samplers })
  let text = "", rest = "", finish
  for await (const chunk of stream.pipeThrough(new TextDecoderStream())) {
    const lines = (rest + chunk).split("\n")
    rest = lines.pop() // posledni radek jeste nemusi byt cely
    for (const line of lines) {
      if (!line.startsWith("data: {")) continue // prazdne radky a "data: [DONE]"
      const { finish_reason, delta } = JSON.parse(line.slice(6)).choices[0]
      finish = finish_reason ?? finish
      text += delta.content ?? ""
      onText(delta.content ?? "")
    }
  }
  if (finish != "stop" && finish != "length") throw new Error("KoboldCpp did not finish the reply.")
  return { text, cut: finish == "length" }
}
