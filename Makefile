PYTHON ?= python3
VENV   := .venv
PY     := $(VENV)/bin/python
HOST   ?= 127.0.0.1
PORT   ?= 8000
# npm 10.9 crashes resolving Vitest's optional peers, so installs use npm 11 or newer.
NPM_INSTALL := $(shell [ "$$(npm -v 2>/dev/null | cut -d. -f1)" -ge 11 ] 2>/dev/null && echo "npm install" || echo "npx -y npm@11 install")

.PHONY: help setup dev seed test build check-link check-proton clean

help:
	@echo "make setup   create .venv, install the backend with dev tools and the frontend packages"
	@echo "make dev     run the backend on $(HOST):$(PORT) and Vite on 127.0.0.1:5173"
	@echo "make seed    reset .data/ to a demo household with people, calendars and events"
	@echo "make test    run pytest and Vitest"
	@echo "make build   build the frontend into backend/opencal/static"
	@echo "make check-link  fetch a real share link and list its next events"
	@echo "make check-proton  sign in to Proton, list your calendars and next events"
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

build:
	cd frontend && npm run build

check-link: $(PY)
	$(PY) -m opencal.check_link

check-proton: $(PY)
	$(PY) -m opencal.check_proton

clean:
	rm -rf $(VENV) backend/.pytest_cache backend/*.egg-info
	find backend -name __pycache__ -type d -prune -exec rm -rf {} +
