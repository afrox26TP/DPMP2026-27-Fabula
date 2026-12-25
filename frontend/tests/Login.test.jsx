// prihlaseni a registrace jednim formularem
import { fireEvent, render, screen } from "@testing-library/react"
import Login from "../src/Login.jsx"

function fill() {
  fireEvent.change(screen.getByPlaceholderText("Username"), { target: { value: "ann" } })
  fireEvent.change(screen.getByPlaceholderText(/Password/), { target: { value: "a long test password" } })
}

test.each([["Log in", "/api/auth/login"], ["Create account", "/api/auth/register"]])("%s posts the form to %s", async (button, path) => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ id: 1, username: "ann" })))
  const onLogin = vi.fn()
  render(<Login onLogin={onLogin} />)
  fill()
  fireEvent.click(screen.getByText(button))
  await vi.waitFor(() => expect(onLogin).toHaveBeenCalledWith({ id: 1, username: "ann" }))
  expect(fetch).toHaveBeenCalledWith(path, expect.objectContaining({ method: "POST", body: '{"username":"ann","password":"a long test password"}' }))
})

test("a wrong password shows the error and does not log in", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ detail: "Wrong username or password" }, { status: 401 }))
  const onLogin = vi.fn()
  render(<Login onLogin={onLogin} />)
  fill()
  fireEvent.click(screen.getByText("Log in"))
  expect(await screen.findByText("Wrong username or password")).toBeTruthy()
  expect(onLogin).not.toHaveBeenCalled()
})
