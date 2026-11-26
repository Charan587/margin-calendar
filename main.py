"""
Margin — static host + a stateless proxy to the Claude API.

The agent loop deliberately does NOT live here. Its tools mutate calendar state
that only the browser holds, so the browser owns the loop and this service does
exactly one thing per request: forward a messages.create call with the API key
attached, and hand the raw response back.

    uvicorn main:app --reload --port 5173
"""

import logging
import os
from contextlib import asynccontextmanager
from typing import Any

import anthropic
from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

logger = logging.getLogger("margin")

MODEL = os.getenv("ANTHROPIC_MODEL", "claude-opus-5")
HAS_KEY = bool(os.getenv("ANTHROPIC_API_KEY"))

client: anthropic.AsyncAnthropic | None = None


@asynccontextmanager
async def lifespan(_: FastAPI):
    global client
    client = anthropic.AsyncAnthropic() if HAS_KEY else None
    logger.info(
        "Claude: %s", MODEL if HAS_KEY else "no ANTHROPIC_API_KEY — offline parser"
    )
    yield
    if client is not None:
        await client.close()


app = FastAPI(title="Margin", lifespan=lifespan)


class Message(BaseModel):
    role: str
    content: Any


class AgentRequest(BaseModel):
    system: str = ""
    messages: list[Message] = Field(min_length=1)
    tools: list[dict[str, Any]] = []


@app.get("/api/health")
async def health() -> dict[str, Any]:
    """Tells the page whether the live agent is available."""
    return {"ready": HAS_KEY, "model": MODEL if HAS_KEY else None}


@app.post("/api/agent")
async def agent(req: AgentRequest) -> JSONResponse:
    """One round of the loop. Stateless — the browser holds the conversation."""
    if client is None:
        return JSONResponse(
            {"error": "ANTHROPIC_API_KEY is not set — see README"}, status_code=503
        )
    try:
        reply = await client.messages.create(
            model=MODEL,
            max_tokens=8000,
            thinking={"type": "adaptive"},
            # low effort: fewer, more consolidated tool calls and terser
            # confirmations — exactly the register this UI wants.
            output_config={"effort": "low"},
            system=req.system,
            tools=req.tools,
            messages=[m.model_dump() for m in req.messages],
        )
    except anthropic.APIStatusError as exc:
        logger.warning("agent upstream %s: %s", exc.status_code, exc.message)
        return JSONResponse({"error": exc.message}, status_code=exc.status_code)
    except anthropic.APIConnectionError as exc:
        logger.warning("agent connection: %s", exc)
        return JSONResponse({"error": "could not reach the API"}, status_code=502)

    return JSONResponse(
        {
            "content": [block.model_dump() for block in reply.content],
            "stop_reason": reply.stop_reason,
            "usage": reply.usage.model_dump(),
        }
    )


# mounted last so the /api routes above win
app.mount("/", StaticFiles(directory="public", html=True), name="public")
