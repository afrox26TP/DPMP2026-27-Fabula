// prehled projektu: seznam podle posledni zmeny, zalozeni a smazani projektu
import { useEffect, useState } from "react"
import { api } from "./api.js"

// updated_at je z SQLite v UTC a bez "T", napr. 2026-12-02 18:30:00
const when = time => new Date(time.replace(" ", "T") + "Z").toLocaleString()

export default function Projects() {
  const [projects, setProjects] = useState() // undefined = jeste se nacita
  const [name, setName] = useState("")
  const [error, setError] = useState("")
  const load = () => api("GET", "/projects").then(setProjects, e => setError(e.message))
  useEffect(() => { load() }, [])

  async function create(e) {
    e.preventDefault()
    try {
      await api("POST", "/projects", { name })
      setName("")
      setError("")
      load()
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
      </form>
      {error && <p className="error">{error}</p>}
      {projects?.length == 0 && <p>No projects yet.</p>}
      <ul className="projects">
        {projects?.map(p => (
          <li key={p.id}>
            <b>{p.name}</b>
            <span className="muted">{p.genre}</span>
            <span className="muted">{when(p.updated_at)}</span>
            <button onClick={() => remove(p)}>Delete</button>
          </li>
        ))}
      </ul>
    </main>
  )
}
