// prehled projektu: seznam podle posledni zmeny, zalozeni, otevreni a smazani projektu
import { useEffect, useRef, useState } from "react"
import { api } from "./api.js"

// updated_at je z SQLite v UTC a bez "T", napr. 2026-12-02 18:30:00
const when = time => new Date(time.replace(" ", "T") + "Z").toLocaleString()

// projekt ze souboru: TXT je jedna kapitola, v Markdownu je "# " nazev a kazdy "## " zacina kapitolu (jako v exportu)
function parse(file, text) {
  const chapters = [], md = /\.(md|markdown)$/i.test(file)
  const [before, ...rest] = md ? text.split(/^##[ \t]+(.*)$/m) : [text] // za uvodem se stridaji nadpis a text kapitoly
  const heading = md && before.match(/^#[ \t]+(.*)$/m)
  const intro = (heading ? before.replace(heading[0], "") : before).trim()
  if (intro || !rest.length) chapters.push({ text: intro })
  for (let i = 0; i < rest.length; i += 2) chapters.push({ title: rest[i].trim(), text: rest[i + 1].trim() })
  return { name: ((heading && heading[1].trim()) || file.replace(/\.[^.]+$/, "")).slice(0, 100) || "Imported", chapters }
}

export default function Projects() {
  const [projects, setProjects] = useState() // undefined = jeste se nacita
  const [name, setName] = useState("")
  const [error, setError] = useState("")
  const picker = useRef()
  const load = () => api("GET", "/projects").then(setProjects, e => setError(e.message))
  useEffect(() => { load() }, [])

  async function create(e) {
    e.preventDefault()
    try {
      const project = await api("POST", "/projects", { name })
      await api("POST", `/projects/${project.id}/chapters`, {}) // prvni kapitola, do ktere se pise
      location.hash = `project/${project.id}` // rovnou otevre editor
    } catch (err) {
      setError(err.message)
    }
  }

  // zalozi projekt z vybraneho souboru a otevre ho
  async function importFile(e) {
    const file = e.target.files[0]
    e.target.value = "" // stejny soubor pujde vybrat znovu
    if (!file) return
    const bytes = await file.arrayBuffer()
    let text = new TextDecoder().decode(bytes)
    if (text.includes("�")) text = new TextDecoder("windows-1250").decode(bytes) // neni UTF-8, starsi Poznamkovy blok ukladal v kodovani Windows
    try {
      const { name, chapters } = parse(file.name, text.replace(/\r\n?/g, "\n"))
      const project = await api("POST", "/projects", { name })
      for (const chapter of chapters) await api("POST", `/projects/${project.id}/chapters`, chapter) // po jedne, at sedi poradi
      location.hash = `project/${project.id}`
    } catch (err) {
      setError(err.message)
    }
  }

  async function remove(project) {
    if (!confirm(`Delete "${project.name}" with all its chapters and codex?`)) return
    await api("DELETE", `/projects/${project.id}`).catch(e => setError(e.message))
    load()
  }

  return (
    <main>
      <form className="row" onSubmit={create}>
        <input placeholder="New project name" maxLength={100} required value={name} onChange={e => setName(e.target.value)} />
        <button>Create</button>
        <button type="button" onClick={() => picker.current.click()}>Import TXT or Markdown</button>
        <input ref={picker} type="file" accept=".txt,.md,.markdown" hidden onChange={importFile} />
      </form>
      {error && <p className="error">{error}</p>}
      {projects?.length == 0 && <p>No projects yet.</p>}
      <ul className="projects">
        {projects?.map(p => (
          <li key={p.id}>
            <a href={`#project/${p.id}`}>{p.name}</a>
            <span className="muted">{p.genre}</span>
            <span className="muted">{when(p.updated_at)}</span>
            <button onClick={() => remove(p)}>Delete</button>
          </li>
        ))}
      </ul>
    </main>
  )
}
