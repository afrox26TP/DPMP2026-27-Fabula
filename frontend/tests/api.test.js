// volani backendu: api() vraci data, pri chybe vyhodi Error s textem pro uzivatele
import { api } from "../src/api.js"

const reply = (status, body) => vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status, statusText: "Server Error" })))
const error = promise => promise.then(() => null, e => e)

test("sends JSON and returns the data", async () => {
  reply(200, '{"id": 1}')
  expect(await api("POST", "/projects", { name: "Story" })).toEqual({ id: 1 })
  expect(fetch).toHaveBeenCalledWith("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"name":"Story"}' })
})

test("204 has no content", async () => {
  reply(204, null)
  expect(await api("DELETE", "/projects/1")).toBe(null)
})

test("422 names the field and never shows what was sent", async () => {
  reply(422, JSON.stringify({ detail: [{ loc: ["body", "password"], msg: "String should have at least 15 characters", input: "secret" }] }))
  const e = await error(api("POST", "/auth/register", {}))
  expect([e.message, e.status]).toEqual(["password: String should have at least 15 characters", 422])
})

test("401 tells the app to show the login", async () => {
  const logout = vi.fn()
  window.addEventListener("logout", logout)
  reply(401, '{"detail": "Not logged in"}')
  expect((await error(api("GET", "/projects"))).message).toBe("Not logged in")
  expect(logout).toHaveBeenCalledOnce()
})

test("an error that is not JSON still gives a message", async () => {
  reply(500, "Internal Server Error")
  expect((await error(api("GET", "/projects"))).message).toBe("Server Error")
})
