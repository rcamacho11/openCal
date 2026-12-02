PYTHON ?= python3
VENV   := .venv
PY     := $(VENV)/bin/python
HOST   ?= 127.0.0.1
PORT   ?= 8000

.PHONY: help setup dev seed test check-link check-proton clean

help:
	@echo "make setup   create .venv and install the backend with dev tools"
	@echo "make dev     run the backend on $(HOST):$(PORT) with reload"
	@echo "make seed    reset .data/ to a demo household with people, calendars and events"
	@echo "make test    run the test suite"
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
	@if [ -f frontend/package.json ]; then cd frontend && npm install; fi
	@echo "Ready. Run: make test"

dev: $(PY)
	OPENCAL_DATA_DIR=$${OPENCAL_DATA_DIR:-$(CURDIR)/.data} \
		$(PY) -m uvicorn opencal.main:create_app --factory --reload \
		--reload-dir backend/opencal --host $(HOST) --port $(PORT)

seed: $(PY)
	OPENCAL_DATA_DIR=$${OPENCAL_DATA_DIR:-$(CURDIR)/.data} $(PY) -m opencal.seed

test: $(PY)
	cd backend && ../$(PY) -m pytest -q

check-link: $(PY)
	$(PY) -m opencal.check_link

check-proton: $(PY)
	$(PY) -m opencal.check_proton

clean:
	rm -rf $(VENV) backend/.pytest_cache backend/*.egg-info
	find backend -name __pycache__ -type d -prune -exec rm -rf {} +
