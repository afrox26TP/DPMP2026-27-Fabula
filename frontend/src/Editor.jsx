// editor projektu: pole pribehu, kapitoly a pokracovani pribehu modelem (llm/story.js)
import { useEffect, useRef, useState } from "react"
import { continueStory } from "../../llm/story.js"
import { api } from "./api.js"

const join = chapters => chapters.map(c => c.text).join("\n\n") // pro model jsou kapitoly jeden text (docs/02)

export default function Editor({ id }) {
  const [project, setProject] = useState()
  const [chapters, setChapters] = useState([])
  const [current, setCurrent] = useState() // id otevrene kapitoly
  const [busy, setBusy] = useState(false) // model pise, editor je jen ke cteni
  const [plan, setPlan] = useState("")
  const [error, setError] = useState("")
  const saved = useRef({}) // naposled ulozena podoba projektu a kapitol (JSON), uklada se jen zmena
  const flush = useRef() // ulozi zmeny hned, vola se i pri odchodu z editoru
  const area = useRef()

  useEffect(() => {
    Promise.all([api("GET", `/projects/${id}`), api("GET", `/projects/${id}/chapters`)]).then(([p, list]) => {
      saved.current = Object.fromEntries([["project", JSON.stringify(p)], ...list.map(c => [c.id, JSON.stringify(c)])])
      setProject(p)
      setChapters(list)
      setCurrent(list[0]?.id)
    }, e => setError(e.message))
    return () => flush.current?.()
  }, [id])

  // vterinu po posledni zmene ulozi, co se zmenilo
  useEffect(() => {
    if (!project) return
    const put = (key, path, body) => {
      const json = JSON.stringify(body)
      if (saved.current[key] == json) return
      saved.current[key] = json
      return api("PUT", path, body)
    }
    flush.current = () => Promise.all([put("project", `/projects/${id}`, project), ...chapters.map(c => put(c.id, `/chapters/${c.id}`, c))])
      .catch(e => setError(`Not saved: ${e.message}`))
    const timer = setTimeout(flush.current, 1000)
    return () => clearTimeout(timer)
  }, [project, chapters])

  // kdyz model pise, je videt konec textu
  useEffect(() => { if (busy && area.current) area.current.scrollTop = area.current.scrollHeight }, [busy, chapters])

  function edit(changes) {
    const next = chapters.map(c => (c.id == current ? { ...c, ...changes } : c))
    const upTo = project.memory_up_to
    if (join(next).slice(0, upTo) != join(chapters).slice(0, upTo))
      setProject({ ...project, memory: "", memory_up_to: 0 }) // zmena uz shrnuteho textu, pamet se pri dalsim pokracovani spocita znovu (docs/02)
    setChapters(next)
  }

  async function addChapter() {
    const chapter = await api("POST", `/projects/${id}/chapters`, {}).catch(e => setError(e.message))
    if (!chapter) return
    saved.current[chapter.id] = JSON.stringify(chapter)
    setChapters([...chapters, chapter])
    setCurrent(chapter.id)
  }

  // pripise dalsi kus pribehu na konec posledni kapitoly, text se ukazuje prubezne
  async function write() {
    const last = chapters.at(-1)
    const story = { ...project, text: join(chapters), memoryUpTo: project.memory_up_to }
    const show = text => setChapters(list => list.map(c => (c.id == last.id ? { ...c, text } : c)))
    const add = text => (last.text ? `${last.text}\n\n${text}` : text)
    let streamed = ""
    setBusy(true)
    setCurrent(last.id)
    setPlan("")
    setError("")
    try {
      show(add(await continueStory(story, setPlan, piece => show(add(streamed += piece)))))
    } catch (e) {
      show(last.text) // rozepsany text se zahodi
      setError(e.message)
    } finally {
      setProject(p => ({ ...p, memory: story.memory, memory_up_to: story.memoryUpTo })) // pamet se mohla doplnit i pred chybou
      setBusy(false)
    }
  }

  if (!project) return error && <p className="error">{error}</p>
  const chapter = chapters.find(c => c.id == current)
  const field = (key, label, rows) => {
    const props = { value: project[key], onChange: e => setProject({ ...project, [key]: e.target.value }) }
    return <label>{label}{rows ? <textarea rows={rows} {...props} /> : <input {...props} />}</label>
  }

  return (
    <main className="editor">
      <fieldset className="stack" disabled={busy}>
        {field("name", "Title")}
        {field("genre", "Genre")}
        {field("premise", "Premise", 4)}
        {field("outline", "Outline", 8)}
        {field("memory", `Story memory, covers ${project.memory_up_to} of ${join(chapters).length} characters`, 8)}
      </fieldset>
      <section>
        <fieldset className="row" disabled={busy}>
          <select value={current ?? ""} onChange={e => setCurrent(+e.target.value)}>
            {chapters.map((c, i) => <option key={c.id} value={c.id}>{`${i + 1}. ${c.title || "Untitled"}`}</option>)}
          </select>
          {chapter && <input placeholder="Chapter title" value={chapter.title} onChange={e => edit({ title: e.target.value })} />}
          <button onClick={addChapter}>New chapter</button>
        </fieldset>
        {chapter && <textarea ref={area} className="text" readOnly={busy} value={chapter.text} onChange={e => edit({ text: e.target.value })} />}
        <button onClick={write} disabled={busy || !chapters.length}>{busy ? "Writing…" : "Continue"}</button>
        {plan && <p className="muted plan">Plan: {plan}</p>}
        {error && <p className="error">{error}</p>}
      </section>
    </main>
  )
}
