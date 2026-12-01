"""Publishes the demo version of Reskin to its own site (Cloudflare Pages), never to the live one.

  python publish-demo.py              build what's committed here, and publish it
  python publish-demo.py --build DIR  only build it, into DIR (a new folder)

The demo has its own address, so it shares nothing with the live site in your browser. It has no accounts: nothing in it
can sign in or change saved work. It's the last commit that's published, so commit first.
"""
import glob
import os
import pathlib
import re
import subprocess
import sys
import tempfile

PROJECT = "reskin-demo"
LIVE = "https://drakontosc9.github.io/reskin/"
HERE = pathlib.Path(__file__).resolve().parent


def git(*args):
    return subprocess.run(["git", *args], cwd=HERE, check=True, capture_output=True).stdout


def build(out):
    """Only what the site needs, as it was committed."""
    out.mkdir(parents=True)
    commit = git("rev-parse", "--short", "HEAD").decode().strip()
    names = [n for n in git("ls-tree", "-r", "--name-only", "HEAD").decode().splitlines()
             if re.fullmatch(r"[\w-]+\.(html|css|js)|reskin-extension\.zip|extension/icon\.png", n)]
    for name in names:
        data = git("show", f"HEAD:{name}")
        if name == "config.js":
            data = b"globalThis.RESKIN_CONFIG = {};   // the demo has no accounts\n"
        elif name == "index.html":
            data, n = re.subn(rb"(\?v=|startReskin\(')\d{8}[a-z]", rb"\g<1>" + commit.encode(), data)
            assert n > 5, "the asset version wasn't found"
        elif name == "extension.html":   # the extension works with the live site: that's where to sign in
            data, n = re.subn(rb'<a href="\./">Open Reskin</a>', b'<a href="%s">Open Reskin</a>' % LIVE.encode(), data)
            assert n == 2, "the extension's sign-in links weren't found"
        path = out / name
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(data)
    assert b"supabase.co" not in (out / "config.js").read_bytes()
    (out / "_headers").write_text("/*\n  X-Robots-Tag: noindex\n", encoding="utf-8")
    print(f"Built {commit}: {len(names)} files")
    return commit


def publish(folder, commit):
    found = glob.glob(os.path.join(os.environ["LOCALAPPDATA"], "npm-cache/_npx/*/node_modules/wrangler/bin/wrangler.js"))
    if not found:
        sys.exit("Wrangler isn't here yet. Run this once, then try again:  npx wrangler@4.163.0 --version")
    # run outside this project, so nothing here (like the link reader's settings) is picked up
    subprocess.run(["node", found[0], "pages", "deploy", str(folder), f"--project-name={PROJECT}", "--branch=main", f"--commit-message=Demo {commit}"],
                   cwd=folder.parent, check=True, env={**os.environ, "WRANGLER_SEND_METRICS": "false"})


if __name__ == "__main__":
    if git("status", "--porcelain", "--untracked-files=no").strip():
        print("Note: changes that aren't committed won't be in the demo.")
    if sys.argv[1:2] == ["--build"]:
        build(pathlib.Path(sys.argv[2]))
    elif sys.argv[1:]:
        sys.exit(__doc__)
    else:
        with tempfile.TemporaryDirectory() as tmp:
            site = pathlib.Path(tmp).resolve() / "site"
            publish(site, build(site))
