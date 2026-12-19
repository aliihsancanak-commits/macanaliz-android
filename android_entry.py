import os
import threading

_started = False
_lock = threading.Lock()


def start_server(data_dir: str, port: int = 8765) -> None:
    global _started
    with _lock:
        if _started:
            return
        os.environ["MACANALIZ_DATA_DIR"] = data_dir
        from macanaliz.server import serve

        t = threading.Thread(target=serve, args=(port,), daemon=True)
        t.start()
        _started = True
