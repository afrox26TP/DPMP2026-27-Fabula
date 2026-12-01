# backend Fabuly: REST API nad SQLite (docs/02), spusteni: python backend/main.py
import uvicorn
from fastapi import FastAPI
from fastapi.middleware.trustedhost import TrustedHostMiddleware

import auth
from db import init

init()
app = FastAPI(title="Fabula")
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])  # jen mistni adresa, proti DNS rebindingu
app.include_router(auth.router)

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=5002)
