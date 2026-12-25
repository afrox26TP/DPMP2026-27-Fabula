# Fabula

Psani s AI, ktera bezi jen na tvym PC pres [KoboldCpp](https://github.com/LostRuins/koboldcpp). Generuje anglicky. Zatim reserse a navrh (`docs/`), logika modelu (`llm/`), backend (`backend/`) a frontend (`frontend/`).

```
curl -L --create-dirs -o koboldcpp/koboldcpp.exe https://github.com/LostRuins/koboldcpp/releases/download/v1.121/koboldcpp.exe
curl -L --create-dirs -o models/gemma-4-31B-it-heretic.i1-IQ2_M.gguf https://huggingface.co/mradermacher/gemma-4-31B-it-heretic-i1-GGUF/resolve/main/gemma-4-31B-it-heretic.i1-IQ2_M.gguf
start.bat
node demo.js
```

Windows, 16 GB NVIDIA, Node 20+. Prikazy jsou pro `cmd` (v PowerShellu `curl.exe` a `.\start.bat`), model ma 10,9 GB. `start.bat` nech bezet ve vlastnim okne; az vypise „Please connect to custom endpoint“, spust `node demo.js` v druhem. `demo.js` pripise kroky (vychozi 4, kazdy ~500 slov) do souboru pribehu (vychozi `stories/demo.json`), kde si muzes prepsat zanr, namet a osnovu, a nakonec vypise pamet pribehu. Jiny soubor a pocet kroku: `node demo.js stories/jiny.json 8`. Kdyz se model kvuli jinym programum do VRAM nevejde cely, generovani hodne zpomali (mam zmereno 5–20 misto 30–37 tok/s): zavri je. Par set MB usetri i `--contextsize 8192` ve `start.bat`, logice to staci (viz `docs/03`). Jiny model nastavis ve `start.bat` za `--model`; modely z rodiny Qwen (treba Hemmingway-1) chteji navic `--jinja --jinjathink false`.

Backend (Python 3.10+): `python -m pip install -r backend/requirements.txt` a `python backend/main.py`, bezi na http://127.0.0.1:5002 (popis API na `/docs`) a data uklada do `data/fabula.db`. Stara data z prototypu (`data/projects`, `data/styles`) prevedes jednou prikazem `python backend/migrate.py <jmeno>` pod existujici ucet (zalozis ho v aplikaci pres Create account, nebo na `/docs` pres POST `/api/auth/register`); cely text projektu bude jeho prvni kapitola. Testy backendu: `python -m pytest backend/tests` (kazdy test ma vlastni databazi v docasne slozce).

Frontend (React + Vite, Node 20.19+, prohlizec z roku 2024 nebo novejsi): v `frontend/` spust `npm install` a `npm run build`, sestavenou aplikaci pak servuje backend na http://127.0.0.1:5002. Pri vyvoji `npm run dev` (http://localhost:5173, pozadavky na `/api` predava backendu, ktery musi bezet). `package-lock.json` se necommituje, verze jsou pevne v `package.json`. Testy frontendu a logiky modelu: `npm test` (Vitest, bez prohlizece a bez modelu). Co testy hlidaji, co zrychlila optimalizace a jak dopadlo porovnani tri modelu, popisuje `docs/04`. AI nastroje v editoru potrebuji bezici `start.bat`. Rukopis jde z editoru stahnout jako DOCX nebo Markdown a novy projekt zalozit importem TXT nebo Markdownu. Svetly nebo tmavy rezim se ridi systemem a v uctu jde zvolit natrvalo; na uzke obrazovce je editor v jednom sloupci s textem nahore.

AI v editoru: pokracovani pribehu (s planem od modelu nebo vybranym napadem), navrhy deje, navrh osnovy, prepis, zkraceni, rozsireni a korektura vyberu, shrnuti kapitoly, zaznamy kartoteky s popisem od AI, styl odvozeny z pribehu, navrh nazvu a anotace, graf vztahu postav, kontrola konzistence a rozhovor s postavou z kartoteky. Hotovy pribeh staci importovat, odvodit z nej styl a dat Continue: pamet si model doplni sam a na pribeh navaze. Kazde generovani zastavi tlacitko Stop. Jak nastroje s modelem mluvi, popisuje `docs/03`.
