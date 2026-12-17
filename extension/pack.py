"""Packs the browser extension into reskin-extension.zip, the file extension.html offers for download.

Run it after changing anything in here, part.js or config.js:  python extension/pack.py
(tests/extension.test.js fails while the zip is out of date). Raise "version" in manifest.json for each release.
"""
import pathlib
import zipfile

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
FILES = [HERE / n for n in ("manifest.json", "background.js", "site.js", "pick.js", "allow.html", "allow.js", "edit.html", "edit.css", "edit.js", "edit-host.js", "icon.png")] + [ROOT / n for n in ("part.js", "config.js", "motionkit.js", "grabkit.js", "sample-agent.js")]

with zipfile.ZipFile(ROOT / "reskin-extension.zip", "w") as z:
    for f in FILES:
        data = f.read_bytes()
        if f.suffix != ".png":
            data = data.replace(b"\r\n", b"\n")
        # a fixed date and no compression: the same files always make the same zip, and the test can look inside it
        z.writestr(zipfile.ZipInfo(f.name), data)
print("reskin-extension.zip:", ", ".join(f.name for f in FILES))
