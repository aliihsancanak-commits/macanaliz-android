import hashlib
import os
import json
import threading
import time
from pathlib import Path

_lock = threading.Lock()
_store = {}
_CACHE_DIR = Path(os.environ.get("MACANALIZ_DATA_DIR") or (Path(__file__).resolve().parent.parent / ".cache"))


def _path(key: str) -> Path:
    digest = hashlib.sha256(key.encode("utf-8")).hexdigest()
    return _CACHE_DIR / f"{digest}.json"


def get(key: str, ttl: int):
    now = time.time()
    with _lock:
        hit = _store.get(key)
        if hit:
            saved, value = hit
            if now - saved <= ttl:
                return value
            _store.pop(key, None)

        file = _path(key)
        if not file.is_file():
            return None
        try:
            payload = json.loads(file.read_text(encoding="utf-8"))
            saved = float(payload.get("saved", 0))
            if now - saved > ttl:
                file.unlink() if file.exists() else None
                return None
            value = payload.get("value")
            _store[key] = (saved, value)
            return value
        except (OSError, ValueError, TypeError):
            file.unlink() if file.exists() else None
            return None


def put(key: str, value) -> None:
    now = time.time()
    with _lock:
        _store[key] = (now, value)
        try:
            _CACHE_DIR.mkdir(parents=True, exist_ok=True)
            payload = json.dumps({"saved": now, "value": value}, ensure_ascii=False)
            _path(key).write_text(payload, encoding="utf-8")
        except OSError:
            pass


def clear() -> None:
    with _lock:
        _store.clear()
        if _CACHE_DIR.is_dir():
            for file in _CACHE_DIR.glob("*.json"):
                file.unlink() if file.exists() else None
