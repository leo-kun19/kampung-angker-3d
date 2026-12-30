#!/usr/bin/env python3
"""Download CC-BY Sketchfab GLB models defined in assets/manifest.json.

Requires a free Sketchfab API Token:
  SKETCHFAB_TOKEN=your_token python3 scripts/download_sketchfab.py
"""
import json
import os
import pathlib
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "assets" / "manifest.json"
OUT_DIR = ROOT / "assets" / "models"


def download_model(uid: str, out_path: pathlib.Path, token: str) -> None:
    api_url = f"https://api.sketchfab.com/v3/models/{uid}/download"
    req = urllib.request.Request(api_url, headers={"Authorization": f"Token {token}"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    glb_info = data.get("glb")
    if not glb_info or not glb_info.get("url"):
        raise RuntimeError(f"No GLB download available for {uid}: keys={list(data.keys())}")
    dl_url = glb_info["url"]
    print(f"Downloading {out_path.name} ({glb_info.get('size', '?')} bytes)...")
    with urllib.request.urlopen(dl_url, timeout=120) as r:
        out_path.write_bytes(r.read())
    print(f"Saved {out_path} ({out_path.stat().st_size} bytes)")


def main() -> int:
    token = os.environ.get("SKETCHFAB_TOKEN", "").strip()
    if not token:
        print("Error: set SKETCHFAB_TOKEN env var (Sketchfab -> Settings -> Password & API -> API Token)")
        return 1
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    for item in manifest["models"]:
        out = OUT_DIR / item["file"]
        try:
            download_model(item["uid"], out, token)
        except Exception as exc:
            print(f"FAILED {item['name']} ({item['uid']}): {exc}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
