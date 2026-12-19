#!/usr/bin/env python3
"""Sprawdza spójność data/cpus.json i data/gpus.json. Kod wyjścia 1 przy błędach."""
import json
import re
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
PATH = DATA / "cpus.json"
GPU_PATH = DATA / "gpus.json"


def main() -> int:
    data = json.loads(PATH.read_text(encoding="utf-8"))
    errors, warnings = [], []

    brands = {b["id"] for b in data["brands"]}
    segments = {s["id"] for s in data["segments"]}
    metrics = {m["id"] for m in data["metrics"]}
    power_kinds = {"turbo", "ppt", "ctdp", "device", "phone", "estimate"}
    seen = set()

    for i, c in enumerate(data["cpus"]):
        where = f"cpus[{i}] {c.get('id', '?')}"
        for key in ("id", "name", "vendor", "brand", "segment", "released", "bench"):
            if key not in c:
                errors.append(f"{where}: brak pola {key}")
        if c.get("id") in seen:
            errors.append(f"{where}: zduplikowane id")
        seen.add(c.get("id"))
        if c.get("brand") not in brands:
            errors.append(f"{where}: nieznana marka {c.get('brand')}")
        if c.get("segment") not in segments:
            errors.append(f"{where}: nieznany segment {c.get('segment')}")
        if c.get("released") and not re.fullmatch(r"\d{4}-\d{2}", c["released"]):
            errors.append(f"{where}: released musi mieć format YYYY-MM")
        power, kind = c.get("maxPowerW"), c.get("maxPowerKind")
        if power is not None and not (isinstance(power, (int, float)) and power > 0):
            errors.append(f"{where}: maxPowerW musi być liczbą > 0 albo null")
        elif power is not None and c.get("tdpW") and power < c["tdpW"]:
            errors.append(f"{where}: maxPowerW < tdpW")
        if (power is None) != (kind is None) or (kind is not None and kind not in power_kinds):
            errors.append(f"{where}: maxPowerKind musi być jednym z {sorted(power_kinds)} (null tylko bez maxPowerW)")
        bench = c.get("bench", {})
        for k, v in bench.items():
            if k not in metrics:
                errors.append(f"{where}: nieznana metryka {k}")
            elif v is not None and not (isinstance(v, (int, float)) and v > 0):
                errors.append(f"{where}: {k} musi być liczbą > 0 albo null")
        has_values = any(v is not None for v in bench.values())
        if has_values and not c.get("sources"):
            warnings.append(f"{where}: wyniki bez źródła")
        if bench.get("gb6_multi") is None:
            warnings.append(f"{where}: brak gb6_multi")
        if bench.get("gb6_single") and bench.get("gb6_multi") and bench["gb6_multi"] < bench["gb6_single"]:
            errors.append(f"{where}: gb6_multi < gb6_single")

    for w in warnings:
        print("WARN ", w)
    for e in errors:
        print("ERROR", e)
    print(f"{len(data['cpus'])} procesorów, {len(errors)} błędów, {len(warnings)} ostrzeżeń")
    return 1 if errors else 0


def check_gpus() -> int:
    data = json.loads(GPU_PATH.read_text(encoding="utf-8"))
    errors = []
    brands = {b["id"] for b in data["brands"]}
    segments = {s["id"] for s in data["segments"]}
    metrics = {m["id"] for m in data["metrics"]}
    seen = set()
    for i, g in enumerate(data["gpus"]):
        where = f"gpus[{i}] {g.get('id', '?')}"
        for key in ("id", "name", "vendor", "brand", "segment", "bench", "memory"):
            if key not in g:
                errors.append(f"{where}: brak pola {key}")
        if g.get("id") in seen:
            errors.append(f"{where}: zduplikowane id")
        seen.add(g.get("id"))
        if g.get("brand") not in brands:
            errors.append(f"{where}: nieznana marka {g.get('brand')}")
        if g.get("segment") not in segments:
            errors.append(f"{where}: nieznany rodzaj {g.get('segment')}")
        if g.get("released") and not re.fullmatch(r"\d{4}-\d{2}", g["released"]):
            errors.append(f"{where}: released musi mieć format YYYY-MM")
        w, kind = g.get("powerW"), g.get("powerKind")
        if (w is None) != (kind is None) or (w is not None and (not isinstance(w, (int, float)) or w <= 0 or kind != "board")):
            errors.append(f"{where}: powerW > 0 z powerKind 'board' albo oba null")
        bench = g.get("bench", {})
        for k, v in bench.items():
            if k not in metrics:
                errors.append(f"{where}: nieznana metryka {k}")
            elif v is not None and not (isinstance(v, (int, float)) and v > 0):
                errors.append(f"{where}: {k} musi być liczbą > 0 albo null")
        if any(v is not None for v in bench.values()) and not g.get("sources"):
            errors.append(f"{where}: wyniki bez źródła")
        if all(v is None for v in bench.values()):
            errors.append(f"{where}: brak jakiegokolwiek wyniku")
    for e in errors:
        print("ERROR", e)
    print(f"{len(data['gpus'])} kart i GPU, {len(errors)} błędów")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main() | check_gpus())
