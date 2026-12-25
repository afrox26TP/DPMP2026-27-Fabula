// falesny KoboldCpp pro testy: misto fetch odpovida funkce reply(pozadavek, poradi) a kazdy chat se zapise do calls
const event = (content, finish_reason = null) => `data: ${JSON.stringify({ choices: [{ delta: content == null ? {} : { content }, finish_reason }] })}\n\n`

// odpoved chatu jako proud SSE; finish "length" = useknuto limitem tokenu, null = spojeni skoncilo bez konce odpovedi
export const sse = (text, finish = "stop") => new Response(event(text) + (finish ? event(null, finish) : "") + "data: [DONE]\n\n")

export function fakeKobold(reply, context = 16384) {
  const calls = [] // { system, user, max_tokens, samplery }
  vi.stubGlobal("fetch", async (url, init) => {
    const body = init.body && JSON.parse(init.body)
    if (url.endsWith("/true_max_context_length")) return Response.json({ value: context })
    if (url.endsWith("/tokencount")) return Response.json({ value: Math.ceil(body.prompt.length / 4.5) }) // 4,5 znaku na token jako u Gemmy
    const { messages: [system, user], stream, ...rest } = body
    calls.push({ system: system.content, user: user.content, ...rest })
    const answer = reply(calls.at(-1), calls.length)
    return typeof answer == "string" ? sse(answer) : sse(answer.text, answer.finish)
  })
  return calls
}

export const NOTES = "Characters:\n- Mara: radio operator.\nEvents:\n- She heard the call.\nNow:\n- She is alone."
export const isNotes = call => call.system.startsWith("You are a careful editor") && call.user.includes("Update the notes")
export const part = call => call.user.match(/"""\n([\s\S]*?)\n"""/)[1] // prvni kus v uvozovkach: pribeh nebo vynatky, ktere model dostal
// text pribehu o dane delce
export const long = chars => "Mara turned the dial and listened to the static. ".repeat(Math.ceil(chars / 49)).slice(0, chars)
// odpovedi pisatele: poznamky pameti, plan (200 tokenu) a text
export const writer = call => (isNotes(call) ? NOTES : call.max_tokens == 200 ? "1. Mara answers the call.\n2. Tobias cuts the power." : "She answered.")
