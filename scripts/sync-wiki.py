#!/usr/bin/env python3
"""Copy docs/ into a local clone of the openCal GitHub wiki, with wiki page names and links.

docs/ stays the source of truth. This writes one wiki page per doc, a Diagrams page,
and Home, _Sidebar and _Footer, into WIKI_DIR (a clone of
https://github.com/rcamacho11/openCal.wiki.git). It only writes files: committing and
pushing the wiki is left to you.

    git clone https://github.com/rcamacho11/openCal.wiki.git ../openCal.wiki
    make wiki WIKI=../openCal.wiki
"""

import argparse
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"

# docs file -> wiki page name, in sidebar order (same order as docs/README.md)
PAGES = {
    "purpose.md": "Purpose",
    "requirements.md": "Requirements",
    "plan.md": "Plan",
    "build-plan.md": "Build-Plan",
    "repository.md": "Repository",
    "tech-stack.md": "Tech-Stack",
    "devices.md": "Devices",
    "frontend.md": "Frontend",
    "backend.md": "Backend",
    "database.md": "Database",
    "api.md": "API",
    "auth.md": "Auth",
    "integrations.md": "Integrations",
    "security.md": "Security",
    "ui-ux.md": "UI-and-UX",
    "design.md": "Design",
    "deployment.md": "Deployment",
    "testing.md": "Testing",
    "decisions.md": "Decisions",
}
DIAGRAMS = "Diagrams"


def convert_links(text: str, blob: str, raw: str) -> str:
    for file, name in PAGES.items():
        text = text.replace(f"]({file})", f"]({name})").replace(f"]({file}#", f"]({name}#")
    text = text.replace("](README.md)", "](Home)").replace("](diagrams/)", f"]({DIAGRAMS})")
    # images and other repo files, relative to docs/
    text = re.sub(r"\]\((assets/[^)]+\.(?:png|svg|jpg|gif))\)", rf"]({raw}/docs/\1)", text)
    text = re.sub(r"\]\((assets/[^)]+|diagrams/[^)]+)\)", rf"]({blob}/docs/\1)", text)
    text = re.sub(r"\]\(\.\./([^)]+)\)", rf"]({blob}/\1)", text)
    return text


def label(name: str) -> str:
    return name.replace("-", " ")


def title_of(path: Path) -> str:
    return path.read_text(encoding="utf-8").splitlines()[0].lstrip("#").strip()


def diagrams_page(blob: str, raw: str) -> str:
    # The numbered list under "## Diagrams" in docs/README.md names page-<n>.png in order.
    readme = (DOCS / "README.md").read_text(encoding="utf-8")
    section = readme.split("## Diagrams", 1)[1]
    names = re.findall(r"^\d+\.\s+(.+)$", section, flags=re.M)
    out = [
        "# Diagrams",
        "",
        f"Every diagram is a page in [`docs/diagrams/opencal.drawio`]({blob}/docs/diagrams/opencal.drawio). "
        f"Open it in draw.io to edit. Standalone files are in [`docs/diagrams/single/`]({blob}/docs/diagrams/single).",
        "",
    ]
    out += [f"- [{n}](#{i}-{re.sub(r'[^a-z0-9 -]', '', n.lower()).replace(' ', '-')})"
            for i, n in enumerate(names, 1)]
    for i, n in enumerate(names, 1):
        out += ["", f"## {i}. {n}", "", f"![{n}]({raw}/docs/diagrams/export/page-{i}.png)"]
    return "\n".join(out) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("wiki_dir", type=Path)
    ap.add_argument("--repo", default="rcamacho11/openCal")
    ap.add_argument("--branch", default="main")
    args = ap.parse_args()

    wiki: Path = args.wiki_dir
    if not (wiki / ".git").exists():
        print(f"{wiki} is not a git clone of the wiki. Clone "
              f"https://github.com/{args.repo}.wiki.git first.", file=sys.stderr)
        return 1

    blob = f"https://github.com/{args.repo}/blob/{args.branch}"
    raw = f"https://raw.githubusercontent.com/{args.repo}/{args.branch}"
    note = "Edit it there, then run `make wiki`."

    for file, name in PAGES.items():
        src = DOCS / file
        if not src.exists():
            print(f"Missing {src}, skipped", file=sys.stderr)
            continue
        text = convert_links(src.read_text(encoding="utf-8"), blob, raw).rstrip("\n")
        text += f"\n\n---\n_Source: [docs/{file}]({blob}/docs/{file}). {note}_\n"
        (wiki / f"{name}.md").write_text(text, encoding="utf-8")
        print(f"Wrote {name}.md")

    (wiki / f"{DIAGRAMS}.md").write_text(diagrams_page(blob, raw), encoding="utf-8")
    print(f"Wrote {DIAGRAMS}.md")

    rows = "\n".join(f"| [{label(n)}]({n}) | {title_of(DOCS / f)} |" for f, n in PAGES.items())
    home = f"""# openCal wiki

**A free, open source wall calendar for families and small teams.** openCal runs on a Raspberry Pi with a touchscreen and puts everyone's calendars on one screen, starting with Proton Calendar.

<p align="center"><img src="{raw}/docs/assets/readme/household-light.svg" alt="openCal week view for a household" width="100%"></p>

Start with the [README]({blob}/README.md) for screenshots, diagrams and setup. These pages go deeper.

| Page | What it covers |
|---|---|
{rows}
| [Diagrams]({DIAGRAMS}) | ERD, UML, DFDs and flows, exported from draw.io |

## Principles

- **Free and open.** No subscription and no openCal cloud. Calendar data stays between the device and your calendar service.
- **Secrets stay secret.** Share links and tokens are never logged, returned by the API, shown in the UI or put in error messages.
- **Local by default.** The server listens on `127.0.0.1` unless LAN admin is turned on with pairing.
- **Read-only keeps working.** Writing to a calendar service is opt-in and fails safe.
- **Proton passwords live in memory only.** Used during sign-in, never stored, logged or returned.
"""
    sidebar = ("### [openCal](Home)\n\n"
               + "\n".join(f"- [{label(n)}]({n})" for n in PAGES.values())
               + f"\n- [{DIAGRAMS}]({DIAGRAMS})\n\n[Repository](https://github.com/{args.repo})\n")
    footer = f"openCal · [README]({blob}/README.md) · [Repository](https://github.com/{args.repo})\n"

    (wiki / "Home.md").write_text(home, encoding="utf-8")
    (wiki / "_Sidebar.md").write_text(sidebar, encoding="utf-8")
    (wiki / "_Footer.md").write_text(footer, encoding="utf-8")
    print(f"Wrote Home.md, _Sidebar.md, _Footer.md into {wiki}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
