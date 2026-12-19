import json
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

from macanaliz.cache import get as cache_get
from macanaliz.cache import put as cache_put

SITE = "https://site.api.espn.com/apis/site/v2"
IST = timezone(timedelta(hours=3))

NAMES = {
    "tur.1": "Süper Lig",
    "eng.1": "Premier League",
    "eng.2": "Championship",
    "eng.3": "League One",
    "eng.4": "League Two",
    "eng.5": "National League",
    "eng.fa": "FA Cup",
    "eng.league_cup": "EFL Cup",
    "esp.1": "La Liga",
    "esp.2": "La Liga 2",
    "ger.1": "Bundesliga",
    "ger.2": "2. Bundesliga",
    "ita.1": "Serie A",
    "ita.2": "Serie B",
    "fra.1": "Ligue 1",
    "fra.2": "Ligue 2",
    "ned.1": "Eredivisie",
    "por.1": "Primeira Liga",
    "bel.1": "Belçika Pro Lig",
    "sco.1": "İskoçya Premiership",
    "usa.1": "MLS",
    "mex.1": "Liga MX",
    "bra.1": "Brezilya Serie A",
    "arg.1": "Arjantin Liga Profesional",
    "ksa.1": "Suudi Pro Lig",
    "jpn.1": "J1 League",
    "aus.1": "A-League",
    "gre.1": "Yunanistan Süper Lig",
    "aut.1": "Avusturya Bundesliga",
    "sui.1": "İsviçre Süper Lig",
    "den.1": "Danimarka Süper Lig",
    "nor.1": "Eliteserien",
    "swe.1": "Allsvenskan",
    "rus.1": "Rusya Premier Lig",
    "chn.1": "Çin Süper Ligi",
    "ind.1": "Hindistan Süper Lig",
    "rsa.1": "Güney Afrika Premiership",
    "uefa.champions": "Şampiyonlar Ligi",
    "uefa.europa": "Avrupa Ligi",
    "uefa.europa.conf": "Konferans Ligi",
    "uefa.super_cup": "UEFA Süper Kupa",
    "conmebol.libertadores": "Libertadores",
    "conmebol.sudamericana": "Sudamericana",
    "caf.champions": "CAF Şampiyonlar Ligi",
    "afc.champions": "AFC Şampiyonlar Ligi",
    "fifa.cwc": "FIFA Kulüpler Dünya Kupası",
}

POPULAR = [
    "tur.1",
    "eng.1",
    "esp.1",
    "ger.1",
    "ita.1",
    "fra.1",
    "uefa.champions",
    "uefa.europa",
    "uefa.europa.conf",
    "ned.1",
    "por.1",
    "bel.1",
    "sco.1",
    "ksa.1",
    "usa.1",
    "bra.1",
    "arg.1",
    "mex.1",
    "eng.2",
    "ger.2",
    "ita.2",
    "fra.2",
    "esp.2",
    "jpn.1",
    "gre.1",
]



BASKETBALL_NAMES = {
    "nba": "NBA",
    "wnba": "WNBA",
    "mens-college-basketball": "NCAA Erkekler",
    "womens-college-basketball": "NCAA Kadınlar",
}

POPULAR_BASKETBALL = [
    "nba",
    "mens-college-basketball",
    "wnba",
    "womens-college-basketball",
]


def is_basketball(slug):
    return slug in BASKETBALL_NAMES


def sport_of(slug):
    return "basketball" if is_basketball(slug) else "soccer"


class EspnError(Exception):
    pass


def _get(url, ttl=300, refresh=False):
    if not refresh:
        hit = cache_get(url, ttl)
        if hit is not None:
            return hit
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "MacAnaliz/1.0", "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as response:
            data = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raise EspnError(f"Veri kaynağı {exc.code} döndü") from exc
    except Exception as exc:
        raise EspnError(f"Veri alınamadı: {exc}") from exc
    cache_put(url, data)
    return data


def display_name(slug, fallback):
    return BASKETBALL_NAMES.get(slug) or NAMES.get(slug, fallback or slug)


def leagues(refresh=False, sport="soccer"):
    if sport == "basketball":
        return [
            {"slug": slug, "name": BASKETBALL_NAMES[slug], "original": BASKETBALL_NAMES[slug], "popular": True, "sport": "basketball"}
            for slug in POPULAR_BASKETBALL
        ]
    data = _get(f"{SITE}/leagues/dropdown?sport=soccer", ttl=6 * 3600, refresh=refresh)
    rows = []
    for league in data.get("leagues") or []:
        slug = league.get("slug")
        if not slug:
            continue
        rows.append(
            {
                "slug": slug,
                "name": display_name(slug, league.get("name") or slug),
                "original": league.get("name") or slug,
                "popular": slug in POPULAR,
            }
        )
    rank = {slug: index for index, slug in enumerate(POPULAR)}
    rows.sort(key=lambda row: (0 if row["popular"] else 1, rank.get(row["slug"], 999), row["name"]))
    return rows


def istanbul(iso):
    if not iso:
        return None
    text = iso.replace("Z", "+00:00")
    moment = datetime.fromisoformat(text)
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(IST)


def _logo(team):
    logos = team.get("logos") or []
    if logos and isinstance(logos[0], dict):
        return logos[0].get("href")
    return team.get("logo")


def _score_text(value):
    if value is None or value == "":
        return None
    if isinstance(value, dict):
        val = value.get("displayValue")
        if val is None:
            val = value.get("value")
        return None if val is None else str(val)
    return str(value)


def _side(competitor):
    team = competitor.get("team") or {}
    record = {}
    for item in competitor.get("records") or competitor.get("record") or []:
        if not isinstance(item, dict):
            continue
        kind = item.get("type") or item.get("name") or "total"
        record[kind] = item.get("summary") or item.get("displayValue")
    return {
        "id": str(team.get("id") or ""),
        "name": team.get("displayName") or team.get("name") or "Takım",
        "short": team.get("abbreviation") or team.get("shortDisplayName") or "",
        "logo": _logo(team),
        "form": competitor.get("form") or "",
        "score": _score_text(competitor.get("score")),
        "record": record.get("total") or "",
        "points": record.get("points") or "",
    }


def _event(league, league_name, event):
    competitions = event.get("competitions") or [{}]
    competition = competitions[0]
    status = (competition.get("status") or event.get("status") or {}).get("type") or {}
    venue = competition.get("venue") or event.get("venue") or {}
    address = venue.get("address") or {}
    home = away = None
    for competitor in competition.get("competitors") or []:
        side = _side(competitor)
        if competitor.get("homeAway") == "home":
            home = side
        else:
            away = side
    kick = istanbul(event.get("date"))
    return {
        "id": str(event.get("id")),
        "sport": sport_of(league),
        "league": league,
        "leagueName": league_name,
        "name": event.get("name") or "",
        "kickoff": event.get("date"),
        "when": kick.strftime("%d.%m.%Y %H:%M") if kick else "",
        "day": kick.date().isoformat() if kick else "",
        "clock": kick.strftime("%H:%M") if kick else "",
        "status": status.get("state") or "pre",
        "statusText": (
            f"{status.get('shortDetail') or status.get('description') or 'Canlı'} • {home['score']}-{away['score']}"
            if (status.get("state") == "in" and home and away and home.get("score") is not None and away.get("score") is not None)
            else (status.get("shortDetail") or status.get("description") or "")
        ),
        "completed": bool(status.get("completed")),
        "venue": venue.get("fullName") or "",
        "city": address.get("city") or "",
        "country": address.get("country") or "",
        "home": home,
        "away": away,
    }


def scoreboard(league, day, refresh=False):
    stamp = day.strftime("%Y%m%d")
    url = f"{SITE}/sports/{sport_of(league)}/{league}/scoreboard?dates={stamp}"
    try:
        data = _get(url, ttl=45, refresh=refresh)
    except EspnError:
        return []
    name = display_name(league, ((data.get("leagues") or [{}])[0].get("name")))
    return [_event(league, name, event) for event in data.get("events") or []]




def scoreboard_range(league, start_day, end_day, refresh=False):
    """Tek HTTP isteğiyle belirli tarih aralığındaki (start_day..end_day) tüm maçları çeker."""
    s1 = (start_day - timedelta(days=1)).strftime("%Y%m%d")
    s2 = (end_day + timedelta(days=1)).strftime("%Y%m%d")
    url = f"{SITE}/sports/{sport_of(league)}/{league}/scoreboard?dates={s1}-{s2}"
    try:
        data = _get(url, ttl=120, refresh=refresh)
    except EspnError:
        return []
    name = display_name(league, ((data.get("leagues") or [{}])[0].get("name")))
    return [_event(league, name, event) for event in data.get("events") or []]


def matches(league, day, refresh=False):
    """İstanbul takvim günü. Gece maçları UTC gününe taşındığı için komşu günler de bakılır."""
    wanted = day.isoformat()
    found = {}
    days = [day + timedelta(days=shift) for shift in (-1, 0, 1)]
    with ThreadPoolExecutor(max_workers=3) as pool:
        boards = pool.map(lambda item: scoreboard(league, item, refresh=refresh), days)
    for board in boards:
        for event in board:
            if event["day"] == wanted and event.get("home") and event.get("away"):
                found[event["id"]] = event
    rows = list(found.values())
    rows.sort(key=lambda item: item.get("kickoff") or "")
    return rows


def summary(league, event_id, refresh=False):
    url = f"{SITE}/sports/{sport_of(league)}/{league}/summary?event={event_id}"
    return _get(url, ttl=45, refresh=refresh)


def roster(league, team_id, refresh=False):
    if not team_id:
        return {}
    url = f"{SITE}/sports/{sport_of(league)}/{league}/teams/{team_id}/roster"
    try:
        return _get(url, ttl=600, refresh=refresh)
    except EspnError:
        return {}


def standings(league, refresh=False):
    if not league or league == "popular":
        return {"league": league, "name": "Popüler Ligler", "groups": []}
    url = f"https://site.api.espn.com/apis/v2/sports/{sport_of(league)}/{league}/standings"
    try:
        data = _get(url, ttl=600, refresh=refresh)
    except EspnError:
        return {"league": league, "name": display_name(league, league), "groups": []}

    def stat_map(stats):
        out = {}
        for s in stats or []:
            key = (s.get("abbreviation") or s.get("name") or "").upper()
            out[key] = s.get("displayValue")
        return out

    groups = []
    children = data.get("children") or []
    if not children and data.get("standings"):
        children = [{"name": data.get("name") or display_name(league, league), "standings": data.get("standings")}]

    for child in children:
        entries = ((child.get("standings") or {}).get("entries")) or []
        rows = []
        for idx, entry in enumerate(entries, start=1):
            team = entry.get("team") or {}
            st = stat_map(entry.get("stats"))
            rows.append({
                "rank": st.get("R") or str(idx),
                "team": team.get("displayName") or team.get("name") or "Takım",
                "short": team.get("abbreviation") or "",
                "logo": _logo(team),
                "played": st.get("GP") or "0",
                "won": st.get("W") or "0",
                "drawn": st.get("D") or "0",
                "lost": st.get("L") or "0",
                "gf": st.get("F") or st.get("GF") or "0",
                "ga": st.get("A") or st.get("GA") or "0",
                "gd": st.get("GD") or "0",
                "points": st.get("P") or st.get("PTS") or "0",
            })
        if rows:
            def _num(v):
                try:
                    return int(float(str(v).replace("+", "")))
                except (TypeError, ValueError):
                    return 0

            tot_played = sum(_num(r["played"]) for r in rows)
            tot_gf = sum(_num(r["gf"]) for r in rows)
            matches_est = tot_played / 2.0 if tot_played else 0
            avg_goals = round(tot_gf / matches_est, 2) if matches_est else 0.0
            top_attack = max(rows, key=lambda r: _num(r["gf"]))
            best_def = min(rows, key=lambda r: (_num(r["ga"]), -_num(r["played"])))
            leader = rows[0]
            dna = {
                "avgGoals": avg_goals,
                "leader": f"{leader['team']} ({leader['points']} P)",
                "topAttack": f"{top_attack['team']} ({top_attack['gf']} Gol)",
                "bestDefense": f"{best_def['team']} ({best_def['ga']} YG)",
            }
            groups.append({"name": child.get("name") or display_name(league, league), "rows": rows, "dna": dna})

    return {
        "league": league,
        "name": display_name(league, data.get("name") or league),
        "groups": groups,
    }


def event_score(league, event_id, refresh=True):
    """Maçın bitip bitmediğini ve güncel skorunu döndürür."""
    try:
        data = summary(league, event_id, refresh=refresh)
    except EspnError:
        return None
    header = data.get("header") or {}
    comp = (header.get("competitions") or [{}])[0]
    status = (comp.get("status") or {}).get("type") or {}
    if not status.get("completed"):
        return {"completed": False}
    home_sc = away_sc = None
    for side in comp.get("competitors") or []:
        sc = _score_text(side.get("score"))
        if side.get("homeAway") == "home":
            home_sc = sc
        else:
            away_sc = sc
    if home_sc is None or away_sc is None:
        return {"completed": False}
    return {"completed": True, "home": home_sc, "away": away_sc}


def team_profile(league, team_id, refresh=False):
    """Takımın sezon özeti, ev/deplasman performansı ve son maçlarını döndürür."""
    if not league or not team_id:
        raise EspnError("Lig ve takım numarası gerekli")

    info_url = f"{SITE}/sports/{sport_of(league)}/{league}/teams/{team_id}"
    sched_url = f"{SITE}/sports/{sport_of(league)}/{league}/teams/{team_id}/schedule"

    def fetch_safe(url, ttl):
        try:
            return _get(url, ttl=ttl, refresh=refresh)
        except EspnError:
            return {}

    with ThreadPoolExecutor(max_workers=2) as pool:
        f_info = pool.submit(fetch_safe, info_url, 600)
        f_sched = pool.submit(fetch_safe, sched_url, 300)
        info_data = f_info.result()
        sched_data = f_sched.result()

    team = info_data.get("team") or {}
    name = team.get("displayName") or team.get("name") or "Takım"
    short = team.get("abbreviation") or ""
    logo = _logo(team)
    location = team.get("location") or ""
    standing_summary = team.get("standingSummary") or ""

    record_summary = ""
    for rec in ((team.get("record") or {}).get("items")) or []:
        if rec.get("type") == "total" or not record_summary:
            record_summary = rec.get("summary") or ""

    # Parse completed games from schedule
    games = []
    for ev in sched_data.get("events") or []:
        comp = (ev.get("competitions") or [{}])[0]
        status = (comp.get("status") or {}).get("type") or {}
        if not status.get("completed"):
            continue
        me = opp = None
        for side in comp.get("competitors") or []:
            tid = str(((side.get("team") or {}).get("id")) or "")
            if tid == str(team_id):
                me = side
            else:
                opp = side
        if not me or not opp:
            continue
        my_sc = _score_text(me.get("score"))
        opp_sc = _score_text(opp.get("score"))
        try:
            ms = int(float(my_sc))
            os_ = int(float(opp_sc))
        except (TypeError, ValueError):
            continue
        res = "W" if ms > os_ else "L" if ms < os_ else "D"
        where = "ev" if me.get("homeAway") == "home" else "deplasman"
        kick = istanbul(ev.get("date"))
        opp_team = opp.get("team") or {}
        games.append({
            "date": ev.get("date") or "",
            "day": kick.strftime("%d.%m") if kick else "",
            "opponent": opp_team.get("displayName") or opp_team.get("shortDisplayName") or "Rakip",
            "where": where,
            "scored": ms,
            "conceded": os_,
            "result": res,
            "score": f"{ms}-{os_}",
        })

    games.sort(key=lambda g: g["date"])

    def summarize(subset):
        n = len(subset)
        if not n:
            return {"played": 0, "won": 0, "drawn": 0, "lost": 0, "gf": 0, "ga": 0, "ppg": 0.0, "avgGf": 0.0, "avgGa": 0.0, "cleanSheets": 0}
        w = sum(1 for g in subset if g["result"] == "W")
        d = sum(1 for g in subset if g["result"] == "D")
        l = sum(1 for g in subset if g["result"] == "L")
        gf = sum(g["scored"] for g in subset)
        ga = sum(g["conceded"] for g in subset)
        cs = sum(1 for g in subset if g["conceded"] == 0)
        return {
            "played": n,
            "won": w,
            "drawn": d,
            "lost": l,
            "gf": gf,
            "ga": ga,
            "ppg": round((w * 3 + d) / n, 2),
            "avgGf": round(gf / n, 2),
            "avgGa": round(ga / n, 2),
            "cleanSheets": cs,
        }

    home_games = [g for g in games if g["where"] == "ev"]
    away_games = [g for g in games if g["where"] == "deplasman"]

    return {
        "id": str(team_id),
        "league": league,
        "leagueName": display_name(league, league),
        "name": name,
        "short": short,
        "logo": logo,
        "location": location if isinstance(location, str) else "",
        "standingSummary": standing_summary,
        "recordSummary": record_summary,
        "overall": summarize(games),
        "home": summarize(home_games),
        "away": summarize(away_games),
        "recent": games[-10:],
    }
