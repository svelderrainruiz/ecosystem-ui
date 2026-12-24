"""The Windows installer kit of the .NET UI (NSIS), built from a clean checkout on the PC.

    python installer/windows/build.py check
    python installer/windows/build.py build --out <empty kit folder>
    python installer/windows/build.py verify --kit <kit folder>

The kit holds installer.exe, VERSION and SHA256SUMS. The installer is per user and writes
only what installer/windows/footprint.json declares. The NSIS pin is the pin of the
svelderrainruiz/ecosystem-control installer (installer/pins.json): the zip is used only when
its sha256 equals the pin, and it is cached per user, never with elevation.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
NSIS = {"version": "3.10",
        "url": "https://downloads.sourceforge.net/project/nsis/NSIS%203/3.10/nsis-3.10.zip",
        "sha256": "fcdce3229717a2a148e7cda0ab5bdb667f39d8fb33ede1da8dabc336bd5ad110",
        "root": "nsis-3.10"}
CACHE = Path(os.environ.get("HOME") or Path.home()) / ".cache" / "ecosystem-installer"


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def version() -> str:
    return json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]


def fetch_nsis() -> Path:
    exe = CACHE / NSIS["root"] / "makensis.exe"
    if exe.is_file():
        return exe
    raise SystemExit(f"refused: {exe} is missing; put the pinned zip's folder there "
                     f"(sha256 {NSIS['sha256']}), as the ecosystem-control installer does")


def run(cmd: list[str], cwd: Path | None = None) -> None:
    subprocess.run(cmd, cwd=cwd, check=True)


def publish(work: Path) -> Path:
    out = work / "publish"
    run(["dotnet", "publish", str(ROOT / "dotnet-ui" / "EcosystemUi"), "-c", "Release",
         "-r", "win-x64", "--self-contained", "true", "-p:PublishSingleFile=true",
         "-p:IncludeNativeLibrariesForSelfExtract=true", "-o", str(out)])
    exe = out / "EcosystemUi.exe"
    if not exe.is_file():
        raise SystemExit(f"refused: {exe} was not published")
    return exe


def compile_nsis(work: Path, exe: Path, kit: Path, ver: str) -> None:
    wrapper = work / "build.nsi"
    wrapper.write_text(f'!define VERSION "{ver}"\n!define PAYLOAD "{exe}"\n'
                       f'!define TYPES "{ROOT / "types" / "types.json"}"\n'
                       f'!define OUTFILE "{kit / "installer.exe"}"\n'
                       f'!include "{HERE / "EcosystemUi.nsi"}"\n', encoding="utf-8")
    run([str(fetch_nsis()), "/NOCD", str(wrapper)], cwd=work)


def build(kit: Path) -> None:
    if subprocess.run(["git", "status", "--porcelain"], cwd=ROOT, capture_output=True, text=True).stdout.strip():
        raise SystemExit("refused: the checkout has changes; build from a clean checkout")
    kit.mkdir(parents=True, exist_ok=True)
    ver = version()
    work = Path(tempfile.mkdtemp(prefix="ecosystem-ui-installer-"))
    try:
        exe = publish(work)
        compile_nsis(work, exe, kit, ver)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    (kit / "VERSION").write_text(ver + "\n", encoding="utf-8")
    (kit / "SHA256SUMS").write_text(f"{sha256(kit / 'installer.exe')}  installer.exe\n", encoding="utf-8")
    print(f"kit: {kit} (Ecosystem UI {ver}); footprint: {HERE / 'footprint.json'}")


def verify(kit: Path) -> None:
    want = (kit / "SHA256SUMS").read_text(encoding="utf-8").split()[0]
    got = sha256(kit / "installer.exe")
    if want != got:
        raise SystemExit(f"refused: sha256 mismatch of installer.exe ({got} != {want})")
    print(f"verified: Ecosystem UI {(kit / 'VERSION').read_text(encoding='utf-8').strip()} installer.exe {got[:16]}...")


def check() -> None:
    for tool in ("dotnet", "git"):
        if not shutil.which(tool):
            raise SystemExit(f"refused: {tool} is not on PATH")
    print(f"ok: dotnet and git found; pinned makensis {fetch_nsis()}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("check")
    b = sub.add_parser("build")
    b.add_argument("--out", type=Path, required=True)
    v = sub.add_parser("verify")
    v.add_argument("--kit", type=Path, required=True)
    args = parser.parse_args()
    if args.cmd == "check":
        check()
    elif args.cmd == "build":
        build(args.out)
    else:
        verify(args.kit)
