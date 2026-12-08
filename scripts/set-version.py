"""Sets openCal's version in every package file, or checks a release tag against them.

    python3 scripts/set-version.py 1.0.0         (make version V=1.0.0)
    python3 scripts/set-version.py --check v1.0.0  (release.yml, before anything is built;
                                                   v1.0.0-rc.1 checks for 1.0.0 too)

The backend, the frontend and the installer ship together, so they carry one version.
See docs/deployment.md (Releases) and page 19 of docs/diagrams/opencal.drawio.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VERSION = re.compile(r"\d+\.\d+\.\d+(?:-rc\.\d+)?")

# file, pattern whose group 2 is the version, how many times it must match
FILES = [
    ("backend/pyproject.toml", r'(^version = ")([^"]+)(")', 1),
    ("frontend/package.json", r'(^  "version": ")([^"]+)(")', 1),
    ("frontend/package-lock.json", None, 2),  # see lock_versions
    ("installer/Cargo.toml", r'(^version = ")([^"]+)(")', 1),
    ("installer/Cargo.lock", r'(^name = "opencal-installer(?:-core)?"\nversion = ")([^"]+)(")', 2),
    ("installer/src-tauri/tauri.conf.json", r'(^  "version": ")([^"]+)(")', 1),
]


def lock_versions(text):
    """The two versions package-lock.json keeps for the frontend itself: the top one and packages[""]."""
    top = re.search(r'^  "version": "([^"]+)"', text, re.M)
    root = re.search(r'^    "": \{\n      "name": "opencal-frontend",\n      "version": "([^"]+)"', text, re.M)
    return [m for m in (top, root) if m]


def found(path, pattern, count, text):
    if pattern is None:
        return [m.group(1) for m in lock_versions(text)]
    return [m.group(2) for m in re.finditer(pattern, text, re.M)]


def set_version(version):
    """Changes every file or, if any looks wrong, none."""
    changed = []
    for path, pattern, count in FILES:
        file = ROOT / path
        text = file.read_text()
        if pattern is None:
            matches = lock_versions(text)
            if len(matches) != count:
                sys.exit(f"{path}: expected {count} version line(s), found {len(matches)}")
            for m in reversed(matches):
                text = text[: m.start(1)] + version + text[m.end(1):]
        else:
            text, n = re.subn(pattern, rf"\g<1>{version}\g<3>", text, flags=re.M)
            if n != count:
                sys.exit(f"{path}: expected {count} version line(s), found {n}")
        changed.append((file, text))
    for file, text in changed:
        file.write_text(text)
        print(f"{file.relative_to(ROOT)}: {version}")


def check(tag):
    """v1.0.0 and its release candidates (v1.0.0-rc.1) both need the files to say 1.0.0."""
    want = tag.removeprefix("v").split("-rc.")[0]
    bad = []
    for path, pattern, count in FILES:
        got = found(path, pattern, count, (ROOT / path).read_text())
        if not got or any(v != want for v in got):
            bad.append(f"{path} has {', '.join(got) or 'no version'}")
    if bad:
        print(f"The tag {tag} doesn't match. Run make version V={want} and merge it first:")
        print("\n".join(f"  {b}" for b in bad))
        sys.exit(1)
    print(f"Every version file says {want}.")


def main(args):
    if len(args) == 2 and args[0] == "--check":
        tag = args[1]
        if not tag.startswith("v") or not VERSION.fullmatch(tag[1:]):
            sys.exit(f"{tag} is not a release tag like v1.0.0 or v1.1.0-rc.1")
        check(tag)
    elif len(args) == 1 and VERSION.fullmatch(args[0]):
        set_version(args[0])
    else:
        sys.exit("usage: set-version.py 1.0.0  |  set-version.py --check v1.0.0")


if __name__ == "__main__":
    main(sys.argv[1:])
