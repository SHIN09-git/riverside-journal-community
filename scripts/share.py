"""Prepare the public landing page and its matching, clean source archive."""
from pathlib import Path
import shutil
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
out = root / "output" / "share"
out.mkdir(parents=True, exist_ok=True)
entry = root / "开始游玩.html"
art = Path("src/client/assets/river-dawn.webp")
archive = "riverside-source.zip"
files = [entry, *(root / name for name in (
    "index.html", "README.md", "PLAY.md", "package.json", "package-lock.json",
    "vite.config.ts", "tsconfig.json", ".gitignore",
))]
files.extend(root.glob("LICENSE*"))
for folder in ("src", "content", "scripts", "tests", "docs"):
    files.extend(p for p in (root / folder).rglob("*") if p.is_file() and "__pycache__" not in p.parts)

with ZipFile(out / (archive + ".tmp"), "w", ZIP_DEFLATED) as bundle:
    for file in sorted(files):
        bundle.write(file, Path("riverside-journal") / file.relative_to(root))
(out / (archive + ".tmp")).replace(out / archive)
shutil.copyfile(root / art, out / art.name)
page = entry.read_text(encoding="utf-8")
page = page.replace('data-archive=""', f'data-archive="{archive}"').replace("./" + art.as_posix(), "./" + art.name)
(out / "index.html").write_text(page, encoding="utf-8")
print(out)
