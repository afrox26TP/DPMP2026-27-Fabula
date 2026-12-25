# Testy, optimalizace a porovnani modelu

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

Nejdriv mereni, kde aplikace travi cas. Krok pokracovani trva na Gemme 31B kolem 25 s (dok. 03) a skoro vse je model: generuje 36–39 tok/s a prompt zpracovava rychlosti 1 200–1 800 tok/s (logy serveru z 25. 12.). Backend odpovida v jednotkach milisekund, frontend je jeden soubor 256 kB (81 kB gzip) z localhostu.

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

## Porovnani modelu

Tri modely, ktere se s kontextem 16 384 tokenu vejdou do 16 GB VRAM (vyber a zdroje souboru v dok. 01): **Gemma 4 31B** heretic IQ2_M (vychozi model Fabuly), **Gemma 4 26B-A4B** heretic IQ3_XS a **Hemmingway-1** (Qwen3.8-27B) IQ3_XXS. Bezely 25. 12. 2026 jeden po druhem v KoboldCpp 1.121 s nastavenim ze `start.bat`, Hemmingway navic s `--jinja --jinjathink false` (vypne premysleni Qwenu [7]). Stejne anglicke zadani proslo u vsech logikou aplikace `llm/story.js`, tedy stejnymi prompty a samplery jako v editoru, lisi se jen model. Skripty a vsechny vystupy jsou v `mereni/2026-12-25/modely` mimo repo.

- **Cast A, psani** – novy pribeh: historicke dobrodruzstvi z Lisabonu 1893, namet, osnova o 4 bodech a kartoteka se 3 zaznamy, 4 kroky Continue po asi 500 slovech (uvod a 3 kroky s planem). V kartotece jsou udaje, ktere se snadno porusi: Elena je levacka, neumi plavat a boji se hluboke vody, hluchy Joaquim nikdy nemluvi nahlas a odpovida gesty nebo na tabulku, mapa je podepsana „A. Furtado, 1741“ a ostrov je na ni videt jen u plamene svicky.
- **Cast B, udrzeni kontextu** – hotovy pribeh o 31 455 znacich (testovaci pribeh z dok. 03; do zacatku jsem vlozil dve vety s presnymi udaji, volaci znak stanice a jmeno prvniho dustojnika). Do okna se vejde jen text od znaku 12 000, zacatek zna model jen z pameti, kterou si z pribehu sam napsal (5 kroku po 6 000 znacich). Na tom: 10 otazek na hlavni postavu nastrojem Rozhovor s postavou (4 na udaje ze zacatku, 6 na udaje z textu v okne), 3 pokracovani s napadem, ktery bez dvou drivejsich udaju nejde napsat spravne (dvakrat udaje ze zacatku, jednou z okna), a kontrola konzistence poslednich dvou odstavcu se 3 vlozenymi rozpory a bez nich.

| | Gemma 4 31B | Gemma 4 26B-A4B | Hemmingway-1 |
|---|---|---|---|
| soubor / VRAM, kterou model zabere | 10,9 GB / 12 018 MiB | 11,6 GB / 12 405 MiB | 11,2 GB / 11 849 MiB |
| generovani / zpracovani promptu (tok/s) | 39 / 1 585 | **113 / 6 939** | 49 / 1 870 |
| cele zadani (min) | 3,6 | **1,6** | 5,8 |
| A: slov v kroku (chteno asi 500) | 406–529 | 391–468 | 688–816 |
| A: sekund na krok | 12–27 | **5–11** | 19–39 |
| A: opakovane ctverice slov na 1 000 slov | 5,5 | **5,2** | 20,4 |
| A: letopocet v podpisu mapy (v kartotece 1741) | `1041` | `174${1}$` | `1740` |
| A: proza / souvislost / plneni zadani (1–10, prumer dvou soudcu) | 5 / 5,5 / **6** | 4 / 4,5 / 5 | **7** / 5,5 / 5 |
| A: poradi textu (oba soudci stejne) | 2. | 3. | **1.** |
| A: udaje kartoteky poruseno / nevyuzito (ze 7) | **1 / 0** | 1 / 1 | 2 / 0 |
| A: rozbita nebo zdvojena slova | 2 | **0** | **0** |
| B: pamet za 30 000 znaku (slov / sekund na napsani) | 249 / 51 | 415 / **24** | 566 / 115 |
| B: udaje ze zacatku, ktere pamet udrzela (ze 4) | 1 | 1 | **2** |
| B: spravne odpovedi na udaje jen z pameti (ze 4) | 1 | 1 | 1 |
| B: spravne odpovedi na udaje z okna (ze 6) | **6** | 5 | **6** |
| B: udaje v pokracovani, jen z pameti (ze 4) / z okna (ze 2) | 1 / 2 | 1 / 2 | 0 / 2 |

Tok/s jsou mediany z logu serveru (generovani u odpovedi nad 50 tokenu, zpracovani u promptu nad 1 500 tokenu), VRAM je rozdil pred nactenim modelu a po nem (vahy, KV cache pro 16k a buffery). Odpovedi a pokracovani z casti B pocital skript podle hledanych slov a vsechny jsem pak precetl, pocty sedi.

**Kontrola konzistence** – Hemmingway v hlavnim behu nasel vsechny 3 vlozene rozpory, jenze seznam neocisloval a aplikace ho odmitla jako odpoved bez seznamu. Kontrola proto ted bere i radky, ktere zacinaji citaci, a opakovany radek jen jednou (Hemmingway v jednom behu napsal tutez polozku sedmkrat). Obe Gemmy rozpory nasly taky, ale hlasily i veci, ktere rozporem nejsou. Zkusil jsem proto prisnejsi zadani (jen jasny rozpor s necim, co je vyslovne receno; ne to, co je jen nove, nevysvetlene nebo prekvapive) a obe zneni pustil na kazdem modelu dvakrat, na textu s vlozenymi rozpory i bez nich:

| 2 behy, puvodni → prisnejsi zadani | Gemma 4 31B | Gemma 4 26B-A4B | Hemmingway-1 |
|---|---|---|---|
| nalezene vlozene rozpory (z 6) | 6 → 6 | 4 → 4 | 5 → 4 |
| ostatni hlaseni | 9 → 6 | 15 → 6 | 13 → 0 |

Ostatnich hlaseni je tretina (37 → 12) za cenu jednoho nenalezeneho rozporu z 18, prisnejsi zadani je proto od 25. 12. v aplikaci (dok. 03). Kontrolovany text ma dva skutecne skoky v deji (dok. 03): z 12 zbylych hlaseni obou Gemm se jich 8 tyka prave jich a 4 jsou plane poplachy. Hemmingway v textu bez vlozenych rozporu nehlasi nic, tedy ani ty skoky. Gemma 26B-A4B nasla Tobiasovo predlokti bez chitinu jen v hlavnim behu, v techto ctyrech ani jednou.

**Vyhodnoceni**

- **Rychlost** – Gemma 26B-A4B je s odstupem nejrychlejsi: generuje trikrat rychleji nez Gemma 31B a prompt zpracuje ctyrikrat rychleji, takze i krok, ve kterem se cte cele okno, trva par sekund. Hemmingway generuje rychleji nez Gemma 31B, ale pise o polovinu vic, nez se chce, a krok mu trva nejdele.
- **Drzeni zadani** – obe Gemmy delky drzi (krok 391–529 slov, odpoved postavy do 150 slov az na jednu). Hemmingway ne: kroky maji 688–816 slov a posledni usekl limit 1 000 tokenu, 8 z 10 odpovedi postavy je delsich nez 150 slov, poznamky pameti dvakrat narazily na limit 900 tokenu (zachranil je druhy pokus, ktery si logika v tom pripade vyzada) a seznam rozporu neocisloval.
- **Kartoteka** – levactvi, bryle po mentorovi a to, ze Joaquim nemluvi, drzi vsechny tri texty. Presny letopocet z podpisu mapy ale neopsal zadny, i kdyz ho ma v kazdem pozadavku: Gemma 31B napsala 1041, Gemma 26B-A4B ho rozbila znaky navic a Hemmingway pise dvakrat 1740. Mozna je to dan za kvantizaci kolem 3 bitu na vahu (dok. 01), overene to nemam. Nejlip kartoteku drzi Gemma 31B (pouzila vsech 7 udaju, spatne je jen letopocet), Gemma 26B-A4B nevyuzila strach z vody, u Hemmingwaye je ostrov slabe videt i bez svicky a Joaquim nepouzije tabulku.
- **Text** – dva soudci (cloudovy LLM Claude Fable 5.2, ne lide) dostali texty bez jmen modelu, kazdy v jinem poradi a pod jinym oznacenim, a shodli se: nejlepsi je Hemmingway, pak Gemma 31B, posledni Gemma 26B-A4B. Hemmingway ma jako jediny vlastni hlas, dobove detaily a dialog s podtextem, ale opakuje oblibene obraty (devetkrat prirovnani „of a man who…“), ma radu drobnych nelogicnosti (namornik nabidne hrdince k piti vodu z podpalubi) a k osnove je volny: spojence ani jednou nejmenuje, necha ho na molu a misto nej vymysli mluviciho namornika. Gemma 31B pise obecnejsi, ale prehlednou akci a osnovou jde nejporadneji; ma jedno rozbite a jedno zdvojene slovo. Gemma 26B-A4B je nejvic prepsana (sedmkrat „frantic“), dej se skoro nehybe a brasna s mapou je jednou u hrdinky a jednou na stole.
- **Kontext** – co je v okne, pouziji vsechny tri spolehlive: 6, 5 a 6 spravnych odpovedi ze 6 a v pokracovani doslovna citace vzkazu i misto, kde lezel klic. Co z okna vypadlo, zna model jen z pameti, a ta presne udaje ztraci: ze 4 udaju ze zacatku udrzela 1 (obe Gemmy volaci znak) nebo 2 (Hemmingway jmeno a naklad, ale uz ne to, ze jde o prvniho dustojnika a o naklad lodi). Chybejici udaj si modely vymysli (obe Gemmy jmeno Elias, Hemmingway znak KS-14, jmeno Olav Brennan a 42 let) nebo ho obejdou obecnou vetou, zadny nenapsal, ze ho nezna. Rozdil mezi modely je tu mensi nez rozdil mezi oknem a pameti: udrzeni kontextu omezuje hlavne pamet o 250–570 slovech, ne model. Presny udaj, na kterem zalezi, proto patri do kartoteky: zaznam zarazeny do kontextu jde do kazdeho pozadavku cely (presny opis ale nezaruci ani to, viz letopocet).
- **Zaver** – vychozim modelem zustava **Gemma 4 31B**: drzi delky, format i kartoteku, takze nastroje aplikace s ni funguji bez vyjimek, a text ma druhy nejlepsi. **Hemmingway-1** pise nejlip a vede si nejpodrobnejsi pamet, ale zadani neposloucha (delky, format, osnova); hodi se tomu, kdo chce hlavne styl a text po modelu skrta. **Gemma 4 26B-A4B** je volba pro rychlost: je trikrat rychlejsi a kontext drzi stejne, ale text ma nejslabsi a v kontrole konzistence je nejmin presna. Stejne poradi textu i stejny zaver vysly v bode 1 na jinych pribezich (dok. 01).

Omezeni: kazdy ukol bezel jednou (kontrola konzistence dvakrat) pri teplote 0,8, rozdil o jednu odpoved tedy nic neznamena. Pribeh pro cast B napsala v listopadu Gemma 31B. Texty hodnotil LLM, ne lide, a oba soudci jsou tentyz model, jejich shoda je tedy slabsi dukaz, nez kdyby soudily dva ruzne.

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
