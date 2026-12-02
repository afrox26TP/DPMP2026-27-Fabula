// sprava uctu: zmena hesla, vzhled (svetly, tmavy nebo podle systemu) a smazani uctu
import { useState } from "react"
import { api } from "./api.js"

export default function Account({ user, onLogout }) {
  const [form, setForm] = useState({ password: "", new_password: "" })
  const [theme, setTheme] = useState(localStorage.theme ?? "")
  const [error, setError] = useState("")
  const change = e => setForm({ ...form, [e.target.name]: e.target.value })
  // po zmene hesla i smazani uctu uz relace neplati, App ukaze prihlaseni
  const thenLogout = promise => promise.then(onLogout, e => setError(e.message))

  function changePassword(e) {
    e.preventDefault()
    thenLogout(api("PUT", "/auth/me", form).then(() => alert("Password changed. Log in with the new one.")))
  }

  function changeTheme(e) {
    setTheme(localStorage.theme = e.target.value)
    document.documentElement.style.colorScheme = e.target.value // prazdne = podle systemu (style.css)
  }

  function remove() {
    const answer = prompt(`This deletes the account with all its projects and styles. Type ${user.username} to confirm.`)
    if (answer == user.username) thenLogout(api("DELETE", "/auth/me"))
  }

  return (
    <main className="stack">
      <h2>Account {user.username}</h2>
      <form className="stack" onSubmit={changePassword}>
        <input type="password" name="password" placeholder="Current password" autoComplete="current-password" required
          value={form.password} onChange={change} />
        <input type="password" name="new_password" placeholder="New password, at least 15 characters" autoComplete="new-password"
          minLength={15} required value={form.new_password} onChange={change} />
        <button>Change password</button>
        <small className="muted">This logs you out everywhere, here too.</small>
      </form>
      <label>
        Theme{" "}
        <select value={theme} onChange={changeTheme}>
          <option value="">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>
      {error && <p className="error">{error}</p>}
      <button onClick={remove}>Delete account</button>
    </main>
  )
}
