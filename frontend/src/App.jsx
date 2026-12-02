// hlavni okno: neprihlasenemu ukaze prihlaseni, jinak aplikaci
import { useEffect, useState } from "react"
import { api } from "./api.js"
import Login from "./Login.jsx"

export default function App() {
  const [user, setUser] = useState() // undefined = jeste nevime, null = neprihlaseny
  useEffect(() => { api("GET", "/auth/me").then(setUser, () => setUser(null)) }, [])

  async function logout() {
    await api("POST", "/auth/logout")
    setUser(null)
  }

  if (user === undefined) return null
  if (!user) return <Login onLogin={setUser} />
  return (
    <header>
      <h1>Fabula</h1>
      <span>{user.username}</span>
      <button onClick={logout}>Log out</button>
    </header>
  )
}
