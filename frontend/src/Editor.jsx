// editor projektu: pole pribehu, kapitoly a nastroje s modelem (llm/story.js)
import { useEffect, useRef, useState } from "react"
import { checkConsistency, continueStory, deriveStyle, describeEntry, mapRelations, rewritePassage, suggestIdeas, suggestOutline, suggestTitles, summarizeChapter, talkTo } from "../../llm/story.js"
import { stop } from "../../llm/kobold.js"
import { api } from "./api.js"
import Codex from "./Codex.jsx"
import Relations from "./Relations.jsx"

const join = chapters => chapters.map(c => c.text).join("\n\n") // pro model jsou kapitoly jeden text (docs/02)

export default function Editor({ id }) {
  const [project, setProject] = useState()
  const [chapters, setChapters] = useState([])
  const [codex, setCodex] = useState([])
  const [styles, setStyles] = useState([]) // styly uzivatele, projekt pouziva jeden z nich (style_id)
  const [current, setCurrent] = useState() // id otevrene kapitoly
  const [busy, setBusy] = useState("") // co prave dela model, editor je mezitim jen ke cteni
  const [plan, setPlan] = useState("")
  const [ideas, setIdeas] = useState([])
  const [titles, setTitles] = useState([]) // navrhy nazvu od modelu
  const [relations, setRelations] = useState([]) // vztahy mezi postavami pro graf, [kdo, vztah, ke komu]
  const [issues, setIssues] = useState() // rozpory z kontroly konzistence, [] = zadne
  const [person, setPerson] = useState() // id postavy z kartoteky, se kterou se mluvi
  const [talk, setTalk] = useState([]) // rozhovor s ni: { from: "user" | "character", text }
  const [say, setSay] = useState("") // rozepsana replika
  const [instruction, setInstruction] = useState("") // pokyn pro prepis vyberu
  const [undo, setUndo] = useState() // projekt a kapitoly pred posledni zmenou od modelu
  const [error, setError] = useState("")
  const [unsaved, setUnsaved] = useState("") // chyba ukladani, zmizi po dalsim uspesnem ulozeni
  const saved = useRef({}) // naposled ulozena podoba projektu a kapitol (JSON), uklada se jen zmena
  const flush = useRef() // ulozi zmeny hned, vola se i pri odchodu z editoru
  const area = useRef()

  useEffect(() => {
    Promise.all([...["", "/chapters", "/codex"].map(path => `/projects/${id}${path}`), "/styles"].map(path => api("GET", path))).then(([p, list, entries, own]) => {
      saved.current = Object.fromEntries([["project", JSON.stringify(p)], ...list.map(c => [c.id, JSON.stringify(c)]),
        ...entries.map(e => ["codex" + e.id, JSON.stringify(e)]), ...own.map(s => ["style" + s.id, JSON.stringify(s)])])
      setProject(p)
      setChapters(list)
      setCodex(entries)
      setStyles(own)
      setCurrent(list[0]?.id)
    }, e => setError(e.message))
    return () => { stop(); flush.current?.() } // odchod z editoru zastavi i model
  }, [id])

  // vterinu po posledni zmene ulozi, co se zmenilo
  useEffect(() => {
    if (!project) return
    const put = (key, path, body) => {
      const json = JSON.stringify(body)
      if (saved.current[key] == json) return
      saved.current[key] = json
      return api("PUT", path, body).catch(e => { delete saved.current[key]; throw e }) // co se neulozilo, zkusi dalsi ukladani znovu
    }
    flush.current = () => Promise.all([put("project", `/projects/${id}`, project), ...chapters.map(c => put(c.id, `/chapters/${c.id}`, c)),
      ...codex.map(e => put("codex" + e.id, `/codex/${e.id}`, e)), ...styles.map(s => put("style" + s.id, `/styles/${s.id}`, s))])
      .then(done => { setUnsaved(""); return done }, e => setUnsaved(`Not saved: ${e.message}`))
    const timer = setTimeout(flush.current, 1000)
    return () => clearTimeout(timer)
  }, [project, chapters, codex, styles])

  // kdyz model pise pokracovani, je videt konec textu
  useEffect(() => { if (busy == "Writing" && area.current) area.current.scrollTop = area.current.scrollHeight }, [busy, chapters])

  const edit = changes => change(chapters.map(c => (c.id == current ? { ...c, ...changes } : c)))
  const renumber = list => list.map((c, i) => (c.position == i + 1 ? c : { ...c, position: i + 1 })) // poradi posila frontend (docs/02)

  function change(next) {
    const upTo = project.memory_up_to
    if (join(next).slice(0, upTo) != join(chapters).slice(0, upTo))
      setProject({ ...project, memory: "", memory_up_to: 0 }) // zmena uz shrnuteho textu, pamet se pri dalsim pokracovani spocita znovu (docs/02)
    setChapters(next)
    setUndo() // po vlastni uprave by Undo vratilo i ji
  }

  async function addChapter() {
    const chapter = await api("POST", `/projects/${id}/chapters`, {}).catch(e => setError(e.message))
    if (!chapter) return
    saved.current[chapter.id] = JSON.stringify(chapter)
    setChapters([...chapters, chapter])
    setCurrent(chapter.id)
    setUndo()
  }

  // rozdeli otevrenou kapitolu u kurzoru, text za kurzorem dostane nova kapitola hned za ni
  async function split() {
    const at = area.current.selectionStart, i = chapters.indexOf(chapter)
    const added = await api("POST", `/projects/${id}/chapters`, { position: chapter.position + 1, text: chapter.text.slice(at).trimStart() })
      .catch(e => setError(e.message))
    if (!added) return
    saved.current[added.id] = JSON.stringify(added)
    change(renumber([...chapters.slice(0, i), { ...chapter, text: chapter.text.slice(0, at).trimEnd() }, added, ...chapters.slice(i + 1)]))
    setCurrent(added.id)
  }

  // posune otevrenou kapitolu o jedno misto (step -1 nahoru, 1 dolu)
  function move(step) {
    const list = [...chapters], i = list.indexOf(chapter)
    list.splice(i + step, 0, ...list.splice(i, 1))
    change(renumber(list))
  }

  async function remove() {
    if (!confirm(`Delete chapter "${chapter.title || "Untitled"}" with all its text?`)) return
    if (!(await api("DELETE", `/chapters/${chapter.id}`).then(() => true, e => setError(e.message)))) return
    const i = chapters.indexOf(chapter)
    change(chapters.filter(c => c != chapter))
    setCurrent(chapters[i ? i - 1 : 1]?.id) // predchozi kapitola, u prvni ta dalsi
  }

  // story.js pise memoryUpTo; z kartoteky dostane model jen zaskrtnute zaznamy, k nim styl projektu
  const toStory = () => ({ ...project, text: join(chapters), memoryUpTo: project.memory_up_to, codex: codex.filter(e => e.in_context), style })
  const show = (id, text) => setChapters(list => list.map(c => (c.id == id ? { ...c, text } : c))) // prubezny text od modelu
  const start = () => join([...chapters.slice(0, chapters.indexOf(chapter)), { text: "" }]).length // kde otevrena kapitola zacina v celem textu

  // spusti nastroj modelu; pri chybe se rozepsany text a osnova vrati
  async function run(status, job) {
    setBusy(status)
    setError("")
    try {
      await job()
      return true
    } catch (e) {
      setChapters(chapters)
      setProject(p => ({ ...p, outline: project.outline }))
      setError(e.name == "AbortError" ? "Stopped." : e.message)
    } finally {
      setBusy("")
    }
  }
  const undoable = (status, job) => run(status, async () => { await job(); setUndo({ project, chapters }) })

  // nastroj nad celym pribehem: story.js nejdriv doplni pamet, editor ukazuje postup a pamet uklada po kazdem hotovem kroku (zustane i po chybe a Stop)
  async function withMemory(job) {
    const story = toStory()
    const keep = () => setProject(p => ({ ...p, memory: story.memory, memory_up_to: story.memoryUpTo }))
    try {
      return await job(story, status => { setBusy(status); keep() })
    } finally {
      keep()
    }
  }

  // pripise dalsi kus pribehu na konec posledni kapitoly; idea = vybrany navrh deje, jinak dej naplanuje model
  const write = idea => undoable("Writing", async () => {
    const last = chapters.at(-1)
    const add = text => (last.text ? `${last.text}\n\n${text}` : text)
    let streamed = ""
    setCurrent(last.id)
    setPlan("")
    setIdeas([])
    show(last.id, add(await withMemory((story, onStatus) => continueStory(story, setPlan, piece => show(last.id, add(streamed += piece)), idea, onStatus))))
  })

  // navrhy nazvu (vybrany se stane nazvem projektu) a anotace k projektu
  const nameIt = () => undoable("Thinking up titles", async () => {
    const { titles, blurb } = await withMemory(suggestTitles)
    setTitles(titles)
    setProject(p => ({ ...p, blurb }))
  })

  const relate = () => run("Mapping relationships", async () => setRelations(await withMemory(mapRelations)))
  const suggest = () => run("Thinking up ideas", async () => setIdeas(await suggestIdeas(toStory())))
  const summarize = () => undoable("Summarizing", async () => edit({ summary: await summarizeChapter(chapter.text) }))

  // novy zaznam kartoteky s popisem od modelu
  const describe = (kind, name) => run("Describing", async () => {
    const entry = await api("POST", `/projects/${id}/codex`, { kind, name, description: await describeEntry(toStory(), kind, name) })
    saved.current["codex" + entry.id] = JSON.stringify(entry)
    setCodex(list => [...list, entry])
  })

  // novy styl odvozeny z textu pribehu, projekt ho hned pouzije
  const makeStyle = () => run("Deriving the style", async () => {
    const created = await api("POST", "/styles", { name: `${project.name} (style)`.slice(0, 100), ...await deriveStyle(join(chapters)) })
    saved.current["style" + created.id] = JSON.stringify(created)
    setStyles(list => [...list, created])
    setProject(p => ({ ...p, style_id: created.id }))
  })
  const editStyle = changes => setStyles(list => list.map(s => (s.id == style.id ? { ...s, ...changes } : s)))

  async function removeStyle() {
    if (!confirm(`Delete style "${style.name}"? Projects that use it will have no style.`)) return
    if (!(await api("DELETE", `/styles/${style.id}`).then(() => true, e => setError(e.message)))) return
    setStyles(list => list.filter(s => s != style))
    setProject({ ...project, style_id: null })
    setUndo() // Undo by vratilo smazany styl
  }

  const makeOutline = () => undoable("Outlining", async () => {
    let streamed = ""
    const outline = await suggestOutline(project, piece => setProject({ ...project, outline: streamed += piece }))
    setProject({ ...project, outline })
  })

  // prepise oznaceny kus otevrene kapitoly podle pokynu, nebo ho zkrati, rozsiri ci opravi (kind); text se ukazuje prubezne
  const rewrite = (status, kind) => undoable(status, async () => {
    const { selectionStart: from, selectionEnd: to } = area.current, at = start()
    const put = text => chapter.text.slice(0, from) + text + chapter.text.slice(to)
    let streamed = ""
    const text = await rewritePassage(toStory(), at + from, at + to, instruction, piece => show(chapter.id, put(streamed += piece)), kind)
    edit({ text: put(text) }) // prepis uz shrnuteho textu vynuluje pamet
  })

  // kontrola konzistence vyberu, bez vyberu cele otevrene kapitoly
  const check = () => run("Checking consistency", async () => {
    const { selectionStart, selectionEnd } = area.current, whole = selectionStart == selectionEnd, at = start()
    setIssues()
    setIssues(await withMemory((story, onStatus) => checkConsistency(story, at + (whole ? 0 : selectionStart), at + (whole ? chapter.text.length : selectionEnd), onStatus)))
  })

  // klik na rozpor oznaci v kapitole citaci, kterou model uvedl (kdyz ji najde)
  function find(issue) {
    const quote = issue.match(/["“](.+?)["”]/)?.[1], i = quote ? chapter.text.indexOf(quote) : -1
    if (i < 0) return
    area.current.focus()
    area.current.setSelectionRange(i, i + quote.length)
  }

  // replika postave z kartoteky; odpoved se ukazuje prubezne, pri chybe nebo Stop se vrati rozhovor i rozepsana replika
  async function send(e) {
    e.preventDefault()
    if (!say.trim()) return
    const history = [...talk, { from: "user", text: say.trim() }]
    let streamed = ""
    setSay("")
    const done = await run(`Talking to ${who.name}`, async () => {
      setTalk(history)
      const text = await withMemory((story, onStatus) => talkTo(story, who, history, piece => setTalk([...history, { from: "character", text: streamed += piece }]), onStatus))
      setTalk([...history, { from: "character", text }])
    })
    if (!done) {
      setTalk(talk)
      setSay(say)
    }
  }

  // stahne rukopis z backendu (docx nebo md); rozepsane zmeny se nejdriv ulozi
  async function download(format) {
    if (await flush.current()) location.href = `/api/projects/${id}/export.${format}`
  }

  function revert() {
    setProject(undo.project)
    setChapters(undo.chapters)
    setUndo()
  }

  if (!project) return error && <p className="error">{error}</p>
  const chapter = chapters.find(c => c.id == current)
  const style = styles.find(s => s.id == project.style_id)
  const characters = codex.filter(e => e.kind == "character"), who = characters.find(c => c.id == person) ?? characters[0]
  const field = (key, label, rows) => {
    const props = { value: project[key], onChange: e => { setProject({ ...project, [key]: e.target.value }); setUndo() } }
    return <label>{label}{rows ? <textarea rows={rows} {...props} /> : <input {...props} />}</label>
  }

  return (
    <main className="editor">
      <fieldset className="stack" disabled={!!busy}>
        {field("name", "Title")}
        {titles.length > 0 && <p className="muted">Pick a title:</p>}
        {titles.map(t => <button key={t} className="idea" onClick={() => { setProject({ ...project, name: t.slice(0, 100) }); setTitles([]); setUndo() }}>{t}</button>)}
        {field("blurb", "Blurb", 4)}
        <button onClick={nameIt}>Suggest title and blurb</button>
        {field("genre", "Genre")}
        {field("premise", "Premise", 4)}
        {field("outline", "Outline", 8)}
        <button onClick={makeOutline}>Suggest outline</button>
        {field("memory", `Story memory, covers ${project.memory_up_to} of ${join(chapters).length} characters`, 8)}
        <label>Style<select value={project.style_id ?? ""} onChange={e => { setProject({ ...project, style_id: +e.target.value || null }); setUndo() }}>
          <option value="">No style</option>
          {styles.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>
        {style && <label>Style guide (sent to the model with every request)<textarea rows={6} value={style.description} onChange={e => editStyle({ description: e.target.value })} /></label>}
        {style && <label>Style sample (the model imitates its voice)<textarea rows={3} value={style.samples} onChange={e => editStyle({ samples: e.target.value })} /></label>}
        <div className="row">
          <button onClick={makeStyle}>Derive style from the story</button>
          {style && <button onClick={removeStyle}>Delete style</button>}
        </div>
        <Codex projectId={id} codex={codex} setCodex={setCodex} saved={saved} setError={setError} describe={describe} />
        <div className="row">
          <button onClick={() => download("docx")}>Export DOCX</button>
          <button onClick={() => download("md")}>Export Markdown</button>
        </div>
      </fieldset>
      <section>
        <fieldset className="row" disabled={!!busy}>
          <select value={current ?? ""} onChange={e => setCurrent(+e.target.value)}>
            {chapters.map((c, i) => <option key={c.id} value={c.id}>{`${i + 1}. ${c.title || "Untitled"}`}</option>)}
          </select>
          {chapter && <input placeholder="Chapter title" value={chapter.title} onChange={e => edit({ title: e.target.value })} />}
          <button onClick={addChapter}>New chapter</button>
          {chapter && <>
            <button onClick={() => move(-1)} disabled={chapter == chapters[0]} title="Move chapter up">↑</button>
            <button onClick={() => move(1)} disabled={chapter == chapters.at(-1)} title="Move chapter down">↓</button>
            <button onClick={split} title="Text after the cursor becomes a new chapter">Split</button>
            <button onClick={remove}>Delete</button>
          </>}
        </fieldset>
        {chapter && <fieldset className="row" disabled={!!busy}>
          <textarea rows={2} placeholder="Chapter summary" value={chapter.summary ?? ""} onChange={e => edit({ summary: e.target.value })} />
          <button onClick={summarize}>Summarize</button>
        </fieldset>}
        {chapter && <textarea ref={area} className="text" readOnly={!!busy} value={chapter.text} onChange={e => edit({ text: e.target.value })} />}
        <fieldset className="row" disabled={!!busy || !chapter}>
          <button onClick={() => write()}>Continue</button>
          <button onClick={suggest}>Ideas</button>
          <input placeholder="How to rewrite the selection (optional)" value={instruction} onChange={e => setInstruction(e.target.value)} />
          <button onClick={() => rewrite("Rewriting")}>Rewrite selection</button>
          <button onClick={() => rewrite("Shortening", "Shorten")} title="Shorten the selection to about half">Shorten</button>
          <button onClick={() => rewrite("Expanding", "Expand")} title="Expand the selection to about twice its length">Expand</button>
          <button onClick={() => rewrite("Proofreading", "Proofread")} title="Fix spelling, grammar and punctuation in the selection">Proofread</button>
          {undo && <button onClick={revert}>Undo</button>}
        </fieldset>
        <fieldset className="row" disabled={!!busy || !chapter}>
          <button onClick={relate} title="Graph of the relationships between the characters">Relationships</button>
          <button onClick={check} title="Check the selection, or the whole chapter, against the codex, the story memory and the text before it">Check consistency</button>
        </fieldset>
        {busy && <p className="muted">{busy}… <button onClick={stop}>Stop</button></p>}
        {ideas.length > 0 && <p className="muted">Pick an idea to write it next:</p>}
        {ideas.map(idea => <button key={idea} className="idea" disabled={!!busy} onClick={() => write(idea)}>{idea}</button>)}
        {plan && <p className="muted plan">Plan: {plan}</p>}
        {relations.length > 0 && <Relations relations={relations} hide={() => setRelations([])} />}
        {issues && <p className="muted">{issues.length ? "Possible inconsistencies, click one to select its quote:" : "No inconsistencies found."}</p>}
        {issues?.map((issue, i) => <button key={i} className="idea" onClick={() => find(issue)}>{issue}</button>)}
        <details>
          <summary>Talk to a character</summary>
          {who ? <form onSubmit={send}><fieldset className="stack" disabled={!!busy}>
            <select value={who.id} onChange={e => { setPerson(+e.target.value); setTalk([]) }}>
              {characters.map(c => <option key={c.id} value={c.id}>{c.name || "Unnamed"}</option>)}
            </select>
            {talk.map((m, i) => <p key={i} className="plan"><b>{m.from == "user" ? "You" : who.name}:</b> {m.text}</p>)}
            <div className="row"><input required placeholder={`Say something to ${who.name}`} value={say} onChange={e => setSay(e.target.value)} /><button>Send</button></div>
          </fieldset></form> : <p className="muted">Add a character to the codex to talk to them.</p>}
        </details>
        {unsaved && <p className="error">{unsaved}</p>}
        {error && <p className="error">{error}</p>}
      </section>
    </main>
  )
}
