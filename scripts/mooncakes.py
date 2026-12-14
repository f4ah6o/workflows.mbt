"""Prepare and verify the independent Mooncakes module release."""
import argparse
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
import zipfile

MODULE = "f4ah6o/workflows"
BUMP = ("major", "minor", "patch")
FILES = {"moon.mod", "MOONCAKES.md", "LICENSE-MOONCAKES", "src/core/moon.pkg",
         "src/core/core.mbt", "src/core/core_test.mbt"}


def semver(value):
    if not re.fullmatch(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}", value):
        raise ValueError(f"Expected a stable semantic version, got {value!r}")
    return tuple(map(int, value.split(".")))


def prepare(text, bump, published):
    if not re.search(r'^name = "f4ah6o/workflows"$', text, re.M):
        raise ValueError("Unexpected module name")
    current, = re.findall(r'^version = "([^"]+)"$', text, re.M)
    base = semver(current)
    if published and semver(published) > base:
        raise ValueError("Registry is ahead of main. Reconcile the previous release first.")
    index = BUMP.index(bump)
    version = ".".join(map(str, (*base[:index], base[index] + 1, *([0] * (2 - index)))))
    return re.sub(r'^version = "[^"]+"$', f'version = "{version}"', text, flags=re.M), version


def registry(query):
    result = subprocess.run(["moon", "view", query, "--json"], capture_output=True, check=True)
    report = json.loads(result.stdout)
    if report["status"] != "success":
        raise RuntimeError("Registry lookup failed")
    return report["result"]


def check_archive(path):
    with zipfile.ZipFile(path) as archive:
        if len(archive.namelist()) != len(FILES) or set(archive.namelist()) != FILES:
            raise ValueError("Unexpected Mooncakes archive contents")
        for name in FILES:
            if archive.read(name) != Path(name).read_bytes():
                raise ValueError(f"Unexpected package content for {name}")
        with tempfile.TemporaryDirectory() as directory:
            archive.extractall(directory)
            subprocess.run(["moon", "test", "--target", "js"], cwd=directory, check=True, stdout=sys.stderr)


def verify(version):
    semver(version)
    # Only retry reads. Never resend a publish after an uncertain response.
    for delay in (0, 3, 6, 12, 24):
        time.sleep(delay)
        try:
            item = registry(f"{MODULE}@{version}")
        except (subprocess.CalledProcessError, json.JSONDecodeError):
            continue
        if item["module"] == MODULE and item["version"] == version and item["yanked"] is False:
            print(f"Verified {MODULE}@{version}")
            return
        break
    raise RuntimeError("Release unconfirmed. Check the registry before any retry.")


def main():
    parser = argparse.ArgumentParser()
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--prepare", choices=BUMP)
    group.add_argument("--verify")
    args = parser.parse_args()
    if args.verify:
        return verify(args.verify)
    profile = registry("f4ah6o")
    if profile["username"] != "f4ah6o":
        raise ValueError("Unexpected registry profile")
    published = next((m["version"] for m in profile["modules"] if m["name"] == MODULE), None)
    manifest = Path("moon.mod")
    text, version = prepare(manifest.read_text(), args.prepare, published)
    manifest.write_text(text)
    subprocess.run(["moon", "package", "--list"], check=True, stdout=sys.stderr)
    check_archive(f"_build/publish/f4ah6o-workflows-{version}.zip")
    print(version)


if __name__ == "__main__":
    main()
