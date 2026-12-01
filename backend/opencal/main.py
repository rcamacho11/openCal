"""FastAPI app: the JSON API under /api and the built Svelte UI at /."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles

from . import db
from .api import build_router
from .config import Config, load_config
from .secrets import SecretBox
from .sync import Syncer


def create_app(config: Config | None = None) -> FastAPI:
    config = config or load_config()
    db.init_db(config.db_path)
    # Creates the key file on first run, so it exists before any secret is stored.
    secret_box = SecretBox.from_file(config.key_path)
    syncer = Syncer(config.db_path)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        task = asyncio.create_task(syncer.run_forever())
        try:
            yield
        finally:
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task

    app = FastAPI(title="opencal", lifespan=lifespan)
    app.state.syncer = syncer
    app.state.secret_box = secret_box
    app.include_router(build_router(config, syncer), prefix="/api")

    if (config.static_dir / "index.html").exists():
        app.mount("/", StaticFiles(directory=config.static_dir, html=True), name="ui")
    else:
        @app.get("/", response_class=HTMLResponse)
        def ui_not_built():
            return (
                "<p>The UI isn't built yet. Run <code>make build</code>, or run "
                "<code>make dev</code> and open <a href='http://localhost:5173'>localhost:5173</a>.</p>"
            )

    return app
