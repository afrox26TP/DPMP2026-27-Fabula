// hlavni okno: neprihlasenemu ukaze prihlaseni, jinak prehled projektu nebo ucet
import { useEffect, useState } from "react"
import Account from "./Account.jsx"
import { api } from "./api.js"
import Login from "./Login.jsx"
import Projects from "./Projects.jsx"

export default function App() {
  const [user, setUser] = useState() // undefined = jeste nevime, null = neprihlaseny
  const [view, setView] = useState("projects")
  useEffect(() => {
    api("GET", "/auth/me").then(setUser, () => setUser(null))
    const out = () => setUser(null)
    window.addEventListener("logout", out) // posila ho api.js pri odpovedi 401
    return () => window.removeEventListener("logout", out)
  }, [])

  async function logout() {
    await api("POST", "/auth/logout")
    setUser(null)
  }

  if (user === undefined) return null
  if (!user) return <Login onLogin={u => { setUser(u); setView("projects") }} />
  return (
    <>
      <header>
        <h1>Fabula</h1>
        <button onClick={() => setView("projects")}>Projects</button>
        <button onClick={() => setView("account")}>{user.username}</button>
        <button onClick={logout}>Log out</button>
      </header>
      {view == "account" ? <Account user={user} onLogout={() => setUser(null)} /> : <Projects />}
    </>
  )
}
