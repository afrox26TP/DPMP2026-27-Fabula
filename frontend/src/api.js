// volani REST API backendu (docs/02); pri chybe vyhodi Error s textem pro uzivatele a se status odpovedi
export async function api(method, path, body) {
  const res = await fetch("/api" + path, { method, headers: body && { "Content-Type": "application/json" }, body: body && JSON.stringify(body) })
  if (res.status == 401) window.dispatchEvent(new Event("logout")) // relace vyprsela nebo byla zrusena, App ukaze prihlaseni
  if (res.status == 204) return null
  const data = await res.json().catch(() => ({ detail: res.statusText })) // napr. chyba 500 prijde jako obycejny text
  if (res.ok) return data
  // u 422 je detail seznam chyb; odeslany vstup, ktery v nich backend opakuje, se nezobrazuje
  const detail = Array.isArray(data.detail) ? data.detail.map(e => `${e.loc.at(-1)}: ${e.msg}`).join(", ") : data.detail
  throw Object.assign(new Error(detail), { status: res.status })
}
