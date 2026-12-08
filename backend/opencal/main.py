"""FastAPI app: the JSON API under /api and the built Svelte UI at /."""

from __future__ import annotations

import asyncio
import hmac
from contextlib import asynccontextmanager, suppress

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import db, repo, setup_file
from .api import build_router
from .config import Config, load_config
from .microsoft import MicrosoftSignIn, MicrosoftTokens
from .network import NetworkService
from .places import LocationService, PlaceService
from .proton.api import ProtonApi
from .proton.signin import SignIns
from .providers.registry import Providers
from .secrets import SecretBox
from .sync import Syncer
from .usb import UsbFiles
from .writes import WriteService


def create_app(
    config: Config | None = None,
    proton_api: ProtonApi | None = None,
    network: NetworkService | None = None,
    microsoft_client: httpx.AsyncClient | None = None,
    places: PlaceService | None = None,
) -> FastAPI:
    config = config or load_config()
    db.init_db(config.db_path)
    with db.connect(config.db_path) as conn:
        repo.household_id(conn)
    # Creates the key file on first run, so it exists before any secret is stored.
    secret_box = SecretBox.from_file(config.key_path)
    # An SD card made by the installer brings people and calendars (opencal.firstboot moved the
    # file here). They go in before anything reads the database, and the file is wiped.
    setup_file.import_pending(config.db_path, secret_box, config.setup_path)
    client = httpx.AsyncClient(follow_redirects=True, headers={"User-Agent": "opencal"})
    proton_api = proton_api or ProtonApi(client)
    # Tests pass a client that answers for Microsoft and Apple.
    service_client = microsoft_client or client
    providers = Providers(service_client, secret_box, config.imports_dir, proton_api, config.microsoft_client_id)
    syncer = Syncer(config.db_path, providers)

    def save_outlook(tokens: MicrosoftTokens, label: str) -> int:
        with db.connect(config.db_path) as conn:
            account_id = repo.save_signed_in_account(conn, "microsoft", "oauth", label,
                                                     secret_box.encrypt(tokens.to_secret()))
        syncer.request_sync()
        return account_id

    microsoft = MicrosoftSignIn(service_client, config.microsoft_client_id, save_outlook)
    signins = SignIns(proton_api)
    writes = WriteService(config.db_path, providers, syncer)
    network = network or NetworkService.from_env()
    usb = UsbFiles(config.usb_dir)
    # Its own client, so the location lookup shares no cookies or connections with calendar calls.
    lookup_client = httpx.AsyncClient(headers={"User-Agent": "opencal"})
    places = places or PlaceService(lookup_client)
    location = LocationService(config.db_path, places, network)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        tasks = [asyncio.create_task(syncer.run_forever()), asyncio.create_task(location.run_forever())]
        try:
            yield
        finally:
            for task in tasks:
                task.cancel()
            for task in tasks:
                with suppress(asyncio.CancelledError):
                    await task
            await microsoft.close()
            await client.aclose()
            await lookup_client.aclose()

    app = FastAPI(title="opencal", lifespan=lifespan)
    app.state.syncer = syncer
    app.state.secret_box = secret_box
    app.state.providers = providers
    app.state.signins = signins
    app.state.microsoft = microsoft

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError):
        # FastAPI echoes the submitted values by default, which would put
        # passwords and share links in the response. Only say what is wrong.
        detail = [{"loc": list(e.get("loc", ())), "msg": e.get("msg", "Invalid value")} for e in exc.errors()]
        return JSONResponse({"detail": detail}, status_code=422)

    if config.setup_token:
        _setup_mode(app, config, secret_box)

    app.include_router(build_router(config, syncer, secret_box, providers, signins, writes, network, usb, microsoft, places, location), prefix="/api")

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


# The installer's window loads its pages from Tauri, not from this server.
INSTALLER_ORIGINS = ["tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"]


def _setup_mode(app: FastAPI, config: Config, secret_box: SecretBox) -> None:
    """The SD card installer's sign-in helper (page 18 of the diagrams). Never on a wall.

    The installer starts this backend on 127.0.0.1 with a fresh data dir and a one-time token.
    Its window may call the API, and only the installer, holding the token, may export.
    """
    token = config.setup_token
    app.add_middleware(
        CORSMiddleware,
        allow_origins=INSTALLER_ORIGINS,
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE"],
        allow_headers=["Content-Type", "Accept"],
    )

    @app.get("/api/setup/export", include_in_schema=False)
    def export(request: Request):
        given = request.headers.get("X-Setup-Token", "")
        if not hmac.compare_digest(given.encode(), token.encode()):
            raise HTTPException(status_code=404)
        with db.connect(config.db_path) as conn:
            return setup_file.export_setup(conn, secret_box)
