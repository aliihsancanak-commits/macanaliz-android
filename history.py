import json
import os
import threading
import time
from pathlib import Path

_lock = threading.Lock()
_BASE_DIR = Path(os.environ.get("MACANALIZ_DATA_DIR") or (Path(__file__).resolve().parent.parent / ".cache"))
_FILE = _BASE_DIR / "history.json"


def _load():
    if not _FILE.is_file():
        return {}
    try:
        data = json.loads(_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _save(data):
    try:
        _FILE.parent.mkdir(parents=True, exist_ok=True)
        _FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    except OSError:
        pass


def record_prematch(event_id, league, home_name, away_name, prediction, when="", league_name=""):
    key = str(event_id)
    with _lock:
        data = _load()
        if key in data:
            return data[key]
        entry = {
            "eventId": key,
            "league": league,
            "leagueName": league_name or league,
            "when": when,
            "home": home_name,
            "away": away_name,
            "savedAt": int(time.time()),
            "pick": prediction.get("pick"),
            "score": prediction.get("score"),
            "confidence": prediction.get("confidence"),
            "over25": prediction.get("over25"),
            "btts": prediction.get("btts"),
            "surprisePick": (prediction.get("surprise") or {}).get("pick"),
            "graded": False,
        }
        data[key] = entry
        _save(data)
        return entry


def save_user_pick(event_id, user_pick, user_score="", league="", home="", away="", when="", league_name=""):
    key = str(event_id)
    user_pick = (user_pick or "").strip().upper()
    user_score = (user_score or "").strip()
    if user_pick not in ("1", "X", "2"):
        return None
    with _lock:
        data = _load()
        entry = data.get(key) or {
            "eventId": key,
            "league": league,
            "leagueName": league_name or league,
            "when": when,
            "home": home,
            "away": away,
            "savedAt": int(time.time()),
            "graded": False,
        }
        entry["userPick"] = user_pick
        entry["userScore"] = user_score
        if entry.get("graded") and entry.get("actualPick"):
            entry["userPickHit"] = user_pick == entry["actualPick"]
            entry["userScoreHit"] = bool(user_score) and user_score == entry.get("actualScore")
        data[key] = entry
        _save(data)
        return entry


def get_entry(event_id):
    with _lock:
        data = _load()
        return data.get(str(event_id))


def grade_match(event_id, home_score, away_score):
    key = str(event_id)
    try:
        hs = int(home_score)
        aws = int(away_score)
    except (TypeError, ValueError):
        return None

    actual_pick = "1" if hs > aws else "2" if aws > hs else "X"
    actual_over25 = (hs + aws) >= 3
    actual_btts = hs >= 1 and aws >= 1
    actual_score = f"{hs}-{aws}"

    with _lock:
        data = _load()
        entry = data.get(key)
        if not entry:
            return None
        entry["actualScore"] = actual_score
        entry["actualPick"] = actual_pick
        entry["pickHit"] = entry.get("pick") == actual_pick
        entry["scoreHit"] = entry.get("score") == actual_score
        entry["over25Hit"] = (
            (entry.get("over25", 0) >= 50 and actual_over25)
            or (entry.get("over25", 0) < 50 and not actual_over25)
        )
        entry["bttsHit"] = (
            (entry.get("btts", 0) >= 50 and actual_btts)
            or (entry.get("btts", 0) < 50 and not actual_btts)
        )
        sp = entry.get("surprisePick")
        if sp in ("1", "X", "2"):
            entry["surpriseHit"] = sp == actual_pick
        elif sp == "1X":
            entry["surpriseHit"] = actual_pick in ("1", "X")
        elif sp == "X2":
            entry["surpriseHit"] = actual_pick in ("X", "2")
        else:
            entry["surpriseHit"] = False

        if entry.get("userPick"):
            entry["userPickHit"] = entry["userPick"] == actual_pick
            entry["userScoreHit"] = bool(entry.get("userScore")) and entry.get("userScore") == actual_score

        entry["graded"] = True
        data[key] = entry
        _save(data)
        return entry


def all_entries(limit=150):
    with _lock:
        data = _load()
    rows = list(data.values())
    rows.sort(key=lambda item: item.get("savedAt") or 0, reverse=True)
    return rows[:limit]


def clear_all():
    with _lock:
        _save({})


def stats():
    with _lock:
        data = _load()
    graded = [item for item in data.values() if item.get("graded")]
    total = len(graded)
    user_graded = [item for item in graded if item.get("userPick")]
    user_total = len(user_graded)
    user_hits = sum(1 for item in user_graded if item.get("userPickHit"))
    user_score_hits = sum(1 for item in user_graded if item.get("userScoreHit"))

    if not total:
        return {
            "total": 0,
            "saved": len(data),
            "pickRate": 0.0,
            "over25Rate": 0.0,
            "bttsRate": 0.0,
            "surpriseRate": 0.0,
            "scoreHits": 0,
            "userTotal": 0,
            "userRate": 0.0,
            "userScoreHits": 0,
        }
    pick_hits = sum(1 for item in graded if item.get("pickHit"))
    o25_hits = sum(1 for item in graded if item.get("over25Hit"))
    btts_hits = sum(1 for item in graded if item.get("bttsHit"))
    surp_hits = sum(1 for item in graded if item.get("surpriseHit"))
    score_hits = sum(1 for item in graded if item.get("scoreHit"))
    return {
        "total": total,
        "saved": len(data),
        "pickRate": round(pick_hits * 100 / total, 1),
        "over25Rate": round(o25_hits * 100 / total, 1),
        "bttsRate": round(btts_hits * 100 / total, 1),
        "surpriseRate": round(surp_hits * 100 / total, 1),
        "scoreHits": score_hits,
        "userTotal": user_total,
        "userRate": round(user_hits * 100 / user_total, 1) if user_total else 0.0,
        "userScoreHits": user_score_hits,
    }


def pending_entries(limit=25):
    """Henüz puanlanmamış kayıtlı tahminleri döndürür."""
    with _lock:
        data = _load()
    rows = [item for item in data.values() if not item.get("graded") and item.get("league") and item.get("eventId")]
    rows.sort(key=lambda item: item.get("savedAt") or 0)
    return rows[:limit]


def trend_series():
    """Puanlanmış maçlara göre kümülatif başarı oranı serisi döndürür (grafik için)."""
    with _lock:
        data = _load()
    graded = [item for item in data.values() if item.get("graded")]
    graded.sort(key=lambda item: item.get("savedAt") or 0)
    points = []
    m_hits = 0
    u_total = 0
    u_hits = 0
    for idx, item in enumerate(graded, start=1):
        if item.get("pickHit"):
            m_hits += 1
        if item.get("userPick"):
            u_total += 1
            if item.get("userPickHit"):
                u_hits += 1
        points.append({
            "index": idx,
            "label": f"{(item.get('home') or '')[:3]}-{(item.get('away') or '')[:3]}",
            "match": f"{item.get('home') or ''} - {item.get('away') or ''}",
            "modelRate": round(m_hits * 100 / idx, 1),
            "userRate": round(u_hits * 100 / u_total, 1) if u_total else None,
        })
    return points


def league_breakdown():
    """Lig bazında model isabet oranlarını hesaplar."""
    with _lock:
        data = _load()
    buckets = {}
    for item in data.values():
        if not item.get("graded"):
            continue
        key = item.get("leagueName") or item.get("league") or "Diğer"
        b = buckets.setdefault(key, {"league": key, "total": 0, "pickHits": 0, "o25Hits": 0, "bttsHits": 0})
        b["total"] += 1
        if item.get("pickHit"):
            b["pickHits"] += 1
        if item.get("over25Hit"):
            b["o25Hits"] += 1
        if item.get("bttsHit"):
            b["bttsHits"] += 1
    rows = []
    for b in buckets.values():
        t = b["total"]
        rows.append({
            "league": b["league"],
            "total": t,
            "pickRate": round(b["pickHits"] * 100 / t, 1),
            "over25Rate": round(b["o25Hits"] * 100 / t, 1),
            "bttsRate": round(b["bttsHits"] * 100 / t, 1),
        })
    rows.sort(key=lambda r: (r["total"], r["pickRate"]), reverse=True)
    return rows


def calibrate_weights():
    """Geçmiş puanlanmış maçlara bakarak önerilen model ağırlıklarını hesaplar."""
    with _lock:
        data = _load()
    graded = [item for item in data.values() if item.get("graded")]
    total = len(graded)
    rec = {"form": 1.0, "table": 1.0, "home": 1.0, "injury": 1.0, "weather": 1.0}
    notes = []

    if total < 3:
        return {
            "ready": False,
            "sampleSize": total,
            "weights": rec,
            "notes": ["Otomatik kalibrasyon için en az 3 puanlanmış maç gerekir. Varsayılan dengeli ağırlıklar (1.0x) öneriliyor."],
        }

    home_picks = [g for g in graded if g.get("pick") == "1"]
    home_hit_rate = (sum(1 for g in home_picks if g.get("pickHit")) / len(home_picks)) if home_picks else 0.5
    overall_rate = sum(1 for g in graded if g.get("pickHit")) / total
    surp_rate = sum(1 for g in graded if g.get("surpriseHit")) / total

    if len(home_picks) >= 2:
        if home_hit_rate < 0.45:
            rec["home"] = 0.7
            notes.append(f"Ev sahibi tercihlerinde isabet düşük (%{round(home_hit_rate*100,1)}); Ev Avantajı 0.7x'e düşürüldü.")
        elif home_hit_rate > 0.68:
            rec["home"] = 1.2
            notes.append(f"Ev sahibi avantajı yüksek tutarlılıkta (%{round(home_hit_rate*100,1)}); Ev Avantajı 1.2x'e çıkarıldı.")

    if surp_rate > 0.40:
        rec["form"] = 1.3
        rec["table"] = 0.8
        notes.append("Sürpriz oranı yüksek; güncel Son Form ağırlığı 1.3x'e çıkarılıp Puan Durumu 0.8x'e dengelendi.")
    elif overall_rate >= 0.60:
        rec["table"] = 1.1
        rec["form"] = 1.1
        notes.append(f"Genel isabet güçlü (%{round(overall_rate*100,1)}); Form ve Puan ağırlıkları 1.1x olarak pekiştirildi.")
    else:
        rec["form"] = 1.2
        rec["injury"] = 1.2
        notes.append("Güncel form ve sakatlık etkisini artırmak için Form 1.2x ve Sakatlık 1.2x önerildi.")

    return {
        "ready": True,
        "sampleSize": total,
        "overallRate": round(overall_rate * 100, 1),
        "weights": rec,
        "notes": notes,
    }
