PYTHON ?= python3
VENV   := .venv
PY     := $(VENV)/bin/python
HOST   ?= 127.0.0.1
PORT   ?= 8000
# npm 10.9 crashes resolving Vitest's optional peers, so installs use npm 11 or newer.
NPM_INSTALL := $(shell [ "$$(npm -v 2>/dev/null | cut -d. -f1)" -ge 11 ] 2>/dev/null && echo "npm install" || echo "npx -y npm@11 install")

.PHONY: help setup dev seed test build version installer installer-dev helper bundle deploy image boot-test check-link check-proton wiki clean

help:
	@echo "make setup   create .venv, install the backend with dev tools and the frontend packages"
	@echo "make dev     run the backend on $(HOST):$(PORT) and Vite on 127.0.0.1:5173"
	@echo "make seed    reset .data/ to a demo household with people, calendars and events"
	@echo "make test    run pytest and Vitest"
	@echo "make build   build the frontend into backend/opencal/static"
	@echo "make version V=1.0.0  set one version in every package file (docs/deployment.md, Releases)"
	@echo "make installer  build the SD card installer for this computer (needs Rust)"
	@echo "make helper  build the installer's sign-in helper, the server as one program (PyInstaller)"
	@echo "make installer-dev  run the installer with the sign-in helper from .venv (needs Rust)"
	@echo "make bundle  build dist/opencal-<id>.tar.gz, everything a Pi needs to install offline (Docker)"
	@echo "make deploy PI=user@host  install a fresh bundle on a Pi over SSH, keeping the previous release"
	@echo "make image   build dist/opencal-<id>.img.xz, the SD card image, with pi-gen (Docker)"
	@echo "make boot-test  boot the newest image in QEMU with and without a network, and check the screen starts"
	@echo "make check-link  fetch a real share link and list its next events"
	@echo "make check-proton  sign in to Proton, list your calendars and next events"
	@echo "make wiki WIKI=../openCal.wiki  copy docs/ into a local clone of the GitHub wiki"
	@echo "make clean   remove .venv and caches"

$(PY):
	@$(PYTHON) -c 'import sys; sys.exit(sys.version_info < (3, 11))' || \
		{ echo "openCal needs Python 3.11 or newer. Set PYTHON=python3.12 or similar."; exit 1; }
	$(PYTHON) -m venv $(VENV)

setup: $(PY)
	$(PY) -m pip install --quiet --upgrade pip
	$(PY) -m pip install --quiet -e "backend[dev]"
	cd frontend && $(NPM_INSTALL)
	@echo "Ready. Run: make test"

# Vite on :5173 proxies /api to the backend. Ctrl-C stops both.
dev: $(PY)
	@trap 'kill 0' INT TERM EXIT; \
	(cd frontend && npm run dev) & \
	OPENCAL_DATA_DIR=$${OPENCAL_DATA_DIR:-$(CURDIR)/.data} \
		$(PY) -m uvicorn opencal.main:create_app --factory --reload \
		--reload-dir backend/opencal --host $(HOST) --port $(PORT)

seed: $(PY)
	OPENCAL_DATA_DIR=$${OPENCAL_DATA_DIR:-$(CURDIR)/.data} $(PY) -m opencal.seed

test: $(PY)
	cd backend && ../$(PY) -m pytest -q
	cd frontend && npm test
	@if command -v cargo >/dev/null; then cd installer && cargo test --package opencal-installer-core; \
		else echo "Rust isn't installed, so the installer's core tests were skipped (https://rustup.rs)."; fi

build:
	cd frontend && npm run build

version:
	@test -n "$(V)" || { echo "usage: make version V=1.0.0"; exit 1; }
	$(PYTHON) scripts/set-version.py $(V)

# The SD card installer (installer/, docs/deployment.md). TAURI_ARGS="--bundles dmg" picks the
# package; release.yml sets it for each computer. Tauri wants the card writer next to
# the app under its target name, and the sign-in helper in src-tauri/helper.
TARGET = $(shell rustc -vV 2>/dev/null | sed -n 's/^host: //p')
installer: helper
	@command -v cargo >/dev/null || { echo "The installer needs Rust: https://rustup.rs"; exit 1; }
	cd installer && cargo build --release --package opencal-installer-core --bin opencal-card-writer
	mkdir -p installer/src-tauri/binaries installer/src-tauri/helper
	cp installer/target/release/opencal-card-writer$(if $(filter %windows-msvc,$(TARGET)),.exe,) \
		installer/src-tauri/binaries/opencal-card-writer-$(TARGET)$(if $(filter %windows-msvc,$(TARGET)),.exe,)
	cd installer/src-tauri && cargo tauri build $(TAURI_ARGS)

# The sign-in helper: the backend and its pinned packages frozen into one program, built in
# its own venv so .venv is untouched. The installer looks for it in src-tauri/helper/.
HELPER_VENV := .build/helper-venv
ifeq ($(OS),Windows_NT)
HELPER_PY := $(HELPER_VENV)/Scripts/python.exe
else
HELPER_PY := $(HELPER_VENV)/bin/python
endif
helper:
	@$(PYTHON) -c 'import sys; sys.exit(sys.version_info < (3, 11))' || \
		{ echo "The helper needs Python 3.11 or newer. Set PYTHON=python3.12 or similar."; exit 1; }
	$(PYTHON) -m venv $(HELPER_VENV)
	$(HELPER_PY) -m pip install --quiet --upgrade pip
	$(HELPER_PY) -m pip install --quiet ./backend pyinstaller==6.22.3
	$(HELPER_PY) -m PyInstaller --noconfirm --clean --onefile --name opencal-helper \
		--collect-submodules uvicorn --collect-data opencal \
		--distpath installer/src-tauri/helper --workpath .build/helper-work --specpath .build \
		installer/helper/opencal_helper.py

installer-dev: $(PY)
	@command -v cargo >/dev/null || { echo "The installer needs Rust: https://rustup.rs"; exit 1; }
	cd installer && cargo build --package opencal-installer-core --bin opencal-card-writer
	mkdir -p installer/src-tauri/binaries installer/src-tauri/helper
	cp installer/target/debug/opencal-card-writer installer/src-tauri/binaries/opencal-card-writer-$(TARGET)
	cd installer/src-tauri && OPENCAL_BACKEND=$(CURDIR)/$(PY) cargo tauri dev

# A release id is the UTC time and the commit, with -dirty for uncommitted changes.
RELEASE_ID ?= $(shell date -u +%Y%m%d-%H%M%S)-$(shell git rev-parse --short HEAD)$(shell git diff --quiet HEAD || echo -dirty)

# Runs deploy/pi/bundle.sh in an arm64 Debian bookworm container. Docker is
# needed on the dev machine only, never on the Pi.
bundle: build
	@mkdir -p dist
	docker run --rm --platform linux/arm64 -e RELEASE_ID=$(RELEASE_ID) \
		-v "$(CURDIR)":/src:ro -v "$(CURDIR)/dist":/out \
		debian:bookworm bash /src/deploy/pi/bundle.sh

# Copies a fresh bundle to the Pi and installs it there. The Pi needs no
# internet. Keeps the previous release; deploy/pi/rollback.sh goes back to it.
deploy:
	@test -n "$(PI)" || { echo "usage: make deploy PI=user@host"; exit 1; }
	$(MAKE) bundle RELEASE_ID=$(RELEASE_ID)
	scp dist/opencal-$(RELEASE_ID).tar.gz $(PI):/tmp/
	ssh -t $(PI) 'set -e; cd /tmp; tar -xzf opencal-$(RELEASE_ID).tar.gz; \
		sudo opencal-$(RELEASE_ID)/deploy/pi/install.sh; \
		rm -r opencal-$(RELEASE_ID) opencal-$(RELEASE_ID).tar.gz'

# The SD card image from a fresh bundle. BUNDLE=dist/opencal-<id>.tar.gz uses that one instead.
image:
	@if [ -z "$(BUNDLE)" ]; then $(MAKE) bundle RELEASE_ID=$(RELEASE_ID); fi
	deploy/pi/image/build-image.sh $${BUNDLE:-dist/opencal-$(RELEASE_ID).tar.gz}

# Boots the newest image (or IMAGE=dist/opencal-<id>.img.xz) in QEMU. See deploy/pi/image/boot-test.sh.
boot-test:
	deploy/pi/image/boot-test.sh $${IMAGE:-$$(ls -t dist/opencal-*.img.xz | head -1)}

check-link: $(PY)
	$(PY) -m opencal.check_link

check-proton: $(PY)
	$(PY) -m opencal.check_proton

clean:
	rm -rf $(VENV) backend/.pytest_cache backend/*.egg-info
	find backend -name __pycache__ -type d -prune -exec rm -rf {} +

# docs/ is the source; this writes the wiki pages into a clone. Commit and push the wiki yourself.
wiki:
	@test -n "$(WIKI)" || { echo "Usage: make wiki WIKI=../openCal.wiki (git clone https://github.com/rcamacho11/openCal.wiki.git first)"; exit 1; }
	$(PYTHON) scripts/sync-wiki.py $(WIKI)
