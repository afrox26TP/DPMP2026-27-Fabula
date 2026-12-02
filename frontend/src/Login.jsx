// prihlaseni a registrace jednim formularem, cestu urci stisknute tlacitko
import { useState } from "react"
import { api } from "./api.js"

export default function Login({ onLogin }) {
  const [form, setForm] = useState({ username: "", password: "" })
  const [error, setError] = useState("")
  const change = e => setForm({ ...form, [e.target.name]: e.target.value })

  async function submit(e) {
    e.preventDefault()
    try {
      onLogin(await api("POST", `/auth/${e.nativeEvent.submitter.value}`, form))
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <form className="login" onSubmit={submit}>
      <h1>Fabula</h1>
      <input name="username" placeholder="Username" autoComplete="username" maxLength={50} required
        value={form.username} onChange={change} />
      <input name="password" type="password" placeholder="Password, at least 15 characters" autoComplete="current-password"
        minLength={15} required value={form.password} onChange={change} />
      {error && <p className="error">{error}</p>}
      <button value="login">Log in</button>
      <button value="register">Create account</button>
    </form>
  )
}
