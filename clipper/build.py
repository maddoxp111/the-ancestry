"""Build a reproducible unpacked extension archive with no network dependencies."""
from pathlib import Path
from zipfile import ZIP_STORED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
FILES = ("manifest.json", "popup.html", "popup.css", "popup.js", "read.js", "handoff.js", "README.md")
OUTPUT = ROOT.parent / "public" / "ancestors-clipper.zip"


def build():
    with ZipFile(OUTPUT, "w", compression=ZIP_STORED) as archive:
        for filename in FILES:
            member = ZipInfo(filename, (2026, 1, 1, 0, 0, 0))
            member.create_system = 3
            member.external_attr = 0o100644 << 16
            archive.writestr(member, (ROOT / filename).read_bytes().replace(b"\r\n", b"\n"))


if __name__ == "__main__":
    build()
