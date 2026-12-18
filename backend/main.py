# backend Fabuly: REST API nad SQLite (docs/02), spusteni: python backend/main.py
import uvicorn
from fastapi import FastAPI, Request
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

import auth
import chapters
import codex
import export
import gateway
import projects
import styles
from db import HERE, init

init()
app = FastAPI(title="Fabula")
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])  # jen mistni adresa, proti DNS rebindingu
app.include_router(auth.router)
app.include_router(styles.router)
app.include_router(projects.router)
app.include_router(chapters.router)
app.include_router(codex.router)
app.include_router(export.router)
app.include_router(gateway.router)
DIST = HERE.parent / "frontend" / "dist"  # sestaveny frontend (npm run build), bez nej bezi jen API
if DIST.is_dir():
    app.mount("/", StaticFiles(directory=DIST, html=True))  # az za routery, jinak by zakryl /api


@app.middleware("http")  # plati pro vsechny cesty vcetne /docs, takze ji cizi stranka nevlozi ani do ramce
async def same_origin(request: Request, call_next):
    # SameSite nehledi na port, cookie posle i stranka z jineho portu localhostu; tu pozna Sec-Fetch-Site
    # (none = adresa zadana rucne; hlavicka chybi mimo prohlizec a ve starsich prohlizecich, napr. Safari pred 16.4)
    if request.headers.get("sec-fetch-site", "none") not in ("none", "same-origin"):
        return JSONResponse({"detail": "Request from another origin"}, 403)
    return await call_next(request)


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=5002)
