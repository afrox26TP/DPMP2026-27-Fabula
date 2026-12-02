// hlavni okno: neprihlasenemu ukaze prihlaseni, jinak podle adresy za # prehled projektu, editor nebo ucet
import { useEffect, useState } from "react"
import Account from "./Account.jsx"
import { api } from "./api.js"
import Editor from "./Editor.jsx"
import Login from "./Login.jsx"
import Projects from "./Projects.jsx"

export default function App() {
  const [user, setUser] = useState() // undefined = jeste nevime, null = neprihlaseny
  const [hash, setHash] = useState(location.hash) // #account, #project/3, jinak prehled projektu
  useEffect(() => {
    api("GET", "/auth/me").then(setUser, () => setUser(null))
    const out = () => setUser(null)
    const route = () => setHash(location.hash)
    window.addEventListener("logout", out) // posila ho api.js pri odpovedi 401
    window.addEventListener("hashchange", route) // odkazy i tlacitko zpet v prohlizeci
    return () => {
      window.removeEventListener("logout", out)
      window.removeEventListener("hashchange", route)
    }
  }, [])

  async function logout() {
    await api("POST", "/auth/logout")
    setUser(null)
  }

  if (user === undefined) return null
  if (!user) return <Login onLogin={setUser} />
  const project = hash.match(/^#project\/(\d+)$/)?.[1]
  return (
    <>
      <header>
        <h1>Fabula</h1>
        <a href="#">Projects</a>
        <a href="#account">{user.username}</a>
        <button onClick={logout}>Log out</button>
      </header>
      {hash == "#account" ? <Account user={user} onLogout={() => setUser(null)} />
        : project ? <Editor key={project} id={project} /> : <Projects />}
    </>
  )
}
