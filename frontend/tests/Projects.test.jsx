// prehled projektu: seznam, zalozeni, smazani a import ze souboru TXT a Markdown
import { fireEvent, render, screen } from "@testing-library/react"
import Projects from "../src/Projects.jsx"

// falesny backend: GET vraci seznam projektu, ostatni pozadavky zapise do sent; novy projekt ma id 7
function backend(projects = []) {
  const sent = []
  vi.stubGlobal("fetch", async (url, { method, body }) => {
    if (method != "GET") sent.push([method, url, body && JSON.parse(body)])
    return Response.json(method == "GET" ? projects : { id: 7 })
  })
  return sent
}
const file = (name, bytes) => ({ name, arrayBuffer: async () => new Uint8Array(bytes).buffer })
const utf8 = text => new TextEncoder().encode(text)
const utf16 = text => [255, 254, ...[...text].flatMap(c => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])] // little endian se znackou BOM

beforeEach(() => { location.hash = "" })

test("the list links every project to its editor", async () => {
  backend([{ id: 3, name: "The Dead Channel", genre: "Mystery", updated_at: "2026-12-02 18:30:00" }])
  render(<Projects />)
  expect((await screen.findByText("The Dead Channel")).getAttribute("href")).toBe("#project/3")
  expect(screen.getByText(new Date("2026-12-02T18:30:00Z").toLocaleString())).toBeTruthy() // cas z SQLite je v UTC
  expect(screen.queryByText("No projects yet.")).toBeNull()
})

test("a new project gets its first chapter and opens", async () => {
  const sent = backend()
  render(<Projects />)
  await screen.findByText("No projects yet.")
  fireEvent.change(screen.getByPlaceholderText("New project name"), { target: { value: "Static" } })
  fireEvent.click(screen.getByText("Create"))
  await vi.waitFor(() => expect(location.hash).toBe("#project/7"))
  expect(sent).toEqual([["POST", "/api/projects", { name: "Static" }], ["POST", "/api/projects/7/chapters", {}]])
})

test("Delete asks first", async () => {
  const sent = backend([{ id: 3, name: "Static", genre: "", updated_at: "2026-12-02 18:30:00" }])
  vi.stubGlobal("confirm", vi.fn(() => false))
  render(<Projects />)
  fireEvent.click(await screen.findByText("Delete"))
  expect(confirm).toHaveBeenCalledWith('Delete "Static" with all its chapters and codex?')
  expect(sent).toEqual([])
  confirm.mockReturnValue(true)
  fireEvent.click(screen.getByText("Delete"))
  await vi.waitFor(() => expect(sent).toEqual([["DELETE", "/api/projects/3", undefined]]))
})

test.each([
  ["a Markdown export", file("book.md", utf8("# The Dead Channel\r\n\r\nA note.\r\n\r\n## One\r\n\r\nMara listened.\r\n\r\n## Two\r\n\r\nThe ship sank.\r\n")),
    "The Dead Channel", [{ text: "A note." }, { title: "One", text: "Mara listened." }, { title: "Two", text: "The ship sank." }]],
  ["Markdown with several # headings", file("notes.markdown", utf8("# One\nMara listened.\n# Two\nThe ship sank.")),
    "notes", [{ title: "One", text: "Mara listened." }, { title: "Two", text: "The ship sank." }]],
  ["a UTF-16 text file", file("příběh.txt", utf16("Žluťoučký kůň")), "příběh", [{ text: "Žluťoučký kůň" }]],
  ["a windows-1250 text file", file("old.txt", [0x8e, 0x6c, 0x75, 0x9d]), "old", [{ text: "Žluť" }]],
])("%s is imported as a project with its chapters", async (_, picked, name, chapters) => {
  const sent = backend()
  const { container } = render(<Projects />)
  fireEvent.change(container.querySelector("input[type=file]"), { target: { files: [picked] } })
  await vi.waitFor(() => expect(location.hash).toBe("#project/7"))
  expect(sent).toEqual([["POST", "/api/projects", { name }], ...chapters.map(chapter => ["POST", "/api/projects/7/chapters", chapter])])
})
