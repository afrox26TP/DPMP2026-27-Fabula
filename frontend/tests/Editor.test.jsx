// editor proti falesnemu backendu a falesnemu KoboldCpp: ukladani, pamet, pokracovani, rozdeleni kapitoly, kontrola konzistence
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import Editor from "../src/Editor.jsx"
import { fakeKobold, writer } from "./kobold.js"

const chapter = (id, position, text) => ({ id, project_id: 1, position, title: "", summary: "", text })

// otevre editor projektu 1 s danymi kapitolami; vrati pozadavky na model (calls) a zapisy do backendu (sent).
// reply = odpovedi modelu, null = KoboldCpp nebezi (brana vraci 502); nova kapitola dostane id 13
function open(chapters, fields, reply = writer) {
  const project = { id: 1, name: "Static", blurb: "", genre: "", premise: "", outline: "", memory: "", memory_up_to: 0, style_id: null, ...fields }
  const calls = fakeKobold(reply), llm = fetch, sent = []
  vi.stubGlobal("fetch", async (url, init = {}) => {
    if (url.startsWith("/api/llm")) return reply ? llm(url, init) : new Response("", { status: 502 })
    if (init.method == "GET") return Response.json(url.endsWith("/chapters") ? chapters : url == "/api/projects/1" ? project : [])
    sent.push([init.method, url, init.body && JSON.parse(init.body)])
    return Response.json(init.method == "POST" ? { ...chapter(13, 0, ""), ...JSON.parse(init.body) } : {})
  })
  render(<Editor id={1} />)
  return { calls, sent }
}

test("an edit is saved a second later, and only what changed", async () => {
  const { sent } = open([chapter(11, 1, "Tobias slept."), chapter(12, 2, "The ship sank.")])
  fireEvent.change(await screen.findByDisplayValue("Tobias slept."), { target: { value: "Tobias woke." } })
  expect(sent).toEqual([])
  await waitFor(() => expect(sent).toEqual([["PUT", "/api/chapters/11", chapter(11, 1, "Tobias woke.")]]), { timeout: 3000 })
})

test("editing text that the memory already covers resets the memory", async () => {
  open([chapter(11, 1, "Mara listened. Tobias slept.")], { memory: "notes", memory_up_to: 14 })
  const text = await screen.findByDisplayValue("Mara listened. Tobias slept.")
  fireEvent.change(text, { target: { value: "Mara listened. Tobias woke." } }) // zmena az za shrnutym textem
  expect(screen.getByLabelText("Story memory, covers 14 of 27 characters").value).toBe("notes")
  fireEvent.change(text, { target: { value: "Mara waited. Tobias woke." } })
  expect(screen.getByLabelText("Story memory, covers 0 of 25 characters").value).toBe("")
})

test("Continue writes the planned step at the end of the last chapter and Undo takes it back", async () => {
  const { calls } = open([chapter(11, 1, "Tobias slept."), chapter(12, 2, "Mara listened.")])
  await screen.findByDisplayValue("Tobias slept.")
  fireEvent.click(screen.getByText("Continue"))
  expect((await screen.findByDisplayValue(/She answered\.$/)).value).toBe("Mara listened.\n\nShe answered.") // editor se prepne na posledni kapitolu
  expect(screen.getByText(/^Plan: 1\. Mara answers the call\./)).toBeTruthy()
  expect(calls[0].user).toContain('Story so far:\n"""\nTobias slept.\n\nMara listened.\n"""') // model dostane kapitoly jako jeden text
  fireEvent.click(await screen.findByText("Undo"))
  expect(screen.getByDisplayValue("Mara listened.")).toBeTruthy()
})

test("when KoboldCpp is not running, the error is shown and the text stays", async () => {
  open([chapter(11, 1, "Mara listened.")], {}, null)
  await screen.findByDisplayValue("Mara listened.")
  fireEvent.click(screen.getByText("Continue"))
  expect(await screen.findByText("KoboldCpp is not running. Start it with start.bat.")).toBeTruthy()
  expect(screen.getByDisplayValue("Mara listened.")).toBeTruthy()
  expect(screen.queryByText("Undo")).toBeNull()
})

test("Split moves the text after the cursor into a new chapter right behind", async () => {
  const { sent } = open([chapter(11, 1, "Tobias slept.\n\nMara listened."), chapter(12, 2, "The ship sank.")])
  ;(await screen.findByDisplayValue(/^Tobias slept/)).setSelectionRange(15, 15)
  fireEvent.click(screen.getByText("Split"))
  expect(await screen.findByDisplayValue("Mara listened.")).toBeTruthy() // otevre se nova kapitola
  expect(sent).toEqual([["POST", "/api/projects/1/chapters", { position: 2, text: "Mara listened." }]])
  expect([...screen.getByDisplayValue("2. Untitled").options].map(option => option.value)).toEqual(["11", "13", "12"])
  await waitFor(() => expect(sent.slice(1)).toEqual([["PUT", "/api/chapters/11", chapter(11, 1, "Tobias slept.")], ["PUT", "/api/chapters/12", chapter(12, 3, "The ship sank.")]]), { timeout: 3000 })
})

test("a found inconsistency selects its quote in the chapter", async () => {
  const { calls } = open([chapter(11, 1, "Tobias slept."), chapter(12, 2, "Mara had blue eyes.")], {}, () => '1. "blue eyes" – the codex says green.')
  await screen.findByDisplayValue("Tobias slept.")
  fireEvent.change(screen.getByDisplayValue("1. Untitled"), { target: { value: "12" } }) // otevre druhou kapitolu
  fireEvent.click(screen.getByText("Check consistency"))
  fireEvent.click(await screen.findByText('"blue eyes" – the codex says green.'))
  const text = screen.getByDisplayValue("Mara had blue eyes.")
  expect([text.selectionStart, text.selectionEnd]).toEqual([9, 18])
  expect(calls[0].user).toMatch(/^Story so far:\n"""\nTobias slept\.\n"""\n\nText to check:\n"""\nMara had blue eyes\.\n"""/) // bez vyberu se kontroluje cela kapitola
})
