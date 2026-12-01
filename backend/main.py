# backend Fabuly: REST API nad SQLite (docs/02), spusteni: python backend/main.py
import uvicorn
from fastapi import FastAPI

from db import init

init()
app = FastAPI(title="Fabula")

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=5002)
