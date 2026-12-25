# Testy a optimalizace

## Testy

71 automatickych testu, zadny nepotrebuje model, sit ani prohlizec a oba prikazy dobehnou za par sekund. Backend: `python -m pytest backend/tests` (22 testu). Frontend a logika modelu: `npm test` ve `frontend/` (49 testu).

- **Backend** – pytest vola skutecnou aplikaci FastAPI pres `TestClient` [1], pozadavek tedy projde kontrolou `Host` a `Sec-Fetch-Site`, prihlasenim i SQL. Kazdy test ma vlastni prazdnou databazi v docasne slozce (`tmp_path` [2], cestu v `db.DB` vymeni `monkeypatch` [3]), `data/fabula.db` se nikdy neotevre. KoboldCpp nahrazuje `httpx.MockTransport` [4], takze jde vyzkouset i stream a nedostupny server.
- **Frontend** – Vitest s jsdom misto prohlizece [5] a Testing Library, ktera komponenty ovlada jako uzivatel: vyplni pole, klikne, ceka na text [6]. `fetch` nahrazuje falesny backend a falesny KoboldCpp (`tests/kobold.js`: odpovedi jako proud SSE, 4,5 znaku na token). Ten si kazdy pozadavek zapise, testy tak kontroluji i zneni promptu a samplery.

| soubor | testu | co hlida |
|---|---|---|
| `backend/tests/test_auth.py` | 6 | registrace (hash Argon2id, kratke heslo, obsazene jmeno), prihlaseni a odhlaseni, konec relace po 30 dnech, zmena hesla odhlasi vsude, smazani uctu i s daty |
| `test_projects.py` | 4 | projekty a styly, razeni prehledu, cizi data vraci 404, smazany styl se projektu vynuluje |
| `test_chapters.py` | 5 | poradi kapitol, rozdeleni, `PUT` bez `position`, kartoteka, smazani projektu i s kapitolami |
| `test_export.py` | 3 | export Markdown a DOCX (platny zip a XML), migrace dat z prototypu |
| `test_security.py` | 4 | `Host`, `Sec-Fetch-Site`, bez prihlaseni 401, brana pusti jen 3 cesty a bez KoboldCpp vraci 502 |
| `frontend/tests/api.test.js`, `Login.test.jsx` | 8 | volani API, text chyby (u 422 bez odeslaneho vstupu), 401 odhlasi, prihlaseni a registrace |
| `Projects.test.jsx` | 7 | seznam, zalozeni, smazani s potvrzenim, import Markdownu a TXT v UTF-8, UTF-16 a windows-1250 |
| `Editor.test.jsx` | 6 | autosave jen toho, co se zmenilo, vynulovani pameti, Continue a Undo, chyba bez KoboldCpp, rozdeleni kapitoly, kontrola konzistence |
| `Relations.test.jsx` | 1 | graf vztahu |
| `story.test.js`, `memory.test.js` | 10 | krok pokracovani, useknute a prazdne odpovedi, pamet po 6 000 znacich, kontextove okno a jeho zkracovani |
| `tools.test.js` | 13 | navrhy deje, osnova, nazev a anotace, kartoteka, shrnuti, styl, prepis (i zkraceni, rozsireni, korektura), vztahy, konzistence, rozhovor |
| `kobold.test.js` | 4 | slozeni odpovedi z kousku SSE, chyby serveru, Stop |

Ze testy chybu opravdu poznaji, jsem zkusil na ctyrech schvalne rozbitych mistech (krok pameti 5 000 misto 6 000 znaku, vztah postavy k sobe same, obracena podminka nulovani pameti, spatna pozice nove kapitoly): kazde shodilo prave jeden test. Testy nehlidaji vzhled stranky (jsdom nic nekresli) ani kvalitu textu od modelu, tu ukazuji behy v dok. 03.

## Optimalizace

Nejdriv mereni, kde aplikace travi cas. Krok pokracovani trva na Gemme 31B kolem 25 s (dok. 03) a skoro vse je model: generuje 36 tok/s a prompt zpracovava rychlosti 1 200–1 800 tok/s (log serveru z 25. 12.). Backend odpovida v jednotkach milisekund, frontend je jeden soubor 256 kB (81 kB gzip) z localhostu.

- **Kontextove okno** – KoboldCpp si pamatuje zpracovany prompt minuleho pozadavku a z noveho pocita jen cast za spolecnym zacatkem (vypina se `--nofastforward`) [7]. Dokud je pribeh kratsi nez okno 24 000 znaku, zpracuje se tak v novem kroku jen nove napsany text. U delsiho pribehu se ale okno posouvalo kazdym krokem o to, co pribylo, text v promptu zacinal pokazde jinde a server pocital cely prompt znovu, i kdyz se pamet nemenila. Okno ted zacina na nasobku 6 000 znaku: posune se jen ve chvili, kdy se doplnuje pamet a prompt se meni tak jako tak (dok. 03). Cena je, ze model vidi 18 000 az 24 000 znaku misto 24 000; co vypadne, kryje pamet.

| tokenu ke zpracovani na krok, pribeh nad 24 000 znaku | pred | po |
|---|---|---|
| krok bez doplneni pameti (10 kroku) | 5 658 | 952 |
| krok s doplnenim pameti (9 kroku) | 8 569 | 7 520 |
| prumer | 7 037 | 4 063 |

Simulace 24 kroku bez modelu (kolik tokenu promptu lezi za spolecnym zacatkem s predchozim pozadavkem, 4,5 znaku na token). Stav pred upravou odpovida logu serveru z 22. 11.: v kroku bez doplneni pameti zpracoval 5 423–5 459 tokenu za 3,9–4,2 s, v kratkem pribehu 620–820 tokenu za pul sekundy. Na Gemme 31B jsem pak 25. 12. obe verze logiky nechal projit stejnych 6 kroku tehoz pribehu (31 455 znaku; prompt server opravdu zpracoval, odpovedi byly pripravene predem, aby pribeh v obou bezich rostl stejne) a meril cas do prvniho tokenu odpovedi, dvakrat kazdou verzi:

| zpracovani promptu na krok (s) | pred | po |
|---|---|---|
| krok bez doplneni pameti | 3,9–4,1 | 1,0 |
| krok s doplnenim pameti | 5,7–6,0 | 4,9–5,0 |
| prumer kroku 2–6 | 4,7 | 2,5 |

Krok bez doplneni pameti, v dlouhem pribehu zhruba kazdy druhy, je tedy o 3 s kratsi a zbyva v nem skoro jen generovani.

- **Backend** – databaze 25 MB (40 projektu po 30 kapitolach, kapitola 20 000 znaku), pozadavky pres `TestClient`, median z 6–40 opakovani ve dvou behach:

| pozadavek (ms) | pred | po |
|---|---|---|
| otevreni editoru (4× GET) | 22–23 | 13 |
| nova kapitola (POST) | 11–13 | 6–7 |
| export Markdown (30 kapitol) | 9–10 | 3–4 |
| smazani projektu (30 kapitol) | 15–16 | 8 |
| ulozeni kapitoly vterinu po zmene (PUT) | 11–12 | 8–9 |

Dve zmeny. Kapitoly maji index `(project_id, position)` a kartoteka `(project_id)`: obe se ctou po projektech a bez indexu SQLite prosel pokazde celou tabulku a vysledek jeste radil (plan dotazu `SCAN chapters`, ted `SEARCH ... USING INDEX`) [8]. A zmena kapitoly nebo zaznamu kartoteky se s `updated_at` projektu zapise v jedne transakci misto dvou: na disk se ceka jednou (commit tu trva asi 2 ms, hlavne zapisem na disk [9]) a plati bud oba zapisy, nebo zadny. Prehled projektu (4 ms) a ulozeni projektu (6–10 ms) se nezmenily.
- **Co jsem nechal** – rezim WAL se `synchronous = NORMAL` ulozeni nezrychlil (9–14 ms): kazdy pozadavek ma vlastni spojeni a po zavreni posledniho spojeni SQLite cely WAL hned prepise do databaze [10]. Ulozeni navic bezi na pozadi a uzivatel na nej neceka. Frontend nedelim na casti nacitane pozdeji, 256 kB se z localhostu nacte hned.

## Zdroje

1. FASTAPI. *Testing*. Online. [b. r.]. Dostupne z: https://fastapi.tiangolo.com/tutorial/testing/. [cit. 2026-12-25].
2. PYTEST. *How to use temporary directories and files in tests*. Online. [b. r.]. Dostupne z: https://docs.pytest.org/en/stable/how-to/tmp_path.html. [cit. 2026-12-25].
3. PYTEST. *How to monkeypatch/mock modules and environments*. Online. [b. r.]. Dostupne z: https://docs.pytest.org/en/stable/how-to/monkeypatch.html. [cit. 2026-12-25].
4. HTTPX. *Transports*. Online. [b. r.]. Dostupne z: https://www.python-httpx.org/advanced/transports/. [cit. 2026-12-25].
5. VITEST. *Test Environment*. Online. [b. r.]. Dostupne z: https://vitest.dev/guide/environment. [cit. 2026-12-25].
6. TESTING LIBRARY. *Guiding Principles*. Online. [b. r.]. Dostupne z: https://testing-library.com/docs/guiding-principles. [cit. 2026-12-25].
7. LOSTRUINS. *KoboldCpp 1.121 – koboldcpp.py*. Online. 2026. Dostupne z: https://github.com/LostRuins/koboldcpp/blob/v1.121/koboldcpp.py. [cit. 2026-11-26].
8. SQLITE. *SQLite Foreign Key Support*. Online. 2026. Dostupne z: https://www.sqlite.org/foreignkeys.html. [cit. 2026-12-25].
9. SQLITE. *Atomic Commit In SQLite*. Online. [b. r.]. Dostupne z: https://www.sqlite.org/atomiccommit.html. [cit. 2026-12-25].
10. SQLITE. *Write-Ahead Logging*. Online. [b. r.]. Dostupne z: https://www.sqlite.org/wal.html. [cit. 2026-12-25].
