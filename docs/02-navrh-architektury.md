# Navrh architektury, REST API a datoveho modelu

## Architektura

```mermaid
flowchart LR
    UI["Prohlizec<br/>React + Vite, logika modelu llm/"]
    API["Backend :5002<br/>Python, FastAPI"]
    DB[("SQLite")]
    KC["KoboldCpp :5001"]
    GPU[("model GGUF ve VRAM")]
    UI -- "REST /api, JSON, cookie" --> API
    API -- "sqlite3" --> DB
    API -- "preposlany pozadavek, stream" --> KC
    KC --> GPU
```

| Cast | Technologie | Co dela |
|---|---|---|
| frontend | React + Vite | editor, projekty, kartoteka, ucet; bezi v nem i logika modelu z bodu 3 (`llm/`) |
| backend | Python, FastAPI | REST API, ucty a prihlaseni, jako jediny pracuje s databazi; pres `/api/llm` preposila pozadavky na KoboldCpp |
| databaze | SQLite | jeden soubor, pristup pres `sqlite3` bez ORM |
| LLM server | KoboldCpp | drzi model ve VRAM a generuje text (dok. 01) |

Vse bezi lokalne na `127.0.0.1`, backend servuje i sestaveny frontend, takze prohlizeci staci jedna adresa. Logika modelu (bod 3) bezi ve frontendu: text se streamuje rovnou do editoru a backend zustava tenky – ucty, data a brana, ktera pusti jen prihlaseneho a jen tri cesty, ktere logika pouziva. Nevyhoda: generuje se jen s otevrenou zalozkou.

Pokracovani pribehu: frontend si pres REST API nacte projekt a kapitoly → `llm/story.js` slozi prompt a posle ho na `/api/llm` → backend overi prihlaseni a streamuje odpoved z KoboldCpp → frontend novy text a pamet ulozi pres `PUT`.

Hesla Argon2id [1], prihlaseni = nahodny token v cookie `HttpOnly`, `SameSite=Strict` [2] a v tabulce `sessions` (bez `Secure`, vse bezi po HTTP jen na `127.0.0.1`).

## Datovy model

```mermaid
erDiagram
    users ||--o{ sessions : "ma"
    users ||--o{ projects : "vlastni"
    users ||--o{ styles : "vlastni"
    styles |o..o{ projects : "je pouzit v"
    projects ||--o{ chapters : "obsahuje"
    projects ||--o{ codex : "ma kartoteku"

    users {
        INTEGER id PK
        TEXT username UK
        TEXT password_hash "Argon2id"
    }
    sessions {
        TEXT token PK "nahodny, je i v cookie"
        INTEGER user_id FK
        TEXT created_at "relace plati 30 dni"
    }
    projects {
        INTEGER id PK
        INTEGER user_id FK
        INTEGER style_id FK "muze byt NULL"
        TEXT name
        TEXT genre
        TEXT premise
        TEXT outline
        TEXT memory "pamet pribehu z bodu 3"
        INTEGER memory_up_to "kolik znaku textu pamet pokryva"
        TEXT blurb "anotace, kterou muze navrhnout AI"
        TEXT updated_at "razeni prehledu projektu"
    }
    chapters {
        INTEGER id PK
        INTEGER project_id FK
        INTEGER position "poradi v rukopisu"
        TEXT title
        TEXT text
        TEXT summary "shrnuti kapitoly (AI nebo rucne)"
    }
    styles {
        INTEGER id PK
        INTEGER user_id FK
        TEXT name
        TEXT description
        TEXT samples "ukazky textu"
    }
    codex {
        INTEGER id PK
        INTEGER project_id FK
        TEXT kind "character, place nebo item"
        TEXT name
        TEXT description
        INTEGER in_context "1 = vklada se do promptu"
    }
```

Rukopis = kapitoly za sebou podle `position` (nova kapitola bez `position` jde na konec, `PUT` bez ni poradi nemeni, ostatni kapitoly backend neposouva, precislovani posle frontend); pro model se jejich texty spoji do jednoho (mezi nimi prazdny radek, bez nazvu) a novy text se pripise do posledni kapitoly. Pamet patri projektu; kdyz se zmeni text pred `memory_up_to`, frontend ji vynuluje a spocita znovu. Z kartoteky (postavy, mista, predmety) jdou do promptu zaznamy se zaskrtnutym `in_context`, styl projektu (popis + ukazky) se pripoji k systemovemu promptu (dok. 03). Import TXT a Markdownu dela frontend: ze souboru zalozi projekt a kapitoly pres stejne API (v Markdownu je `# ` nazev a kazdy `## ` zacina kapitolu, jako v exportu, a ma-li soubor vic nadpisu `# `, zacina kapitolu kazdy z nich; TXT je jedna kapitola; soubor muze byt v UTF-8, UTF-16 nebo windows-1250). Smazani uzivatele nebo projektu smaze i jeho data (`ON DELETE CASCADE`), smazani stylu jen vynuluje `projects.style_id` (`ON DELETE SET NULL`). SQLite cizi klice hlida jen s `PRAGMA foreign_keys = ON`, backend ho proto zapne na kazdem spojeni [3]. Kapitoly a kartoteka se ctou po projektech, proto maji index na cizim klici `project_id` (kapitoly spolu s `position`); bez nej SQLite prochazi celou tabulku pri cteni i pri mazani projektu [3]. Zmena kapitoly nebo zaznamu kartoteky zapise i `updated_at` projektu, oboji v jedne transakci.

## REST API

JSON, pole jako sloupce v diagramu (bez `password_hash`). Bez prihlaseni `401`, cizi nebo neexistujici zaznam `404`, spatny vstup `422`, chyba = `{"detail": ...}` (vychozi tvar FastAPI [4]: text, u `422` seznam chyb).

| Metoda a cesta | Co dela | Odpoved |
|---|---|---|
| POST `/api/auth/register` | zalozi ucet `{username, password}` a prihlasi | `201` + cookie, `409` jmeno je obsazene |
| POST `/api/auth/login` | overi heslo a zalozi relaci | `200` + cookie, `401` spatne jmeno nebo heslo |
| POST `/api/auth/logout` | smaze relaci | `204` |
| GET `/api/auth/me` | kdo je prihlaseny | `{id, username}` |
| PUT `/api/auth/me` | zmeni heslo `{password, new_password}` a odhlasi vsechny relace (i tuto) | `204`, `403` spatne puvodni heslo |
| DELETE `/api/auth/me` | smaze ucet i s daty | `204` |
| GET `/api/projects`, `/api/styles`, `/api/projects/{id}/chapters`, `/api/projects/{id}/codex` | seznam vlastnich zaznamu | pole zaznamu |
| POST na stejne cesty | zalozi zaznam | `201` + zaznam |
| GET, PUT, DELETE `/api/projects/{id}`, `/api/styles/{id}`, `/api/chapters/{id}`, `/api/codex/{id}` | nacte, nahradi (posila se cely zaznam), smaze | zaznam, po smazani `204` |
| GET `/api/projects/{id}/export.md`, `/api/projects/{id}/export.docx` | rukopis ke stazeni: nazev projektu a kapitoly podle `position`, v DOCX kazda od nove stranky | soubor Markdown nebo Word |
| POST `/api/llm/v1/chat/completions`, POST `/api/llm/api/extra/tokencount`, GET `/api/llm/api/extra/true_max_context_length` | preposle na KoboldCpp, jine cesty `404` | odpoved KoboldCpp, chat jako stream, `502` kdyz KoboldCpp nebezi |

Priklad: `PUT /api/chapters/7` s telem `{"position": 2, "title": "Boure", "text": "…", "summary": "…"}` vrati `200` a `{"id": 7, "project_id": 3, "position": 2, "title": "Boure", "text": "…", "summary": "…"}`.

Heslo musi mit aspon 15 znaku, kratsi je bez dvoufaktoroveho overeni slabe [5]. Backend prijme jen hlavicku `Host` `127.0.0.1` nebo `localhost` (jinak `400` s textem `Invalid host header`, obrana proti DNS rebindingu). Cookie se `SameSite` prohlizec posle i ze stranky na jinem portu localhostu, protoze do pojmu *site* se port nepocita [6]; backend proto odpovi `403` na kazdy pozadavek, jehoz hlavicka `Sec-Fetch-Site` neni `same-origin` (vlastni stranka) ani `none` (adresa zadana rucne nebo ze zalozky) [7, 8]. Plati to i pro dokumentaci API na `/docs`, kterou by jinak cizi stranka mohla vlozit do neviditelneho ramce a podstrcit uzivateli kliknuti treba na smazani uctu, a take pro odkazy na Fabulu z jinych stranek. Hlavicku prohlizec posila i po HTTP, protoze adresy localhostu bere jako duveryhodne [7]. Pozadavek bez ni backend pusti: chybi u curlu a testu, ale i ve starsich verzich prohlizecu (Safari ji posila az od verze 16.4 z brezna 2023), pro ktere [7] vyzaduje jeste kontrolu hlavicky `Origin`; Fabula ji vynechava, protoze pocita s aktualnim prohlizecem.

## Zdroje

1. OWASP. *Password Storage Cheat Sheet*. Online. [b. r.]. Dostupne z: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html. [cit. 2026-11-26].
2. OWASP. *Session Management Cheat Sheet*. Online. [b. r.]. Dostupne z: https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html. [cit. 2026-11-26].
3. SQLITE. *SQLite Foreign Key Support*. Online. 2026. Dostupne z: https://www.sqlite.org/foreignkeys.html. [cit. 2026-11-26].
4. FASTAPI. *Handling Errors*. Online. [b. r.]. Dostupne z: https://fastapi.tiangolo.com/tutorial/handling-errors/. [cit. 2026-11-26].
5. OWASP. *Authentication Cheat Sheet*. Online. [b. r.]. Dostupne z: https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html. [cit. 2026-12-01].
6. MOZILLA. *Site*. Online. 2026. Dostupne z: https://developer.mozilla.org/en-US/docs/Glossary/Site. [cit. 2026-12-01].
7. OWASP. *Cross-Site Request Forgery Prevention Cheat Sheet*. Online. [b. r.]. Dostupne z: https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html. [cit. 2026-12-01].
8. MOZILLA. *Sec-Fetch-Site header*. Online. 2026. Dostupne z: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Sec-Fetch-Site. [cit. 2026-12-01].
