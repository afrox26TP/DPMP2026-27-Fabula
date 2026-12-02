# brana na KoboldCpp: pusti jen prihlaseneho a jen cesty, ktere pouziva llm/kobold.js (docs/02)
import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse

from auth import current_user

router = APIRouter(prefix="/api/llm", dependencies=[Depends(current_user)])
kobold = httpx.AsyncClient(base_url="http://127.0.0.1:5001", timeout=None)  # generovani muze trvat minuty
PATHS = {"v1/chat/completions": "POST", "api/extra/tokencount": "POST", "api/extra/true_max_context_length": "GET"}


@router.api_route("/{path:path}", methods=["GET", "POST"])
async def forward(path: str, request: Request):
    if PATHS.get(path) != request.method:
        raise HTTPException(404, "Not found")
    try:
        reply = await kobold.send(kobold.build_request(request.method, path, content=await request.body(),
                                                       headers={"content-type": "application/json"}), stream=True)
    except httpx.ConnectError:
        raise HTTPException(502, "KoboldCpp is not running")

    async def body():
        try:
            async for chunk in reply.aiter_raw():  # chat posila kousky textu prubezne, tak je hned predava dal
                yield chunk
        finally:
            await reply.aclose()  # i kdyz prohlizec spojeni zavre driv

    return StreamingResponse(body(), reply.status_code, media_type=reply.headers.get("content-type"))
