// kartoteka projektu: postavy, mista a predmety; zaskrtnute zaznamy se vkladaji do promptu modelu
import { useState } from "react"
import { api } from "./api.js"

const KINDS = { character: "Character", place: "Place", item: "Item" }
const kinds = Object.entries(KINDS).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)

export default function Codex({ projectId, codex, setCodex, saved, setError, describe }) {
  const [kind, setKind] = useState("character")
  const [name, setName] = useState("")
  const update = (entry, changes) => setCodex(codex.map(e => (e == entry ? { ...e, ...changes } : e))) // ulozi autosave editoru

  async function add(e) {
    e.preventDefault()
    if (e.nativeEvent.submitter.value == "ai") return (await describe(kind, name)) && setName("") // popis napise model
    const entry = await api("POST", `/projects/${projectId}/codex`, { kind, name }).catch(e => setError(e.message))
    if (!entry) return
    saved.current["codex" + entry.id] = JSON.stringify(entry)
    setCodex([...codex, entry])
    setName("")
  }

  async function remove(entry) {
    if (!confirm(`Delete "${entry.name}" from the codex?`)) return
    if (await api("DELETE", `/codex/${entry.id}`).then(() => true, e => setError(e.message))) setCodex(codex.filter(e => e != entry))
  }

  return (
    <details open>
      <summary>Codex ({codex.length})</summary>
      {codex.map(entry => (
        <div key={entry.id} className="entry">
          <div className="row">
            <select value={entry.kind} onChange={e => update(entry, { kind: e.target.value })}>{kinds}</select>
            <input placeholder="Name" maxLength={100} value={entry.name} onChange={e => update(entry, { name: e.target.value })} />
            <button onClick={() => remove(entry)}>Delete</button>
          </div>
          <textarea rows={3} placeholder="Description" value={entry.description} onChange={e => update(entry, { description: e.target.value })} />
          <label className="check">
            <input type="checkbox" checked={!!entry.in_context} onChange={e => update(entry, { in_context: e.target.checked })} /> Include in AI context
          </label>
        </div>
      ))}
      <form className="row" onSubmit={add}>
        <select value={kind} onChange={e => setKind(e.target.value)}>{kinds}</select>
        <input placeholder="New entry name" required maxLength={100} value={name} onChange={e => setName(e.target.value)} />
        <button>Add</button>
        <button value="ai" title="The AI writes the description from the story">Add with AI</button>
      </form>
    </details>
  )
}
