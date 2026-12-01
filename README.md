# Fabula

Psani s AI, ktera bezi jen na tvym PC pres [KoboldCpp](https://github.com/LostRuins/koboldcpp). Generuje anglicky. Zatim reserse a navrh (`docs/`), logika modelu (`llm/`) a rozpracovany backend (`backend/`).

```
curl -L --create-dirs -o koboldcpp/koboldcpp.exe https://github.com/LostRuins/koboldcpp/releases/download/v1.121/koboldcpp.exe
curl -L --create-dirs -o models/gemma-4-31B-it-heretic.i1-IQ2_M.gguf https://huggingface.co/mradermacher/gemma-4-31B-it-heretic-i1-GGUF/resolve/main/gemma-4-31B-it-heretic.i1-IQ2_M.gguf
start.bat
node demo.js
```

Windows, 16 GB NVIDIA, Node 20+. Prikazy jsou pro `cmd` (v PowerShellu `curl.exe` a `.\start.bat`), model ma 10,9 GB. `start.bat` nech bezet ve vlastnim okne; az vypise „Please connect to custom endpoint“, spust `node demo.js` v druhem. `demo.js` pripise kroky (vychozi 4, kazdy ~500 slov) do souboru pribehu (vychozi `stories/demo.json`), kde si muzes prepsat zanr, namet a osnovu, a nakonec vypise pamet pribehu. Jiny soubor a pocet kroku: `node demo.js stories/jiny.json 8`. Kdyz se model kvuli jinym programum do VRAM nevejde cely, generovani hodne zpomali (mam zmereno 5–20 misto 30–37 tok/s): zavri je. Par set MB usetri i `--contextsize 8192` ve `start.bat`, logice to staci (viz `docs/03`).

Backend (Python 3.10+): `python -m pip install -r backend/requirements.txt` a `python backend/main.py`, bezi na http://127.0.0.1:5002 (popis API na `/docs`) a data uklada do `data/fabula.db`. Stara data z prototypu (`data/projects`, `data/styles`) prevedes jednou prikazem `python backend/migrate.py <jmeno>` pod existujici ucet (zalozis ho na `/docs` pres POST `/api/auth/register`); cely text projektu bude jeho prvni kapitola.
