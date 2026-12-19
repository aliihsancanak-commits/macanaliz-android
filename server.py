import json
import socket
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from macanaliz.cache import clear as clear_cache
from macanaliz.engine import analyze, simulate_custom
from macanaliz.history import all_entries as history_entries, calibrate_weights, clear_all as clear_history, grade_match, league_breakdown, pending_entries, save_user_pick, stats as accuracy_stats, trend_series
from macanaliz.espn import IST, POPULAR, POPULAR_BASKETBALL, EspnError, event_score, leagues, matches, scoreboard_range, standings, team_profile

ROOT = Path(__file__).resolve().parent.parent / "web"



def local_lan_ip():
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except Exception:
        return "127.0.0.1"


def today():
    return datetime.now(IST).date()


def read_day(value):
    if not value:
        return today()
    try:
        return datetime.strptime(value, "%Y-%m-%d").date()
    except ValueError:
        return today()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        print("[%s] %s" % (self.log_date_time_string(), fmt % args))

    def _send(self, code, body, content_type):
        data = body if isinstance(body, bytes) else body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def _json(self, payload, code=200):
        self._send(code, json.dumps(payload, ensure_ascii=False), "application/json; charset=utf-8")

    def do_GET(self):
        parsed = urlparse(self.path)
        query = parse_qs(parsed.query)
        refresh = query.get("refresh", ["0"])[0] == "1"
        try:
            if parsed.path == "/api/health":
                self._json({"ok": True})
                return
            if parsed.path == "/api/accuracy":
                self._json(accuracy_stats())
                return
            if parsed.path == "/api/calibrate":
                self._json(calibrate_weights())
                return
            if parsed.path == "/api/week":
                league = query.get("league", ["popular"])[0]
                start_day = read_day(query.get("date", [""])[0])
                days = [start_day + timedelta(days=i) for i in range(7)]
                end_day = days[-1]
                day_names = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"]
                by_day = {d.isoformat(): {} for d in days}

                if league in ("popular", "popular_basketball"):
                    slugs = POPULAR_BASKETBALL if league == "popular_basketball" else POPULAR[:6]
                else:
                    slugs = [league]

                def fetch_league(slug):
                    try:
                        return scoreboard_range(slug, start_day, end_day, refresh=refresh)
                    except EspnError:
                        return []

                with ThreadPoolExecutor(max_workers=min(6, len(slugs))) as pool:
                    for board in pool.map(fetch_league, slugs):
                        for ev in board:
                            d_iso = ev.get("day")
                            if d_iso in by_day and ev.get("home") and ev.get("away"):
                                by_day[d_iso][ev["id"]] = ev

                week_days = []
                for d in days:
                    d_iso = d.isoformat()
                    items = list(by_day[d_iso].values())
                    items.sort(key=lambda item: item.get("kickoff") or "")
                    week_days.append({
                        "date": d_iso,
                        "label": f"{d.strftime('%d.%m.%Y')} · {day_names[d.weekday()]}",
                        "count": len(items),
                        "matches": items[:30],
                    })
                self._json({"league": league, "days": week_days})
                return
            if parsed.path == "/api/history":
                self._json({"stats": accuracy_stats(), "items": history_entries(150), "trend": trend_series(), "leagueStats": league_breakdown()})
                return
            if parsed.path == "/api/history/grade-all":
                pending = pending_entries(25)

                def check_one(entry):
                    sc = event_score(entry["league"], entry["eventId"], refresh=True)
                    if sc and sc.get("completed"):
                        return grade_match(entry["eventId"], sc["home"], sc["away"])
                    return None

                graded_now = 0
                if pending:
                    with ThreadPoolExecutor(max_workers=6) as pool:
                        results = list(pool.map(check_one, pending))
                    graded_now = sum(1 for r in results if r)
                self._json({
                    "checked": len(pending),
                    "gradedNow": graded_now,
                    "stats": accuracy_stats(),
                    "items": history_entries(150),
                    "trend": trend_series(),
                    "leagueStats": league_breakdown(),
                })
                return
            if parsed.path == "/api/team":
                league = query.get("league", [""])[0]
                team_id = query.get("team", [""])[0]
                if not league or not team_id:
                    self._json({"error": "Lig ve takım numarası gerekli"}, 400)
                    return
                self._json(team_profile(league, team_id, refresh=refresh))
                return
            if parsed.path == "/api/simulate":
                h_name = query.get("home", ["Ev Sahibi"])[0]
                a_name = query.get("away", ["Deplasman"])[0]
                try:
                    h_xg = float(query.get("hxg", ["1.5"])[0])
                    a_xg = float(query.get("axg", ["1.1"])[0])
                except ValueError:
                    self._json({"error": "Geçersiz gol beklentisi (xG) değeri"}, 400)
                    return
                self._json(simulate_custom(h_name, a_name, h_xg, a_xg))
                return
            if parsed.path == "/api/prematch-groups":
                league = query.get("league", ["popular"])[0]
                day = read_day(query.get("date", [""])[0])
                if league in ("popular", "popular_basketball"):
                    def one(slug):
                        try:
                            return matches(slug, day, refresh=refresh)
                        except EspnError:
                            return []

                    with ThreadPoolExecutor(max_workers=8) as pool:
                        groups = pool.map(one, POPULAR_BASKETBALL if league == "popular_basketball" else POPULAR)
                    rows = [item for group in groups for item in group]
                else:
                    rows = matches(league, day, refresh=refresh)

                upcoming = [m for m in rows if m.get("status") == "pre"]
                upcoming.sort(key=lambda item: item.get("kickoff") or "")
                candidates = upcoming[:24]

                def scan_pre(m):
                    try:
                        res = analyze(m["league"], m["id"], refresh=refresh, fast=True)
                        p = res["prediction"]
                        s = res["surprise"]
                        ext = res.get("extendedMarkets") or {}
                        lead = max(p["home"], p["draw"], p["away"])
                        return {
                            "sport": res.get("sport") or "soccer",
                            "id": res["eventId"],
                            "league": res["league"],
                            "leagueName": res["leagueName"],
                            "totalPoints": p.get("totalPoints"),
                            "spread": p.get("spread"),
                            "htTotal": p.get("htTotal"),
                            "lines": p.get("lines") or [],
                            "when": res["when"],
                            "clock": m.get("clock") or "",
                            "home": res["home"]["name"],
                            "away": res["away"]["name"],
                            "pick": p["pick"],
                            "lead": lead,
                            "confidence": p["confidence"],
                            "score": p["score"],
                            "homePct": p["home"],
                            "drawPct": p["draw"],
                            "awayPct": p["away"],
                            "over15": p["over15"],
                            "over25": p["over25"],
                            "over35": p["over35"],
                            "btts": p["btts"],
                            "htOver05": p["htOver05"],
                            "htBtts": p["htBtts"],
                            "shBtts": p["shBtts"],
                            "bothHalvesBtts": p["bothHalvesBtts"],
                            "dc1X": ext.get("dc1X", round(p["home"] + p["draw"], 1)),
                            "dcX2": ext.get("dcX2", round(p["draw"] + p["away"], 1)),
                            "surpriseRisk": s["risk"],
                            "surpriseLevel": s["level"],
                            "surpriseLabel": s["label"],
                            "surpriseScore": s["score"],
                            "surprise": s,
                        }
                    except Exception:
                        return None

                with ThreadPoolExecutor(max_workers=6) as pool:
                    scanned = [item for item in pool.map(scan_pre, candidates) if item]

                self._json({
                    "date": day.isoformat(),
                    "scanned": len(scanned),
                    "totalUpcoming": len(upcoming),
                    "items": scanned,
                })
                return
            if parsed.path == "/api/history/clear":
                clear_history()
                self._json({"ok": True})
                return
            if parsed.path == "/api/standings":
                league = query.get("league", ["tur.1"])[0]
                self._json(standings(league, refresh=refresh))
                return
            if parsed.path == "/api/user-pick":
                event_id = query.get("event", [""])[0]
                pick_val = query.get("pick", [""])[0]
                score_val = query.get("score", [""])[0]
                league = query.get("league", [""])[0]
                home = query.get("home", [""])[0]
                away = query.get("away", [""])[0]
                when = query.get("when", [""])[0]
                league_name = query.get("leagueName", [""])[0]
                if not event_id or not pick_val:
                    self._json({"error": "Maç ve tahmin gerekli"}, 400)
                    return
                saved = save_user_pick(event_id, pick_val, score_val, league, home, away, when, league_name)
                if not saved:
                    self._json({"error": "Geçersiz tahmin (1, X veya 2 olmalı)"}, 400)
                    return
                self._json({"ok": True, "entry": saved, "stats": accuracy_stats()})
                return
            if parsed.path == "/api/highlights":
                league = query.get("league", ["popular"])[0]
                day = read_day(query.get("date", [""])[0])
                if league in ("popular", "popular_basketball"):
                    def one(slug):
                        try:
                            return matches(slug, day, refresh=refresh)
                        except EspnError:
                            return []

                    with ThreadPoolExecutor(max_workers=8) as pool:
                        groups = pool.map(one, POPULAR_BASKETBALL if league == "popular_basketball" else POPULAR)
                    rows = [item for group in groups for item in group]
                else:
                    rows = matches(league, day, refresh=refresh)

                # Öncelik başlamamış maçlarda, sonra canlı, en son bitmiş maçlar (en fazla 36 maç taranır)
                pre_rows = [m for m in rows if m.get("status") == "pre"]
                live_rows = [m for m in rows if m.get("status") == "in"]
                post_rows = [m for m in rows if m.get("status") == "post"]
                candidates = (pre_rows + live_rows)[:36]
                if len(candidates) < 10:
                    candidates = (candidates + post_rows)[:36]

                def scan_one(m):
                    try:
                        res = analyze(m["league"], m["id"], refresh=refresh, fast=True)
                        p = res["prediction"]
                        s = res["surprise"]
                        ext = res.get("extendedMarkets") or {}
                        sport = res.get("sport") or "soccer"
                        lead = max(p["home"], p["draw"], p["away"])
                        if sport == "basketball":
                            lines = p.get("lines") or []
                            alt_label = lines[0]["label"] if lines else "Üst"
                            alt_prob = lines[0]["prob"] if lines else p["over15"]
                        else:
                            alts = [
                                ("2.5 Üst", p["over25"]),
                                ("KG Var", p["btts"]),
                                ("1.5 Üst", p["over15"]),
                                ("1X", ext.get("dc1X", round(p["home"] + p["draw"], 1))),
                                ("X2", ext.get("dcX2", round(p["draw"] + p["away"], 1))),
                            ]
                            alt_label, alt_prob = max(alts, key=lambda pair: pair[1])
                        return {
                            "sport": sport,
                            "id": res["eventId"],
                            "league": res["league"],
                            "leagueName": res["leagueName"],
                            "when": res["when"],
                            "clock": m.get("clock") or "",
                            "status": res["status"],
                            "home": res["home"]["name"],
                            "away": res["away"]["name"],
                            "homeLogo": res["home"].get("logo") or "",
                            "awayLogo": res["away"].get("logo") or "",
                            "pick": p["pick"],
                            "lead": lead,
                            "confidence": p["confidence"],
                            "score": p["score"],
                            "over15": p["over15"],
                            "over25": p["over25"],
                            "btts": p["btts"],
                            "totalXg": round(p["homeXg"] + p["awayXg"], 2),
                            "totalPoints": p.get("totalPoints"),
                            "spread": p.get("spread"),
                            "altLabel": alt_label,
                            "altProb": alt_prob,
                            "surpriseRisk": s["risk"],
                            "surpriseLevel": s["level"],
                            "surpriseLabel": s["label"],
                            "surpriseScore": s["score"],
                        }
                    except Exception:
                        return None

                with ThreadPoolExecutor(max_workers=8) as pool:
                    scanned = [item for item in pool.map(scan_one, candidates) if item]

                confident = sorted(scanned, key=lambda x: x["lead"], reverse=True)[:6]
                surprises = sorted(scanned, key=lambda x: x["surpriseRisk"], reverse=True)[:6]
                goals = sorted(scanned, key=lambda x: (x["totalPoints"] or 0, x["over25"], x["totalXg"]), reverse=True)[:6]

                # Günün En İyi 10 Maçı: yüksek model güveni + düşük sürpriz riski dengesi
                def clarity_score(item):
                    pre_bonus = 4.0 if item.get("status") == "pre" else 0.0
                    return round((item["lead"] * 0.65) + ((100 - item["surpriseRisk"]) * 0.35) + pre_bonus, 1)

                top10 = []
                for item in sorted(scanned, key=clarity_score, reverse=True)[:10]:
                    entry = dict(item)
                    entry["clarity"] = clarity_score(item)
                    if entry["lead"] >= 65 and entry["surpriseRisk"] <= 38:
                        entry["tag"] = "En Net Seçim"
                    elif entry["lead"] >= 58:
                        entry["tag"] = "Yüksek Güven"
                    elif entry["sport"] == "soccer" and entry["over25"] >= 60:
                        entry["tag"] = "Gollü Aday"
                    elif entry["sport"] == "basketball" and abs(entry.get("spread") or 0) >= 6:
                        entry["tag"] = "Net Fark"
                    else:
                        entry["tag"] = "Dengeli Seçim"
                    top10.append(entry)

                all_surprises = sorted(scanned, key=lambda x: x["surpriseRisk"], reverse=True)[:50]

                self._json({
                    "date": day.isoformat(),
                    "scanned": len(scanned),
                    "totalMatches": len(rows),
                    "top10": top10,
                    "top3": top10[:3],
                    "confident": confident,
                    "surprises": surprises,
                    "allSurprises": all_surprises,
                    "goals": goals,
                })
                return
            if parsed.path == "/api/network":
                ip = local_lan_ip()
                port = self.server.server_address[1]
                self._json({
                    "ip": ip,
                    "port": port,
                    "url": f"http://{ip}:{port}",
                })
                return
            if parsed.path == "/api/leagues":
                sport = query.get("sport", ["soccer"])[0]
                pop = POPULAR_BASKETBALL if sport == "basketball" else POPULAR
                self._json({"leagues": leagues(refresh=refresh, sport=sport), "popular": pop, "sport": sport})
                return
            if parsed.path == "/api/matches":
                league = query.get("league", ["tur.1"])[0]
                day = read_day(query.get("date", [""])[0])
                if league in ("popular", "popular_basketball"):
                    def one(slug):
                        try:
                            return matches(slug, day, refresh=refresh)
                        except EspnError:
                            return []

                    with ThreadPoolExecutor(max_workers=8) as pool:
                        groups = pool.map(one, POPULAR_BASKETBALL if league == "popular_basketball" else POPULAR)
                    rows = [item for group in groups for item in group]
                    rows.sort(key=lambda item: item.get("kickoff") or "")
                else:
                    rows = matches(league, day, refresh=refresh)
                self._json({"date": day.isoformat(), "matches": rows})
                return
            if parsed.path == "/api/analyze":
                league = query.get("league", [""])[0]
                event_id = query.get("event", [""])[0]
                if not league or not event_id:
                    self._json({"error": "Lig ve maç numarası gerekli"}, 400)
                    return
                weights = {}
                for key, qname in (("form", "w_form"), ("table", "w_table"), ("home", "w_home"), ("injury", "w_injury"), ("weather", "w_weather")):
                    raw_val = query.get(qname, [""])[0]
                    if raw_val != "":
                        try:
                            weights[key] = float(raw_val)
                        except ValueError:
                            pass
                self._json(analyze(league, event_id, refresh=refresh, weights=weights or None))
                return
            if parsed.path == "/api/refresh":
                clear_cache()
                self._json({"ok": True})
                return
            self._file(parsed.path)
        except EspnError as exc:
            self._json({"error": str(exc)}, 502)
        except Exception as exc:
            self._json({"error": f"Analiz tamamlanamadı: {exc}"}, 500)

    def _file(self, path):
        relative = "index.html" if path in ("", "/") else path.lstrip("/")
        root_resolved = ROOT.resolve()
        target = (root_resolved / relative).resolve()
        if not str(target).startswith(str(root_resolved)) or not target.is_file():
            self._send(404, "Bulunamadı", "text/plain; charset=utf-8")
            return
        kind = {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".js": "text/javascript; charset=utf-8",
            ".svg": "image/svg+xml",
            ".png": "image/png",
            ".ico": "image/x-icon",
        }.get(target.suffix, "application/octet-stream")
        self._send(200, target.read_bytes(), kind)


class ReusableThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


def serve(port):
    server = ReusableThreadingHTTPServer(("0.0.0.0", port), Handler)
    try:
        server.serve_forever()
    finally:
        server.server_close()
