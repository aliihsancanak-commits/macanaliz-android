import math
import random
import re
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

from macanaliz import espn, weather
from macanaliz import history as pred_history

DERBIES = [
    ("galatasaray", "fenerbahce"),
    ("galatasaray", "besiktas"),
    ("fenerbahce", "besiktas"),
    ("fenerbahce", "trabzonspor"),
    ("galatasaray", "trabzonspor"),
    ("besiktas", "trabzonspor"),
    ("real madrid", "barcelona"),
    ("atletico", "real madrid"),
    ("barcelona", "espanyol"),
    ("inter", "milan"),
    ("juventus", "inter"),
    ("juventus", "milan"),
    ("roma", "lazio"),
    ("liverpool", "everton"),
    ("liverpool", "manchester united"),
    ("manchester city", "manchester united"),
    ("arsenal", "tottenham"),
    ("chelsea", "tottenham"),
    ("arsenal", "chelsea"),
    ("bayern", "dortmund"),
    ("marseille", "lyon"),
    ("celtic", "rangers"),
    ("boca", "river"),
    ("olympiacos", "panathinaikos"),
    ("ajax", "feyenoord"),
    ("benfica", "porto"),
    ("porto", "sporting"),
]

BAD_NEWS = (
    "injur", "sakat", "suspend", "ceza", "banned", "ruled out", "out for",
    "doubt", "kadro dışı", "kadro disi", "sack", "kovul", "istifa", "kriz",
    "missing", "hamstring", "yırtık", "yirtik", "kırık", "kirik",
)
GOOD_NEWS = (
    "return", "geri dön", "geri don", "fit again", "imza", "signed", "formda",
    "hat-trick", "hat trick", "galibiyet", "victory", "unbeaten",
)


def fold(text):
    text = unicodedata.normalize("NFKD", text or "")
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = text.replace("ı", "i").replace("İ", "i").lower()
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def has_word(name, token):
    return re.search(rf"(^| ){re.escape(token)}( |$)", fold(name)) is not None


def _score_text(value):
    if value is None or value == "":
        return None
    if isinstance(value, dict):
        val = value.get("displayValue")
        if val is None:
            val = value.get("value")
        return None if val is None else str(val)
    return str(value)


def parse_number(value):
    if value is None:
        return None
    text = str(value).strip().replace(",", ".")
    text = text.replace("+", "")
    try:
        return float(text)
    except ValueError:
        return None


def stats_of(entry):
    found = {}
    for stat in entry.get("stats") or []:
        key = (stat.get("abbreviation") or stat.get("name") or "").upper()
        found[key] = stat.get("displayValue")
        if stat.get("value") is not None:
            found[key + "_N"] = stat.get("value")
    return found


def standings_table(summary):
    groups = ((summary.get("standings") or {}).get("groups")) or []
    rows = []
    for group in groups:
        entries = ((group.get("standings") or {}).get("entries")) or []
        for index, entry in enumerate(entries, start=1):
            stats = stats_of(entry)
            rank = parse_number(stats.get("R")) or index
            rows.append(
                {
                    "id": str(entry.get("id") or ""),
                    "name": entry.get("team") if isinstance(entry.get("team"), str) else "",
                    "rank": int(rank),
                    "played": parse_number(stats.get("GP")),
                    "won": parse_number(stats.get("W")),
                    "drawn": parse_number(stats.get("D")),
                    "lost": parse_number(stats.get("L")),
                    "points": parse_number(stats.get("P")),
                    "gd": parse_number(stats.get("GD")),
                    "size": len(entries),
                }
            )
    return rows


def find_row(rows, team_id, team_name):
    for row in rows:
        if team_id and row["id"] == str(team_id):
            return row
    target = fold(team_name)
    for row in rows:
        if fold(row["name"]) == target:
            return row
    return None


def recent_games(summary, team_id):
    games = []
    for block in summary.get("lastFiveGames") or []:
        team = block.get("team") or {}
        if str(team.get("id") or "") != str(team_id):
            continue
        for event in block.get("events") or []:
            when = event.get("gameDate")
            try:
                moment = datetime.fromisoformat(when.replace("Z", "+00:00"))
            except (TypeError, ValueError, AttributeError):
                moment = None
            result = (event.get("gameResult") or "").upper()[:1]
            opponent = (event.get("opponent") or {}).get("displayName") or ""
            is_away = event.get("atVs") == "@"
            try:
                scored = int(event.get("awayTeamScore" if is_away else "homeTeamScore") or 0)
                conceded = int(event.get("homeTeamScore" if is_away else "awayTeamScore") or 0)
            except (TypeError, ValueError):
                scored, conceded = 0, 0
            games.append(
                {
                    "date": when,
                    "moment": moment,
                    "result": result if result in ("W", "D", "L") else "",
                    "opponent": opponent,
                    "opponentId": str((event.get("opponent") or {}).get("id") or ""),
                    "where": "deplasman" if is_away else "ev",
                    "score": event.get("score") or f"{scored}-{conceded}",
                    "scored": scored,
                    "conceded": conceded,
                }
            )
    games.sort(key=lambda item: item["date"] or "")
    return games[-5:]


def record_from_header(side):
    summary = ""
    points = None
    for item in side.get("record") or []:
        if item.get("type") == "total":
            summary = item.get("summary") or item.get("displayValue") or ""
        if item.get("type") == "points":
            points = parse_number(item.get("summary") or item.get("displayValue"))
    parts = [parse_number(piece) for piece in summary.split("-")]
    won = drawn = lost = None
    if len(parts) == 3 and all(part is not None for part in parts):
        won, drawn, lost = parts
        if points is not None and won * 3 + drawn != points and won * 3 + lost == points:
            drawn, lost = lost, drawn
    return {"won": won, "drawn": drawn, "lost": lost, "points": points, "text": summary}


def injuries_of(roster):
    found = []
    for player in roster.get("athletes") or []:
        status = player.get("status") or {}
        state = (status.get("name") or status.get("type") or "Active").strip()
        items = player.get("injuries") or []
        if not items and state.lower() in ("", "active"):
            continue
        details = []
        for item in items:
            if isinstance(item, dict):
                bit = item.get("longComment") or item.get("shortComment") or item.get("details") or item.get("status") or ""
                if bit:
                    details.append(str(bit))
            elif item:
                details.append(str(item))
        position = player.get("position") or {}
        found.append(
            {
                "name": player.get("displayName") or "Oyuncu",
                "position": position.get("abbreviation") if isinstance(position, dict) else "",
                "status": state or "Şüpheli",
                "detail": " ".join(details),
            }
        )
    return found


def place_of(roster):
    team = roster.get("team") or {}
    location = team.get("location")
    if isinstance(location, dict):
        return location.get("city") or location.get("state") or ""
    return location or ""


def news_items(summary, home_name, away_name):
    articles = ((summary.get("news") or {}).get("articles")) or []
    home_key, away_key = fold(home_name), fold(away_name)
    rows = []
    for article in articles[:12]:
        title = article.get("headline") or article.get("title") or ""
        body = article.get("description") or ""
        blob = fold(f"{title} {body}")
        if home_key[:12] not in blob and away_key[:12] not in blob and fold(home_name.split()[0]) not in blob:
            if away_name and fold(away_name.split()[0]) not in blob:
                continue
        tone = "neutral"
        low = f"{title} {body}".lower()
        if any(word in low for word in BAD_NEWS):
            tone = "bad"
        elif any(word in low for word in GOOD_NEWS):
            tone = "good"
        rows.append({"title": title, "tone": tone})
    return rows[:5]


def form_points(games):
    table = {"W": 3, "D": 1, "L": 0}
    return sum(table.get(game["result"], 0) for game in games)


def weighted_form(games, target_where=None):
    """Son maçlara güncellik (yeni maç daha ağırlıklı) ve saha (ev/deplasman) ağırlığı verir."""
    if not games:
        return None
    table = {"W": 3.0, "D": 1.0, "L": 0.0}
    total_w = 0.0
    total_pts = 0.0
    n = len(games)
    for idx, game in enumerate(games):
        recency_w = 0.8 + (idx / max(n - 1, 1)) * 0.4  # 0.8 -> 1.2
        venue_w = 1.3 if (target_where and game.get("where") == target_where) else 0.9
        w = recency_w * venue_w
        total_w += w
        total_pts += table.get(game.get("result"), 0.0) * w
    return total_pts / total_w if total_w else None


def strength(row, games, header, target_where=None, w_table=1.0, w_form=1.0):
    played = None
    points = None
    gd = None
    if row:
        played = row.get("played")
        points = row.get("points")
        gd = row.get("gd")
    if played is None and header["won"] is not None:
        played = header["won"] + header["drawn"] + header["lost"]
        points = header["points"]
    ppg = (points / played) if played else 1.0
    gdpg = (gd / played) if played and gd is not None else 0.0
    w_form = weighted_form(games, target_where=target_where)
    form = w_form if w_form is not None else ppg
    return ((ppg + gdpg) * w_table) + (form * w_form), {
        "played": played,
        "points": points,
        "gd": gd,
        "ppg": ppg,
        "form": form,
    }


def probabilities(diff):
    draw = 0.28 * math.exp(-0.09 * abs(diff))
    home_share = 1 / (1 + math.exp(-0.42 * diff))
    home = (1 - draw) * home_share
    away = (1 - draw) * (1 - home_share)
    return home, draw, away


def percent(home, draw, away):
    raw = [home, draw, away]
    values = [round(item * 100, 1) for item in raw]
    drift = round(100 - sum(values), 1)
    index = max(range(3), key=lambda i: raw[i])
    values[index] = round(values[index] + drift, 1)
    return values


def bump_draw(home, draw, away, factor):
    draw *= factor
    total = home + draw + away
    return home / total, draw / total, away / total


def expected_goals(home_games, away_games):
    def split(games, target_where):
        if not games:
            return 1.25, 1.15
        n = len(games)
        w_sum = 0.0
        scored_sum = 0.0
        conceded_sum = 0.0
        for idx, g in enumerate(games):
            recency_w = 0.8 + (idx / max(n - 1, 1)) * 0.4
            venue_w = 1.35 if g.get("where") == target_where else 0.85
            w = recency_w * venue_w
            w_sum += w
            scored_sum += g["scored"] * w
            conceded_sum += g["conceded"] * w
        return scored_sum / w_sum, conceded_sum / w_sum

    home_for, home_against = split(home_games, "ev")
    away_for, away_against = split(away_games, "deplasman")
    home_xg = ((home_for + away_against) / 2) * 1.08
    away_xg = ((away_for + home_against) / 2) * 0.92
    return max(home_xg, 0.2), max(away_xg, 0.2)


def scoreline(home_xg, away_xg, pick, rain_cut):
    scale = 0.9 if rain_cut else 1
    home_xg *= scale
    away_xg *= scale
    home = int(round(home_xg))
    away = int(round(away_xg))
    if pick == "1" and home <= away:
        home = away + 1
    elif pick == "2" and away <= home:
        away = home + 1
    elif pick == "X":
        level = int(round((home_xg + away_xg) / 2))
        home = away = max(0, min(level, 3))
    return home, away, round(home_xg, 2), round(away_xg, 2)


def goal_markets(home_xg, away_xg):
    def poisson(lam, k):
        return (math.exp(-lam) * (lam ** k)) / math.factorial(k)

    over15 = 0.0
    over25 = 0.0
    over35 = 0.0
    btts = 0.0
    for h in range(9):
        ph = poisson(home_xg, h)
        for a in range(9):
            p = ph * poisson(away_xg, a)
            total = h + a
            if total >= 2:
                over15 += p
            if total >= 3:
                over25 += p
            if total >= 4:
                over35 += p
            if h >= 1 and a >= 1:
                btts += p
    # İlk yarı (%44) ve ikinci yarı (%56) gol dağılımı
    h1_xg = home_xg * 0.44
    a1_xg = away_xg * 0.44
    h2_xg = home_xg * 0.56
    a2_xg = away_xg * 0.56

    ht_over05 = 1.0 - math.exp(-(h1_xg + a1_xg))
    ht_btts = (1.0 - math.exp(-h1_xg)) * (1.0 - math.exp(-a1_xg))
    sh_btts = (1.0 - math.exp(-h2_xg)) * (1.0 - math.exp(-a2_xg))
    both_halves_btts = ht_btts * sh_btts

    return {
        "over15": round(over15 * 100, 1),
        "over25": round(over25 * 100, 1),
        "over35": round(over35 * 100, 1),
        "btts": round(btts * 100, 1),
        "htOver05": round(ht_over05 * 100, 1),
        "htBtts": round(ht_btts * 100, 1),
        "shBtts": round(sh_btts * 100, 1),
        "bothHalvesBtts": round(both_halves_btts * 100, 1),
    }


def score_matrix(home_xg, away_xg, max_goals=4):
    """Poisson dağılımıyla 0-0'dan 4-4'e skor olasılık matrisi ve en olası 5 skoru üretir."""
    def poisson(lam, k):
        return (math.exp(-lam) * (lam ** k)) / math.factorial(k)

    rows = []
    flat = []
    for h in range(max_goals + 1):
        ph = poisson(home_xg, h)
        row = []
        for a in range(max_goals + 1):
            p = round(ph * poisson(away_xg, a) * 100, 1)
            row.append(p)
            flat.append({"score": f"{h}-{a}", "home": h, "away": a, "prob": p})
        rows.append(row)
    flat.sort(key=lambda x: x["prob"], reverse=True)
    return {"maxGoals": max_goals, "grid": rows, "top5": flat[:5]}


def monte_carlo(home_xg, away_xg, runs=10000):
    """Maçı 10.000 kez simüle ederek detaylı senaryo olasılıklarını hesaplar."""
    def build_cdf(lam, cap=9):
        cdf = []
        acc = 0.0
        for k in range(cap):
            acc += (math.exp(-lam) * (lam ** k)) / math.factorial(k)
            cdf.append(acc)
        cdf.append(1.0)
        return cdf

    def sample(cdf, u):
        for k, lim in enumerate(cdf):
            if u <= lim:
                return k
        return len(cdf) - 1

    # İlk yarı (%44) ve ikinci yarı (%56) ayrı simüle edilir
    h1_cdf = build_cdf(home_xg * 0.44, 6)
    h2_cdf = build_cdf(home_xg * 0.56, 6)
    a1_cdf = build_cdf(away_xg * 0.44, 6)
    a2_cdf = build_cdf(away_xg * 0.56, 6)

    seed_val = int(round(home_xg * 1000)) * 10000 + int(round(away_xg * 1000))
    rng = random.Random(seed_val)
    rand = rng.random

    h_win = draw = a_win = 0
    h_2plus = a_2plus = zero_zero = 0
    h_cs = a_cs = both_halves = four_plus = 0
    htft_counts = {
        "1/1": 0, "X/1": 0, "2/1": 0,
        "1/X": 0, "X/X": 0, "2/X": 0,
        "1/2": 0, "X/2": 0, "2/2": 0,
    }

    for _ in range(runs):
        h1 = sample(h1_cdf, rand())
        h2 = sample(h2_cdf, rand())
        a1 = sample(a1_cdf, rand())
        a2 = sample(a2_cdf, rand())
        h = h1 + h2
        a = a1 + a2
        ht_r = "1" if h1 > a1 else "2" if a1 > h1 else "X"
        if h > a:
            ft_r = "1"
            h_win += 1
            if h - a >= 2:
                h_2plus += 1
        elif a > h:
            ft_r = "2"
            a_win += 1
            if a - h >= 2:
                a_2plus += 1
        else:
            ft_r = "X"
            draw += 1
            if h == 0:
                zero_zero += 1
        htft_counts[f"{ht_r}/{ft_r}"] += 1
        if a == 0:
            h_cs += 1
        if h == 0:
            a_cs += 1
        if (h1 + a1 >= 1) and (h2 + a2 >= 1):
            both_halves += 1
        if h + a >= 4:
            four_plus += 1

    pct = lambda c: round(c * 100.0 / runs, 1)
    return {
        "runs": runs,
        "homeWin": pct(h_win),
        "draw": pct(draw),
        "awayWin": pct(a_win),
        "homeBy2Plus": pct(h_2plus),
        "awayBy2Plus": pct(a_2plus),
        "zeroZero": pct(zero_zero),
        "homeCleanSheet": pct(h_cs),
        "awayCleanSheet": pct(a_cs),
        "bothHalvesGoal": pct(both_halves),
        "fourPlusGoals": pct(four_plus),
        "htft": {k: pct(v) for k, v in htft_counts.items()},
        "htftTop3": sorted(
            [{"code": k, "prob": pct(v)} for k, v in htft_counts.items()],
            key=lambda x: x["prob"],
            reverse=True,
        )[:3],
    }


def match_boxscore(summary, home_id, away_id):
    """Canlı veya bitmiş maçtaki şut, isabetli şut, korner ve topla oynama verilerini okur."""
    teams = ((summary.get("boxscore") or {}).get("teams")) or []
    if not teams:
        return None
    out = {}
    for block in teams:
        tid = str(((block.get("team") or {}).get("id")) or "")
        side = "home" if tid == str(home_id) else "away" if tid == str(away_id) else None
        if not side:
            continue
        parsed = {}
        for st in block.get("statistics") or []:
            name = (st.get("name") or "").lower()
            val = st.get("displayValue")
            if name in ("possessionpct", "totalshots", "shotsontarget", "woncorners", "foulscommitted", "yellowcards", "redcards"):
                parsed[name] = val
        if parsed:
            out[side] = parsed
    return out if ("home" in out and "away" in out) else None


def lineup_info(summary, home_id, away_id):
    """Maç öncesi açıklanan ilk 11 ve diziliş bilgisini okur."""
    rosters = summary.get("rosters") or []
    if not rosters:
        return None
    info = {}
    for block in rosters:
        tid = str(((block.get("team") or {}).get("id")) or "")
        side = "home" if tid == str(home_id) else "away" if tid == str(away_id) else None
        if not side:
            continue
        formation = block.get("formation") or ""
        starters = [
            ((p.get("athlete") or {}).get("displayName") or "")
            for p in (block.get("roster") or [])
            if p.get("starter")
        ]
        if formation or starters:
            info[side] = {"formation": formation, "starters": starters[:11]}
    return info if info else None


def surprise_prediction(
    pick,
    home_pct,
    draw_pct,
    away_pct,
    home_xg,
    away_xg,
    home_name,
    away_name,
    home_row,
    away_row,
    size,
    home_games,
    away_games,
    home_players,
    away_players,
    kickoff,
    derby,
    heavy,
):
    """Favori dışındaki sürpriz senaryoları, risk puanını, tetikleyicileri ve tuzak maç uyarısını hesaplar."""
    reasons = []
    triggers = []
    risk = 18  # Taban sürpriz payı (futbol doğası)

    if pick == "1":
        fav_side = "home"
        fav_pct = home_pct
        fav_games, dog_games = home_games, away_games
        fav_players, dog_players = home_players, away_players
        dog_row = away_row
    elif pick == "2":
        fav_side = "away"
        fav_pct = away_pct
        fav_games, dog_games = away_games, home_games
        fav_players, dog_players = away_players, home_players
        dog_row = home_row
    else:
        fav_side = "draw"
        fav_pct = draw_pct
        if away_pct <= home_pct:
            fav_games, dog_games = home_games, away_games
            fav_players, dog_players = home_players, away_players
            dog_row = away_row
        else:
            fav_games, dog_games = away_games, home_games
            fav_players, dog_players = away_players, home_players
            dog_row = home_row

    if fav_pct < 48:
        risk += 18
        triggers.append({"label": "Dengeli Olasılık", "impact": 18})
        reasons.append("Olasılıklar birbirine çok yakın; maç her sonuca açık.")
    elif fav_pct < 58:
        risk += 10
        triggers.append({"label": "Kırılgan Favori", "impact": 10})
        reasons.append("Favorinin üstünlüğü ezici değil, denge bozulabilir.")

    if derby:
        risk += 18
        triggers.append({"label": "Derbi Atmosferi", "impact": 18})
        reasons.append("Derbi maçlarında kağıt üzerindeki favori sık sık puan kaybeder.")

    if heavy:
        risk += 14
        triggers.append({"label": "Ağır Hava / Zemin", "impact": 14})
        reasons.append("Ağır hava ve zemin şartları teknik üstünlüğü törpüleyip sürpriz payını artırır.")

    if fav_players and len(fav_players) > len(dog_players):
        diff_inj = len(fav_players) - len(dog_players)
        add = min(16, 5 + diff_inj * 3)
        risk += add
        triggers.append({"label": f"Favoride {len(fav_players)} Eksik", "impact": add})
        reasons.append(f"Favori tarafta {len(fav_players)} eksik/şüpheli oyuncu var.")
    elif len(fav_players) >= 3:
        risk += 8
        triggers.append({"label": "Kadro Eksikleri", "impact": 8})
        reasons.append(f"Favorinin kadrosunda {len(fav_players)} eksik bulunuyor.")

    if kickoff:
        fav_rest = rest_days(fav_games, kickoff)
        dog_rest = rest_days(dog_games, kickoff)
        fav_busy = games_within(fav_games, kickoff, 8)
        if fav_rest is not None and fav_rest < 3.5:
            risk += 12
            triggers.append({"label": "Yorgunluk / Rotasyon", "impact": 12})
            reasons.append("Favori kısa süre önce maç yaptı; rotasyon ve yorgunluk riski yüksek.")
        elif fav_busy >= 3:
            risk += 10
            triggers.append({"label": "Yoğun Fikstür", "impact": 10})
            reasons.append(f"Favori son 8 günde {fav_busy} maça çıktı, fikstür yoğun.")
        if fav_rest is not None and dog_rest is not None and dog_rest - fav_rest >= 3:
            risk += 6
            triggers.append({"label": "Dinlenme Avantajı", "impact": 6})
            reasons.append("Sürpriz adayı rakibine göre daha dinlenmiş çıkıyor.")

    if fav_games:
        fav_pts = form_points(fav_games)
        if fav_pts <= 5:
            risk += 12
            triggers.append({"label": "Favoride Form Düşüşü", "impact": 12})
            reasons.append(f"Favori son {len(fav_games)} maçta yalnızca {fav_pts} puan toplayabildi.")
    if dog_games:
        dog_pts = form_points(dog_games)
        dog_scored = sum(g["scored"] for g in dog_games)
        if dog_pts >= 9:
            risk += 12
            triggers.append({"label": "Formda Sürpriz Adayı", "impact": 12})
            reasons.append(f"Sürpriz adayı son {len(dog_games)} maçta {dog_pts} puanla formda.")
        elif dog_scored >= 7:
            risk += 7
            triggers.append({"label": "Skorer Sürpriz Adayı", "impact": 7})
            reasons.append(f"Sürpriz adayı son {len(dog_games)} maçta {dog_scored} gol bularak skor tehdidi gösterdi.")

    if fav_side == "away":
        risk += 8
        triggers.append({"label": "Ev Sahibi Direnci", "impact": 8})
        reasons.append("Sürpriz adayı kendi seyircisi önünde oynuyor.")

    if dog_row and size and dog_row["rank"] >= size - 3:
        risk += 6
        triggers.append({"label": "Düşme Hattı Baskısı", "impact": 6})
        reasons.append("Alt sıra baskısı sürpriz adayında ekstra direnç yaratabilir.")

    risk = max(10, min(95, int(round(risk))))
    if risk >= 65:
        level = "Yüksek"
    elif risk >= 42:
        level = "Orta"
    else:
        level = "Düşük"

    # Tuzak Maç Uyarısı: Kağıt üstünde net favori (>=56%) ama sürpriz riski yüksek (>=50)
    trap_alert = None
    if fav_pct >= 56 and risk >= 50:
        trap_alert = {
            "active": True,
            "text": f"Tuzak Maç Uyarısı: Favori %{fav_pct} olasılıkla önde görünse de sürpriz riski {risk}/100 seviyesinde!",
        }

    # 3 Kademeli Sürpriz Senaryosu (Kontrollü, Cesur, Bomba)
    lvl = max(0, min(2, int(round((home_xg + away_xg) / 2))))
    if pick == "1":
        safe_sc = {
            "tier": "Kontrollü Sürpriz",
            "pick": "X2",
            "label": f"{away_name} Yenilmez (X2)",
            "prob": round(draw_pct + away_pct, 1),
            "score": f"{lvl}-{lvl}",
        }
        sh = max(0, int(round(home_xg * 0.75)))
        sa = max(sh + 1, int(round(away_xg * 1.25)))
        bold_sc = {
            "tier": "Cesur Sürpriz",
            "pick": "2",
            "label": f"{away_name} Galibiyeti (2)",
            "prob": round(away_pct, 1),
            "score": f"{sh}-{sa}",
        }
        bomb_prob = round(max(2.5, min(14.0, away_pct * 0.24)), 1)
        bomb_sc = {
            "tier": "Bomba Sürpriz",
            "pick": "1/2",
            "label": f"İY/MS 1/2 Geri Dönüş ({away_name})",
            "prob": bomb_prob,
            "score": f"{max(1, sh)}-{max(2, sa)}",
        }
    elif pick == "2":
        safe_sc = {
            "tier": "Kontrollü Sürpriz",
            "pick": "1X",
            "label": f"{home_name} Yenilmez (1X)",
            "prob": round(home_pct + draw_pct, 1),
            "score": f"{lvl}-{lvl}",
        }
        sa = max(0, int(round(away_xg * 0.75)))
        sh = max(sa + 1, int(round(home_xg * 1.25)))
        bold_sc = {
            "tier": "Cesur Sürpriz",
            "pick": "1",
            "label": f"{home_name} Galibiyeti (1)",
            "prob": round(home_pct, 1),
            "score": f"{sh}-{sa}",
        }
        bomb_prob = round(max(2.5, min(14.0, home_pct * 0.24)), 1)
        bomb_sc = {
            "tier": "Bomba Sürpriz",
            "pick": "2/1",
            "label": f"İY/MS 2/1 Geri Dönüş ({home_name})",
            "prob": bomb_prob,
            "score": f"{max(2, sh)}-{max(1, sa)}",
        }
    else:
        if away_pct >= home_pct:
            safe_sc = {"tier": "Kontrollü Sürpriz", "pick": "X2", "label": f"{away_name} Yenilmez (X2)", "prob": round(draw_pct + away_pct, 1), "score": "1-1"}
            bold_sc = {"tier": "Cesur Sürpriz", "pick": "2", "label": f"{away_name} Galibiyeti (2)", "prob": round(away_pct, 1), "score": "1-2"}
            bomb_sc = {"tier": "Bomba Sürpriz", "pick": "1/2", "label": f"İY/MS 1/2 ({away_name})", "prob": round(max(3.0, away_pct * 0.22), 1), "score": "1-2"}
        else:
            safe_sc = {"tier": "Kontrollü Sürpriz", "pick": "1X", "label": f"{home_name} Yenilmez (1X)", "prob": round(home_pct + draw_pct, 1), "score": "1-1"}
            bold_sc = {"tier": "Cesur Sürpriz", "pick": "1", "label": f"{home_name} Galibiyeti (1)", "prob": round(home_pct, 1), "score": "2-1"}
            bomb_sc = {"tier": "Bomba Sürpriz", "pick": "2/1", "label": f"İY/MS 2/1 ({home_name})", "prob": round(max(3.0, home_pct * 0.22), 1), "score": "2-1"}

    # Ana sürpriz tercihi risk seviyesine göre seçilir
    primary = bold_sc if risk >= 54 else safe_sc
    if not reasons:
        reasons.append("Güç farkı belirgin olsa da tek maçlık futbol sürprizine karşı alternatif senaryolar üretildi.")

    triggers.sort(key=lambda t: t["impact"], reverse=True)

    return {
        "level": level,
        "risk": risk,
        "pick": primary["pick"],
        "label": primary["label"],
        "probability": primary["prob"],
        "score": primary["score"],
        "reasons": reasons[:4],
        "triggers": triggers[:5],
        "trapAlert": trap_alert,
        "scenarios": [safe_sc, bold_sc, bomb_sc],
    }

def streak(games):
    if not games:
        return 0, ""
    last = games[-1]["result"]
    count = 0
    for game in reversed(games):
        if game["result"] != last:
            break
        count += 1
    return count, last


def is_derby(home, away):
    for left, right in DERBIES:
        if (has_word(home, left) and has_word(away, right)) or (has_word(home, right) and has_word(away, left)):
            return True
    return False


def rest_days(games, kickoff):
    if not games or not games[-1]["moment"]:
        return None
    return (kickoff - games[-1]["moment"]).total_seconds() / 86400


def games_within(games, kickoff, days):
    count = 0
    for game in games:
        if not game["moment"]:
            continue
        gap = (kickoff - game["moment"]).total_seconds() / 86400
        if 0 <= gap <= days:
            count += 1
    return count


def table_notes(row, size):
    notes = []
    if not row:
        return notes
    rank = row["rank"]
    points = row["points"]
    gd = row["gd"]
    bits = [f"{rank}. sıra"]
    if points is not None:
        bits.append(f"{points:.0f} puan")
    if gd is not None:
        sign = "+" if gd > 0 else ""
        bits.append(f"averaj {sign}{gd:.0f}")
    notes.append({"tone": "neutral", "text": "Puan durumu: " + ", ".join(bits) + "."})
    if rank <= 2:
        notes.append({"tone": "good", "text": "Zirve yarışında. Bu maçın puanı sıralamayı doğrudan etkiler."})
    elif rank <= 4:
        notes.append({"tone": "good", "text": "Üst sıra kavgasında. Motivasyon yüksek."})
    if size and rank >= size - 2:
        notes.append(
            {
                "tone": "bad",
                "text": "Düşme hattında. Galibiyet ihtiyacı yüksek; bu hem hırs hem de acele hatası üretir.",
            }
        )
    elif size and rank >= size - 5:
        notes.append({"tone": "neutral", "text": "Alt yarıda. Puan kaybı düşme baskısını büyütür."})
    return notes


def form_notes(games, where_label):
    notes = []
    if not games:
        notes.append({"tone": "neutral", "text": "Son maç dizisi kaynakta yok."})
        return notes
    wins = sum(1 for game in games if game["result"] == "W")
    draws = sum(1 for game in games if game["result"] == "D")
    losses = sum(1 for game in games if game["result"] == "L")
    points = wins * 3 + draws
    line = f"Son {len(games)} maç: {wins} galibiyet, {draws} beraberlik, {losses} mağlubiyet ({points} puan)."
    tone = "good" if points >= 10 else "bad" if points <= 4 else "neutral"
    notes.append({"tone": tone, "text": line})
    count, kind = streak(games)
    labels = {"W": "galibiyet", "D": "beraberlik", "L": "mağlubiyet"}
    if count >= 3 and kind in labels:
        notes.append(
            {
                "tone": "good" if kind == "W" else "bad" if kind == "L" else "neutral",
                "text": f"Seri: {count} maçtır {labels[kind]}.",
            }
        )
    scored = sum(game["scored"] for game in games)
    conceded = sum(game["conceded"] for game in games)
    if scored <= 2:
        notes.append({"tone": "bad", "text": f"Son {len(games)} maçta yalnızca {scored} gol. Hücum üretimi zayıf."})
    elif scored >= 10:
        notes.append({"tone": "good", "text": f"Son {len(games)} maçta {scored} gol. Hücum formu yüksek."})
    if conceded <= 2:
        notes.append({"tone": "good", "text": f"Son {len(games)} maçta {conceded} gol yedi. Savunma kontrol altında."})
    elif conceded >= 10:
        notes.append({"tone": "bad", "text": f"Son {len(games)} maçta {conceded} gol yedi. Savunma dağınık."})
    home_games = [game for game in games if game["where"] == "ev"]
    away_games = [game for game in games if game["where"] == "deplasman"]
    if where_label == "ev" and home_games:
        taken = sum(3 if game["result"] == "W" else 1 if game["result"] == "D" else 0 for game in home_games)
        notes.append(
            {
                "tone": "good" if taken >= len(home_games) * 2 else "bad" if taken < len(home_games) else "neutral",
                "text": f"Örneklemdeki {len(home_games)} ev maçından {taken} puan almış.",
            }
        )
    if where_label == "deplasman" and away_games:
        taken = sum(3 if game["result"] == "W" else 1 if game["result"] == "D" else 0 for game in away_games)
        tone = "bad" if taken <= len(away_games) else "neutral"
        notes.append(
            {
                "tone": tone,
                "text": f"Örneklemdeki {len(away_games)} deplasmandan {taken} puan almış.",
            }
        )
    return notes


def rest_notes(games, kickoff):
    notes = []
    gap = rest_days(games, kickoff)
    if gap is None:
        return notes
    if gap < 3:
        notes.append({"tone": "bad", "text": f"Son maçın üstünden {gap:.0f} gün geçmiş. Yorulma ve rotasyon riski var."})
    elif gap >= 14:
        notes.append({"tone": "bad", "text": f"Son resmi maç {gap:.0f} gün önce. Uzun ara ritim kaybettirebilir."})
    elif gap >= 6:
        notes.append({"tone": "good", "text": f"Son maçın üstünden {gap:.0f} gün geçmiş. Toparlanma payı yeterli."})
    busy = games_within(games, kickoff, 8)
    if busy >= 3:
        notes.append({"tone": "bad", "text": f"Son 8 günde {busy} maç oynamış. Fikstür sıkışıklığı var."})
    return notes


def injury_notes(players):
    if not players:
        return [
            {
                "tone": "neutral",
                "text": "Kadro kaydında sakat veya cezalı oyuncu görünmüyor. Kaynak bunu boş bırakmış da olabilir.",
            }
        ]
    names = ", ".join(player["name"] for player in players[:6])
    extra = f" ve {len(players) - 6} kişi daha" if len(players) > 6 else ""
    return [
        {
            "tone": "bad",
            "text": f"Eksik veya şüpheli {len(players)} oyuncu: {names}{extra}.",
        }
    ]


def travel_note(away_city, venue_city):
    if not away_city or not venue_city:
        return None
    if fold(away_city) == fold(venue_city):
        return {"tone": "good", "text": "Deplasman ekibi kendi şehrinde. Yol yorgunluğu yok."}
    return {
        "tone": "bad",
        "text": f"Deplasman ekibinin merkezi {away_city}. Maç {venue_city} şehrinde, yol var.",
    }


def h2h_note(home_games, away_id, away_name):
    hits = [game for game in home_games if game["opponentId"] == str(away_id) or fold(game["opponent"]) == fold(away_name)]
    if not hits:
        return None
    last = hits[-1]
    return {
        "tone": "neutral",
        "text": f"Yakın geçmişte karşılaşmışlar: {last['where']} sahasında {last['score']}, sonuç {{'W': 'Galibiyet', 'D': 'Beraberlik', 'L': 'Mağlubiyet'}}.get(last['result'], last['result']).",
    }


def market_odds(summary):
    board = summary.get("pickcenter") or []
    if not board or not isinstance(board, list) or not isinstance(board[0], dict):
        return None
    item = board[0]
    home = (item.get("homeTeamOdds") or {}).get("moneyLine")
    away = (item.get("awayTeamOdds") or {}).get("moneyLine")
    draw = item.get("drawOdds") or (item.get("drawTeamOdds") or {}).get("moneyLine")
    over_under = item.get("overUnder")
    if home is None and away is None and draw is None:
        return None
    return {"home": home, "draw": draw, "away": away, "total": over_under}




def _clamp(val, lo=0, hi=100):
    return int(round(max(lo, min(hi, val))))




def match_timeline(summary, home_id, away_id):
    events = summary.get("keyEvents") or []
    rows = []
    for ev in events:
        etype = (ev.get("type") or {}).get("text") or ""
        low = etype.lower()
        clock = (ev.get("clock") or {}).get("displayValue") or ""
        team_obj = ev.get("team") or {}
        tid = str(team_obj.get("id") or "")
        side = "home" if tid == str(home_id) else "away" if tid == str(away_id) else "neutral"
        participants = ev.get("participants") or []
        names = [((p.get("athlete") or {}).get("displayName") or "") for p in participants if isinstance(p, dict)]
        names = [n for n in names if n]
        text = ev.get("text") or ev.get("shortText") or etype

        kind = "info"
        icon = "•"
        if "goal" in low or "penalty - scored" in low:
            kind = "goal"
            icon = "⚽"
        elif "red card" in low:
            kind = "red"
            icon = "🟥"
        elif "yellow card" in low:
            kind = "yellow"
            icon = "🟨"
        elif "substitution" in low:
            kind = "sub"
            icon = "🔄"
        elif "penalty" in low:
            kind = "pen"
            icon = "🎯"
        else:
            continue

        rows.append({
            "clock": clock,
            "kind": kind,
            "icon": icon,
            "side": side,
            "team": team_obj.get("displayName") or "",
            "player": names[0] if names else "",
            "text": text,
        })
    return rows


def card_tendency(derby, home_row, away_row, size, box_stats, heavy):
    score = 32
    reasons = []
    if derby:
        score += 28
        reasons.append("Derbi gerginliği kart sayısını belirgin artırır.")
    if home_row and away_row and size:
        if home_row["rank"] >= size - 3 or away_row["rank"] >= size - 3:
            score += 14
            reasons.append("Düşme hattı baskısı ikili mücadeleleri sertleştirir.")
        if home_row["rank"] <= 3 and away_row["rank"] <= 3:
            score += 12
            reasons.append("Zirve kapışmasında tempo ve taktik fauller yükselir.")
    if heavy:
        score += 10
        reasons.append("Kaygan zemin geç müdahale ve sarı kart riskini artırır.")

    live_cards = None
    if box_stats:
        hy = int(float(box_stats["home"].get("yellowcards") or 0))
        ay = int(float(box_stats["away"].get("yellowcards") or 0))
        hr = int(float(box_stats["home"].get("redcards") or 0))
        ar = int(float(box_stats["away"].get("redcards") or 0))
        if hy + ay + hr + ar > 0:
            live_cards = {"homeYellow": hy, "awayYellow": ay, "homeRed": hr, "awayRed": ar}

    score = max(15, min(95, score))
    level = "Yüksek" if score >= 62 else "Orta" if score >= 42 else "Düşük"
    if not reasons:
        reasons.append("Standart lig temposunda, dengeli kart beklentisi.")
    return {"level": level, "score": score, "reasons": reasons[:3], "live": live_cards}






def _american_to_prob(val):
    """Amerikan oranını (-150, +220, EVEN) ham olasılığa çevirir."""
    if val is None:
        return None
    if isinstance(val, dict):
        val = val.get("moneyLine") or val.get("value") or val.get("american")
    text = str(val).strip().upper()
    if not text:
        return None
    if text in ("EVEN", "EV", "PK"):
        return 0.5
    try:
        num = float(text.replace("+", ""))
    except ValueError:
        return None
    if num == 0:
        return None
    if num < 0:
        return (-num) / ((-num) + 100.0)
    return 100.0 / (num + 100.0)


def market_analysis(market, home_pct, draw_pct, away_pct):
    """Piyasa oranlarını normalize olasılığa çevirip modelle karşılaştırır (değer farkı)."""
    if not market:
        return None
    ph = _american_to_prob(market.get("home"))
    pd = _american_to_prob(market.get("draw"))
    pa = _american_to_prob(market.get("away"))
    if ph is None or pd is None or pa is None:
        return {"hasOdds": False, "total": market.get("total")}
    total_raw = ph + pd + pa
    if total_raw <= 0:
        return None
    mh = round((ph / total_raw) * 100, 1)
    md = round((pd / total_raw) * 100, 1)
    ma = round(100.0 - mh - md, 1)
    edges = {
        "1": round(home_pct - mh, 1),
        "X": round(draw_pct - md, 1),
        "2": round(away_pct - ma, 1),
    }
    best_side = max(edges, key=lambda k: edges[k])
    best_edge = edges[best_side]
    return {
        "hasOdds": True,
        "home": mh,
        "draw": md,
        "away": ma,
        "edges": edges,
        "bestSide": best_side if best_edge >= 4.0 else None,
        "bestEdge": best_edge,
        "total": market.get("total"),
        "vig": round((total_raw - 1.0) * 100, 1),
    }


def extended_markets(home_pct, draw_pct, away_pct):
    """Çifte Şans (1X, X2, 12) ve Beraberlikte İade (DNB) olasılıklarını hesaplar."""
    non_draw = home_pct + away_pct
    dnb_home = round((home_pct / non_draw) * 100, 1) if non_draw > 0 else 50.0
    dnb_away = round(100.0 - dnb_home, 1)
    return {
        "dc1X": round(min(99.5, home_pct + draw_pct), 1),
        "dcX2": round(min(99.5, draw_pct + away_pct), 1),
        "dc12": round(min(99.5, home_pct + away_pct), 1),
        "dnbHome": dnb_home,
        "dnbAway": dnb_away,
    }




def goal_timing(home_xg, away_xg):
    """15 dakikalık dilimlerde gol olma olasılıklarını (futbol dakika yoğunluk dağılımıyla) hesaplar."""
    total = max(0.2, float(home_xg) + float(away_xg))
    # Tarihsel lig dağılımı: son 15 dk (uzatmalar dahil) en yoğun dilimdir
    slices = [
        ("0-15'", 0.13),
        ("16-30'", 0.15),
        ("31-45+'", 0.16),
        ("46-60'", 0.17),
        ("61-75'", 0.18),
        ("76-90+'", 0.21),
    ]
    rows = []
    for label, weight in slices:
        lam = total * weight
        prob = round((1.0 - math.exp(-lam)) * 100.0, 1)
        rows.append({"window": label, "prob": prob, "xg": round(lam, 2)})
    peak = max(rows, key=lambda r: r["prob"])
    return {"windows": rows, "peak": peak["window"], "peakProb": peak["prob"]}


def first_goal_probs(home_xg, away_xg):
    """İlk golü hangi takımın atacağını ve 0-0 olasılığını hesaplar."""
    total = home_xg + away_xg
    p_none = math.exp(-total)
    if total <= 0:
        return {"home": 0.0, "away": 0.0, "none": 100.0}
    p_any = 1.0 - p_none
    p_home = p_any * (home_xg / total)
    p_away = p_any * (away_xg / total)
    return {
        "home": round(p_home * 100, 1),
        "away": round(p_away * 100, 1),
        "none": round(p_none * 100, 1),
    }


def match_narrative(home_name, away_name, pick, confidence, home_pct, draw_pct, away_pct, hx, ax, over25, btts, surprise, derby, heavy, cards):
    """Tüm istatistiklerden akıcı 3 cümlelik Türkçe taktik özet üretir."""
    if pick == "1":
        lead_txt = f"{home_name}, %{home_pct} galibiyet olasılığı ve {hx} gol beklentisiyle maçın favorisi konumunda"
    elif pick == "2":
        lead_txt = f"{away_name}, deplasmanda olmasına rağmen %{away_pct} olasılık ve {ax} gol beklentisiyle öne çıkıyor"
    else:
        lead_txt = f"{home_name} ile {away_name} arasında dengeli bir tablo var; beraberlik (%{draw_pct}) en güçlü senaryo"

    parts = [f"{lead_txt} (Güven: {confidence})."]

    if over25 >= 58 and btts >= 55:
        parts.append(f"İki takımın da skor üretmeye yakın olduğu, tempolu ve gollü bir maç bekleniyor (2.5 Üst %{over25}, KG Var %{btts}).")
    elif over25 <= 42:
        parts.append(f"Savunma disiplininin öne çıkacağı, daha kontrollü ve az gollü bir karşılaşma öngörülüyor (2.5 Üst %{over25}).")
    else:
        parts.append(f"Gol beklentisi dengeli ({hx}-{ax}); maçın gidişatını ilk gol belirleyebilir.")

    extras = []
    if derby:
        extras.append("derbi atmosferi")
    if heavy:
        extras.append("ağır hava/zemin şartları")
    if cards and cards.get("level") == "Yüksek":
        extras.append("yüksek kart/sertlik riski")
    if surprise and surprise.get("level") == "Yüksek":
        extras.append(f"yüksek sürpriz riski ({surprise.get('risk')}/100)")

    if extras:
        parts.append("Dikkat çeken faktörler: " + ", ".join(extras) + ".")
    return " ".join(parts)


def simulate_custom(home_name, away_name, home_xg, away_xg):
    """VS Stüdyosu için iki takım arasında özel sanal maç simülasyonu üretir."""
    hx = max(0.2, min(4.5, float(home_xg)))
    ax = max(0.2, min(4.5, float(away_xg)))
    mc = monte_carlo(hx, ax, runs=10000)
    sm = score_matrix(hx, ax, max_goals=4)
    gm = goal_markets(hx, ax)
    fg = first_goal_probs(hx, ax)
    top_score = sm["top5"][0]["score"] if sm["top5"] else "1-1"
    return {
        "homeName": home_name or "Ev Sahibi",
        "awayName": away_name or "Deplasman",
        "homeXg": round(hx, 2),
        "awayXg": round(ax, 2),
        "topScore": top_score,
        "simulation": mc,
        "scoreMatrix": sm,
        "markets": gm,
        "firstGoal": fg,
    }




def data_quality(home_row, away_row, home_games, away_games, sky, home_roster, away_roster):
    """Analizin dayandığı veri zenginliğini 0-100 arası puanlar."""
    score = 0
    missing = []
    if home_row and away_row:
        score += 30
    else:
        missing.append("puan durumu")
    if len(home_games) >= 3 and len(away_games) >= 3:
        score += 35
    elif home_games or away_games:
        score += 18
        missing.append("eksik son maç verisi")
    else:
        missing.append("son maçlar")
    if sky and sky.get("ok"):
        score += 15
    else:
        missing.append("hava durumu")
    if (home_roster and home_roster.get("athletes")) or (away_roster and away_roster.get("athletes")):
        score += 20
    else:
        missing.append("kadro/sakatlık")
    label = "Çok Yüksek" if score >= 85 else "Yüksek" if score >= 65 else "Orta" if score >= 45 else "Sınırlı"
    return {"score": score, "label": label, "missing": missing}


def build_comparison(home_power, away_power, home_games, away_games, home_xg, away_xg, kickoff):
    """İki takım için 0-100 arası kafa kafaya güç kıyaslama metrikleri üretir."""
    def atk_score(games, xg):
        if not games:
            return _clamp(xg * 36)
        avg_sc = sum(g["scored"] for g in games) / len(games)
        return _clamp((avg_sc * 24) + (xg * 22))

    def def_score(games, opp_xg):
        if not games:
            return _clamp(100 - opp_xg * 32)
        avg_con = sum(g["conceded"] for g in games) / len(games)
        return _clamp(100 - (avg_con * 24) - (opp_xg * 16))

    def frm_score(games, where):
        wf = weighted_form(games, target_where=where)
        if wf is None:
            return 50
        return _clamp((wf / 3.0) * 100)

    def rst_score(games):
        if not kickoff:
            return 70
        gap = rest_days(games, kickoff)
        if gap is None:
            return 70
        if gap < 2.5:
            return 35
        if gap < 4:
            return 58
        if gap <= 9:
            return 90
        if gap <= 14:
            return 75
        return 60

    def pwr_score(pwr):
        return _clamp(((pwr + 0.5) / 6.5) * 100)

    return [
        {"key": "power", "label": "Genel Güç", "home": pwr_score(home_power + 0.85), "away": pwr_score(away_power)},
        {"key": "attack", "label": "Hücum Gücü", "home": atk_score(home_games, home_xg), "away": atk_score(away_games, away_xg)},
        {"key": "defense", "label": "Savunma Direnci", "home": def_score(home_games, away_xg), "away": def_score(away_games, home_xg)},
        {"key": "form", "label": "Son Form (Saha Ağırlıklı)", "home": frm_score(home_games, "ev"), "away": frm_score(away_games, "deplasman")},
        {"key": "rest", "label": "Dinlenme / Kondisyon", "home": rst_score(home_games), "away": rst_score(away_games)},
    ]




def _bball_points_estimate(home_games, away_games, league):
    """Basketbol takımlarının son maçlarına göre beklenen sayılarını hesaplar."""
    default_pts = 113.0 if league == "nba" else 81.0 if league == "wnba" else 74.0

    def split(games):
        if not games:
            return default_pts, default_pts
        n = len(games)
        w_sum = sc_sum = con_sum = 0.0
        for idx, g in enumerate(games):
            w = 0.85 + (idx / max(n - 1, 1)) * 0.3
            w_sum += w
            sc_sum += g["scored"] * w
            con_sum += g["conceded"] * w
        return sc_sum / w_sum, con_sum / w_sum

    hf, ha = split(home_games)
    af, aa = split(away_games)
    # Ev sahibi basketbolda ortalama +2.8 sayı avantajlıdır
    home_pts = ((hf + aa) / 2.0) + 1.4
    away_pts = ((af + ha) / 2.0) - 1.4
    return round(max(45.0, home_pts), 1), round(max(45.0, away_pts), 1)


def _norm_cdf(x):
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))




def h2h_history(summary, home_id, away_id, home_games, away_name):
    """İki takımın kafa kafaya geçmiş maçlarını kronolojik tablo için çıkarır."""
    rows = []
    for block in summary.get("headToHeadGames") or []:
        for ev in block.get("events") or []:
            h_sc = _score_text(ev.get("homeTeamScore"))
            a_sc = _score_text(ev.get("awayTeamScore"))
            h_name = (ev.get("homeTeam") or {}).get("displayName") or ev.get("homeTeamName") or ""
            a_name = (ev.get("awayTeam") or {}).get("displayName") or ev.get("awayTeamName") or ""
            if not h_name or not a_name:
                continue
            dt = espn.istanbul(ev.get("gameDate"))
            rows.append({
                "date": dt.strftime("%d.%m.%Y") if dt else (ev.get("gameDate") or "")[:10],
                "home": h_name,
                "away": a_name,
                "score": f"{h_sc}-{a_sc}" if (h_sc is not None and a_sc is not None) else "—",
                "league": ev.get("leagueName") or "",
            })
    if not rows and home_games:
        for g in home_games:
            if g.get("opponentId") == str(away_id) or fold(g.get("opponent")) == fold(away_name):
                dt = espn.istanbul(g.get("date"))
                rows.append({
                    "date": dt.strftime("%d.%m.%Y") if dt else "",
                    "home": "Ev" if g.get("where") == "ev" else g.get("opponent"),
                    "away": g.get("opponent") if g.get("where") == "ev" else "Deplasman",
                    "score": g.get("score") or "—",
                    "league": "",
                })
    return rows[:8]


def player_leaders(summary, home_id, away_id):
    """ESPN summary.leaders içinden iki takımın en skorer/formda oyuncularını okur."""
    out = {"home": [], "away": []}
    for grp in summary.get("leaders") or []:
        tid = str(((grp.get("team") or {}).get("id")) or "")
        side = "home" if tid == str(home_id) else "away" if tid == str(away_id) else None
        if not side:
            continue
        for cat in grp.get("leaders") or []:
            cat_name = cat.get("displayName") or cat.get("name") or ""
            top_list = cat.get("leaders") or []
            if not top_list:
                continue
            first = top_list[0]
            ath = first.get("athlete") or {}
            name = ath.get("displayName") or ath.get("shortName") or ""
            val = first.get("displayValue") or ""
            if name and val:
                out[side].append({"category": cat_name, "name": name, "value": val})
        out[side] = out[side][:4]
    if not out["home"] and not out["away"]:
        return None
    return out


def match_momentum(box_stats):
    """Canlı/bitmiş maç istatistiklerinden baskı ve momentum yüzdesi (0-100) üretir."""
    if not box_stats:
        return None
    h = box_stats.get("home") or {}
    a = box_stats.get("away") or {}

    def num(d, k):
        try:
            return float(str(d.get(k) or 0).replace("%", ""))
        except ValueError:
            return 0.0

    h_score = (
        num(h, "possessionpct") * 0.45
        + num(h, "totalshots") * 2.5
        + num(h, "shotsontarget") * 5.0
        + num(h, "woncorners") * 2.2
    )
    a_score = (
        num(a, "possessionpct") * 0.45
        + num(a, "totalshots") * 2.5
        + num(a, "shotsontarget") * 5.0
        + num(a, "woncorners") * 2.2
    )
    tot = h_score + a_score
    if tot <= 0:
        return None
    hp = round((h_score / tot) * 100, 1)
    ap = round(100.0 - hp, 1)
    if hp >= 58:
        label = "Ev sahibi baskısı belirgin"
    elif ap >= 58:
        label = "Deplasman baskısı belirgin"
    else:
        label = "Dengeli maç akışı"
    return {"home": hp, "away": ap, "label": label}


def analyze_basketball(league, event_id, refresh=False, fast=False, weights=None):
    """NBA, WNBA ve NCAA basketbol maçları için özel analiz motoru."""
    summary = espn.summary(league, event_id, refresh=refresh)
    header = summary.get("header") or {}
    competition = (header.get("competitions") or [{}])[0]
    status = (competition.get("status") or {}).get("type") or {}
    iso = competition.get("date") or header.get("date") or (summary.get("gameInfo") or {}).get("date")
    kickoff = datetime.fromisoformat(iso.replace("Z", "+00:00")) if iso else None

    home = away = None
    for side in competition.get("competitors") or []:
        team = side.get("team") or {}
        packed = {
            "id": str(team.get("id") or ""),
            "name": team.get("displayName") or "Takım",
            "short": team.get("abbreviation") or "",
            "logo": (team.get("logos") or [{}])[0].get("href") if team.get("logos") else team.get("logo"),
            "record": side.get("record") or [],
            "form": side.get("form") or "",
            "score": _score_text(side.get("score")),
        }
        if side.get("homeAway") == "home":
            home = packed
        else:
            away = packed
    if not home or not away:
        raise espn.EspnError("Maçtaki takımlar okunamadı")

    venue = (summary.get("gameInfo") or {}).get("venue") or competition.get("venue") or {}
    address = venue.get("address") or {}
    city = address.get("city") or ""
    country = address.get("country") or ""

    if fast:
        home_roster, away_roster = {}, {}
    else:
        with ThreadPoolExecutor(max_workers=2) as pool:
            f_h = pool.submit(espn.roster, league, home["id"], refresh)
            f_a = pool.submit(espn.roster, league, away["id"], refresh)
            home_roster = f_h.result()
            away_roster = f_a.result()

    home_games = recent_games(summary, home["id"])
    away_games = recent_games(summary, away["id"])
    home_players = injuries_of(home_roster)
    away_players = injuries_of(away_roster)

    w = weights or {}
    w_form = max(0.0, min(2.0, float(w.get("form", 1.0))))
    w_home = max(0.0, min(2.0, float(w.get("home", 1.0))))
    w_injury = max(0.0, min(2.0, float(w.get("injury", 1.0))))

    home_pts, away_pts = _bball_points_estimate(home_games, away_games, league)
    # Ev avantajı ağırlığı ayarı
    home_pts += (w_home - 1.0) * 1.8
    away_pts -= (w_home - 1.0) * 1.2

    # Sakatlık etkisi
    if home_players and w_injury > 0:
        home_pts -= min(6.0, len(home_players) * 1.1 * w_injury)
    if away_players and w_injury > 0:
        away_pts -= min(6.0, len(away_players) * 1.1 * w_injury)

    # Form farkı etkisi
    hf = weighted_form(home_games, "ev")
    af = weighted_form(away_games, "deplasman")
    if hf is not None and af is not None:
        form_diff = (hf - af) * 1.6 * w_form
        home_pts += form_diff * 0.5
        away_pts -= form_diff * 0.5

    home_pts = round(max(45.0, home_pts), 1)
    away_pts = round(max(45.0, away_pts), 1)
    spread = round(home_pts - away_pts, 1)
    total_pts = round(home_pts + away_pts, 1)

    # Basketbolda beraberlik yok (uzatma oynanır); standart sapma ~11.5 sayı
    home_prob = _norm_cdf(spread / 11.5)
    home_pct = round(max(5.0, min(95.0, home_prob * 100.0)), 1)
    away_pct = round(100.0 - home_pct, 1)
    draw_pct = 0.0

    pick = "1" if home_pct >= away_pct else "2"
    lead = max(home_pct, away_pct)
    confidence = "Yüksek" if lead >= 68 else "Orta" if lead >= 57 else "Düşük"

    hs = int(round(home_pts))
    aws = int(round(away_pts))
    if hs == aws:
        if pick == "1":
            hs += 2
        else:
            aws += 2

    # Toplam sayı baremleri (Alt/Üst)
    base_line = round(total_pts * 2) / 2.0
    if base_line.is_integer():
        base_line -= 0.5
    low_line = base_line - 6.0
    high_line = base_line + 6.0
    # Toplam sayı standart sapması ~16 sayı
    over_low = round((1.0 - _norm_cdf((low_line - total_pts) / 16.0)) * 100.0, 1)
    over_mid = round((1.0 - _norm_cdf((base_line - total_pts) / 16.0)) * 100.0, 1)
    over_high = round((1.0 - _norm_cdf((high_line - total_pts) / 16.0)) * 100.0, 1)
    ht_total = round(total_pts * 0.49, 1)

    # Sürpriz tahmini (basketbol)
    dog_name = away["name"] if pick == "1" else home["name"]
    dog_pick = "2" if pick == "1" else "1"
    dog_pct = away_pct if pick == "1" else home_pct
    s_risk = int(round(max(15, min(92, 100 - lead + (10 if len(home_players if pick == "1" else away_players) >= 2 else 0)))))
    s_level = "Yüksek" if s_risk >= 62 else "Orta" if s_risk >= 40 else "Düşük"
    s_score = f"{aws}-{hs}" if pick == "1" else f"{hs}-{aws}"
    surprise = {
        "level": s_level,
        "risk": s_risk,
        "pick": dog_pick,
        "label": f"{dog_name} sürpriz galibiyeti ({dog_pick})",
        "probability": dog_pct,
        "score": s_score,
        "reasons": [
            f"Tahmini sayı farkı {abs(spread):.1f} sayı; basketbolda tek bir seri maçı çevirebilir.",
            "Dış şut yüzdesi ve faul problemi kağıt üzerindeki favoriyi zorlayabilir.",
        ],
        "triggers": [
            {"label": f"Sayı Farkı ({abs(spread):.1f})", "impact": max(6, int(round(18 - abs(spread))))},
            {"label": "Dış Şut / Seri Riski", "impact": 10},
        ],
        "trapAlert": {"active": True, "text": f"Tuzak Maç Uyarısı: Favori %{lead} görünse de fark dar ({abs(spread):.1f} sayı)."} if (lead >= 60 and s_risk >= 45) else None,
        "scenarios": [
            {"tier": "Kontrollü Sürpriz", "pick": f"{dog_pick} (+5.5)", "label": f"{dog_name} Handikaplı (+5.5)", "prob": round(min(75.0, dog_pct + 18.0), 1), "score": s_score},
            {"tier": "Cesur Sürpriz", "pick": dog_pick, "label": f"{dog_name} Galibiyeti ({dog_pick})", "prob": dog_pct, "score": s_score},
            {"tier": "Bomba Sürpriz", "pick": f"{dog_pick} (-4.5)", "label": f"{dog_name} 5+ Farklı Sürpriz", "prob": round(max(4.0, dog_pct * 0.42), 1), "score": s_score},
        ],
    }

    when = kickoff.astimezone(espn.IST).strftime("%d.%m.%Y %H:%M") if kickoff else ""
    league_disp = espn.display_name(league, (header.get("league") or {}).get("name"))

    match_factors = [
        {"tone": "neutral", "text": f"Basketbol tahmini: Beklenen skor {hs}-{aws} | Toplam sayı beklentisi: {total_pts} (1. Yarı ~{ht_total})."},
        {"tone": "neutral", "text": "Kapalı salon maçı; hava durumu etkisi yoktur."},
    ]
    if status.get("state") == "in":
        match_factors.insert(0, {
            "tone": "good",
            "text": f"Canlı skor: {home['name']} {home.get('score') or 0}-{away.get('score') or 0} {away['name']} ({status.get('shortDetail') or 'Canlı'}).",
        })

    home_factors = form_notes(home_games, "ev") + injury_notes(home_players)
    away_factors = form_notes(away_games, "deplasman") + injury_notes(away_players)

    def public_games(games):
        return [
            {
                "result": g["result"],
                "score": g["score"],
                "opponent": g["opponent"],
                "where": g["where"],
                "date": espn.istanbul(g["date"]).strftime("%d.%m") if g["date"] else "",
            }
            for g in games
        ]

    pred_payload = {
        "home": home_pct,
        "draw": 0.0,
        "away": away_pct,
        "pick": pick,
        "confidence": confidence,
        "score": f"{hs}-{aws}",
        "homeXg": home_pts,
        "awayXg": away_pts,
        "spread": spread,
        "totalPoints": total_pts,
        "htTotal": ht_total,
        "lines": [
            {"label": f"{low_line} Üst", "prob": over_low},
            {"label": f"{base_line} Üst", "prob": over_mid},
            {"label": f"{high_line} Üst", "prob": over_high},
        ],
        "over15": over_low,
        "over25": over_mid,
        "over35": over_high,
        "btts": 100.0,
        "htOver05": 100.0,
        "htBtts": 100.0,
        "shBtts": 100.0,
        "bothHalvesBtts": 100.0,
        "surprise": surprise,
    }

    if not fast and status.get("state") == "pre":
        pred_history.record_prematch(event_id, league, home["name"], away["name"], pred_payload, when=when, league_name=league_disp)
    elif status.get("completed") and home.get("score") is not None and away.get("score") is not None:
        pred_history.grade_match(event_id, home.get("score"), away.get("score"))

    narrative = (
        f"{home['name'] if pick == '1' else away['name']}, %{lead} kazanma olasılığı ve {abs(spread):.1f} sayılık tahmini farkla öne çıkıyor (Güven: {confidence}). "
        f"Maçta toplam {total_pts} sayı civarında bir tempo bekleniyor (1. Yarı ~{ht_total} sayı)."
    )

    return {
        "sport": "basketball",
        "league": league,
        "leagueName": league_disp,
        "eventId": str(event_id),
        "when": when,
        "status": status.get("state") or "pre",
        "statusText": (
            f"{status.get('shortDetail') or status.get('description') or 'Canlı'} • {home.get('score')}-{away.get('score')}"
            if (status.get("state") == "in" and home.get("score") is not None and away.get("score") is not None)
            else (status.get("shortDetail") or status.get("description") or "")
        ),
        "completed": bool(status.get("completed")),
        "venue": venue.get("fullName") or "",
        "city": city,
        "country": country,
        "home": {
            "id": home["id"],
            "name": home["name"],
            "short": home["short"],
            "logo": home["logo"],
            "score": home.get("score"),
            "table": None,
            "form": public_games(home_games),
            "injuries": home_players,
            "factors": home_factors,
            "power": home_pts,
        },
        "away": {
            "id": away["id"],
            "name": away["name"],
            "short": away["short"],
            "logo": away["logo"],
            "score": away.get("score"),
            "table": None,
            "form": public_games(away_games),
            "injuries": away_players,
            "factors": away_factors,
            "power": away_pts,
        },
        "weather": {"ok": False, "reason": "Kapalı salon (hava etkisi yok)"},
        "matchFactors": match_factors,
        "news": news_items(summary, home["name"], away["name"]),
        "market": market_odds(summary),
        "dataQuality": {"score": 80 if (home_games and away_games) else 55, "label": "Yüksek" if (home_games and away_games) else "Orta", "missing": []},
        "comparison": [
            {"key": "pts", "label": "Beklenen Sayı", "home": int(round(home_pts)), "away": int(round(away_pts))},
            {"key": "form", "label": "Son Form", "home": _clamp((hf / 3.0) * 100) if hf is not None else 50, "away": _clamp((af / 3.0) * 100) if af is not None else 50},
        ],
        "timeline": [],
        "cards": None,
        "userEntry": pred_history.get_entry(event_id),
        "marketAnalysis": None,
        "extendedMarkets": None,
        "scoreMatrix": None,
        "simulation": None,
        "firstGoal": None,
        "narrative": narrative,
        "weights": {"form": round(w_form, 2), "table": 1.0, "home": round(w_home, 2), "injury": round(w_injury, 2), "weather": 0.0},
        "stats": None,
        "lineups": None,
        "prediction": pred_payload,
        "surprise": surprise,
        "accuracy": pred_history.stats(),
    }


def analyze(league, event_id, refresh=False, fast=False, weights=None):
    if espn.is_basketball(league):
        return analyze_basketball(league, event_id, refresh=refresh, fast=fast, weights=weights)
    summary = espn.summary(league, event_id, refresh=refresh)
    header = summary.get("header") or {}
    competition = (header.get("competitions") or [{}])[0]
    status = (competition.get("status") or {}).get("type") or {}
    iso = competition.get("date") or header.get("date") or (summary.get("gameInfo") or {}).get("date")
    kickoff = None
    if iso:
        kickoff = datetime.fromisoformat(iso.replace("Z", "+00:00"))

    home = away = None
    for side in competition.get("competitors") or []:
        team = side.get("team") or {}
        packed = {
            "id": str(team.get("id") or ""),
            "name": team.get("displayName") or "Takım",
            "short": team.get("abbreviation") or "",
            "logo": (team.get("logos") or [{}])[0].get("href") if team.get("logos") else team.get("logo"),
            "record": side.get("record") or [],
            "form": side.get("form") or "",
            "score": _score_text(side.get("score")),
        }
        if side.get("homeAway") == "home":
            home = packed
        else:
            away = packed
    if not home or not away:
        raise espn.EspnError("Maçtaki takımlar okunamadı")

    venue = (summary.get("gameInfo") or {}).get("venue") or competition.get("venue") or {}
    address = venue.get("address") or {}
    city = address.get("city") or ""
    country = address.get("country") or ""

    if fast:
        home_roster, away_roster, sky = {}, {}, None
    else:
        with ThreadPoolExecutor(max_workers=3) as pool:
            home_roster = pool.submit(espn.roster, league, home["id"], refresh)
            away_roster = pool.submit(espn.roster, league, away["id"], refresh)
            sky = pool.submit(weather.at_kickoff, city, country, iso, refresh)
            home_roster = home_roster.result()
            away_roster = away_roster.result()
            sky = sky.result()

    rows = standings_table(summary)
    size = rows[0]["size"] if rows else 0
    home_row = find_row(rows, home["id"], home["name"])
    away_row = find_row(rows, away["id"], away["name"])
    home_games = recent_games(summary, home["id"])
    away_games = recent_games(summary, away["id"])
    home_header = record_from_header(home)
    away_header = record_from_header(away)
    w = weights or {}
    w_form = max(0.0, min(2.0, float(w.get("form", 1.0))))
    w_table = max(0.0, min(2.0, float(w.get("table", 1.0))))
    w_home = max(0.0, min(2.0, float(w.get("home", 1.0))))
    w_injury = max(0.0, min(2.0, float(w.get("injury", 1.0))))
    w_weather = max(0.0, min(2.0, float(w.get("weather", 1.0))))
    used_weights = {
        "form": round(w_form, 2),
        "table": round(w_table, 2),
        "home": round(w_home, 2),
        "injury": round(w_injury, 2),
        "weather": round(w_weather, 2),
    }

    home_power, home_bits = strength(home_row, home_games, home_header, target_where="ev", w_table=w_table, w_form=w_form)
    away_power, away_bits = strength(away_row, away_games, away_header, target_where="deplasman", w_table=w_table, w_form=w_form)
    diff = home_power + (0.85 * w_home) - away_power
    home_p, draw_p, away_p = probabilities(diff)

    sky_notes = weather.factors(sky)
    heavy = False
    if sky and sky.get("ok"):
        heavy = (
            (sky.get("precipitation") or 0) >= 2
            or int(sky.get("code") or 0) in (65, 75, 82, 95, 99)
            or (sky.get("wind") or 0) >= 45
        )
        if heavy and w_weather > 0:
            home_p, draw_p, away_p = bump_draw(home_p, draw_p, away_p, 1.0 + 0.12 * w_weather)

    derby = is_derby(home["name"], away["name"])
    if derby:
        home_p, draw_p, away_p = bump_draw(home_p, draw_p, away_p, 1.15)

    home_players = injuries_of(home_roster)
    away_players = injuries_of(away_roster)
    home_xg, away_xg = expected_goals(home_games, away_games)

    if home_players and w_injury > 0:
        pen = min(0.25, 0.025 * len(home_players) * w_injury)
        home_p, draw_p, away_p = bump_draw(home_p * (1 - pen), draw_p, away_p * (1 + pen * 0.7), 1)
        home_xg *= 1 - pen * 0.6
        away_xg *= 1 + pen * 0.3

    if away_players and w_injury > 0:
        pen = min(0.25, 0.025 * len(away_players) * w_injury)
        home_p, draw_p, away_p = bump_draw(home_p * (1 + pen * 0.7), draw_p, away_p * (1 - pen), 1)
        away_xg *= 1 - pen * 0.6
        home_xg *= 1 + pen * 0.3

    home_pct, draw_pct, away_pct = percent(home_p, draw_p, away_p)
    pick = "1" if home_pct >= draw_pct and home_pct >= away_pct else "X" if draw_pct >= away_pct else "2"
    hs, aws, hx, ax = scoreline(home_xg, away_xg, pick, heavy)
    gm = goal_markets(hx, ax)
    over15_pct = gm["over15"]
    over25_pct = gm["over25"]
    over35_pct = gm["over35"]
    btts_pct = gm["btts"]
    ht_over05_pct = gm["htOver05"]
    ht_btts_pct = gm["htBtts"]
    sh_btts_pct = gm["shBtts"]
    both_halves_btts_pct = gm["bothHalvesBtts"]
    surprise = surprise_prediction(
        pick=pick,
        home_pct=home_pct,
        draw_pct=draw_pct,
        away_pct=away_pct,
        home_xg=hx,
        away_xg=ax,
        home_name=home["name"],
        away_name=away["name"],
        home_row=home_row,
        away_row=away_row,
        size=size,
        home_games=home_games,
        away_games=away_games,
        home_players=home_players,
        away_players=away_players,
        kickoff=kickoff,
        derby=derby,
        heavy=heavy,
    )

    match_factors = []
    surprise_tone = "bad" if surprise["level"] == "Yüksek" else "neutral"
    match_factors.append(
        {
            "tone": "good" if over25_pct >= 55 or btts_pct >= 55 else "neutral",
            "text": f"Gol olasılıkları: 1.5 Üst %{over15_pct} | 2.5 Üst %{over25_pct} | 3.5 Üst %{over35_pct} | KG Var %{btts_pct} | İY 0.5 Üst %{ht_over05_pct} | İY KG Var %{ht_btts_pct} | 2Y KG Var %{sh_btts_pct} | Her İki Yarı KG %{both_halves_btts_pct} (xG: {hx}-{ax}).",
        }
    )
    match_factors.append(
        {
            "tone": surprise_tone,
            "text": (
                f"Sürpriz tahmini ({surprise['level']} risk • {surprise['risk']}/100): "
                f"{surprise['label']} | Sürpriz skor: {surprise['score']} (olasılık %{surprise['probability']}). "
                + " ".join(surprise["reasons"][:2])
            ),
        }
    )
    if derby:
        match_factors.append({"tone": "neutral", "text": "Derbi. Kart, tempo ve beraberlik ihtimali normal maça göre yükselir. Sıralama modeli bu maçta daha fazla şaşar."})
    match_factors.extend({"tone": note["tone"], "text": note["text"]} for note in sky_notes)
    travel = travel_note(place_of(away_roster), city)
    if travel:
        match_factors.append(travel)
    history = h2h_note(home_games, away["id"], away["name"])
    if history:
        match_factors.append(history)
    if status.get("state") == "in":
        h_sc = home.get("score") if home.get("score") is not None else "0"
        a_sc = away.get("score") if away.get("score") is not None else "0"
        clock_txt = status.get("shortDetail") or status.get("displayClock") or "Canlı"
        match_factors.insert(
            0,
            {
                "tone": "good",
                "text": f"Canlı skor: {home['name']} {h_sc}-{a_sc} {away['name']} ({clock_txt}). Aşağıdaki okuma maç öncesi verilere dayanır.",
            },
        )
    elif status.get("completed"):
        score = f"{home.get('score')}-{away.get('score')}"
        match_factors.append({"tone": "neutral", "text": f"Maç bitmiş. Skor {score}. Aşağıdaki işaret maç öncesi modeldir."})

    home_factors = []
    home_factors.extend(table_notes(home_row, size))
    home_factors.extend(form_notes(home_games, "ev"))
    if kickoff:
        home_factors.extend(rest_notes(home_games, kickoff))
    home_factors.extend(injury_notes(home_players))
    home_factors.append({"tone": "good", "text": "Ev sahibi. Model bu yüzden gücüne 0,85 ekler."})

    away_factors = []
    away_factors.extend(table_notes(away_row, size))
    away_factors.extend(form_notes(away_games, "deplasman"))
    if kickoff:
        away_factors.extend(rest_notes(away_games, kickoff))
    away_factors.extend(injury_notes(away_players))
    if away_row and home_row and away_row["rank"] + 4 < home_row["rank"]:
        away_factors.append({"tone": "good", "text": "Puan durumunda ev sahibinden belirgin önde. Deplasman olmasına rağmen kağıt üzerinde daha güçlü."})
    elif home_row and away_row and home_row["rank"] + 4 < away_row["rank"]:
        away_factors.append({"tone": "bad", "text": "Puan durumunda ev sahibinin belirgin gerisinde."})

    if pick == "1":
        gap = home_pct - max(draw_pct, away_pct)
    elif pick == "2":
        gap = away_pct - max(draw_pct, home_pct)
    else:
        gap = draw_pct - max(home_pct, away_pct)
    lead = {"1": home_pct, "2": away_pct, "X": draw_pct}[pick]
    if lead >= 65 and gap >= 15:
        confidence = "Yüksek"
    elif lead >= 50:
        confidence = "Orta"
    else:
        confidence = "Düşük"

    when = ""
    if kickoff:
        local = kickoff.astimezone(espn.IST)
        when = local.strftime("%d.%m.%Y %H:%M")

    def public_games(games):
        return [
            {
                "result": game["result"],
                "score": game["score"],
                "opponent": game["opponent"],
                "where": game["where"],
                "date": espn.istanbul(game["date"]).strftime("%d.%m") if game["date"] else "",
            }
            for game in games
        ]

    def public_row(row):
        if not row:
            return None
        return {
            "rank": row["rank"],
            "points": None if row["points"] is None else int(row["points"]),
            "gd": None if row["gd"] is None else int(row["gd"]),
            "played": None if row["played"] is None else int(row["played"]),
            "won": None if row["won"] is None else int(row["won"]),
            "drawn": None if row["drawn"] is None else int(row["drawn"]),
            "lost": None if row["lost"] is None else int(row["lost"]),
        }

    box_stats = match_boxscore(summary, home["id"], away["id"])
    if box_stats:
        h_st, a_st = box_stats["home"], box_stats["away"]
        bits = []
        if h_st.get("possessionpct") and a_st.get("possessionpct"):
            bits.append(f"Topla oynama %{h_st['possessionpct']}-%{a_st['possessionpct']}")
        if h_st.get("totalshots") and a_st.get("totalshots"):
            sot = f" (İsabetli {h_st.get('shotsontarget', '0')}-{a_st.get('shotsontarget', '0')})" if h_st.get("shotsontarget") else ""
            bits.append(f"Şut {h_st['totalshots']}-{a_st['totalshots']}{sot}")
        if h_st.get("woncorners") and a_st.get("woncorners"):
            bits.append(f"Korner {h_st['woncorners']}-{a_st['woncorners']}")
        if bits:
            match_factors.insert(1 if status.get("state") == "in" else 0, {"tone": "neutral", "text": "Maç istatistikleri: " + " | ".join(bits) + "."})

    lineups = lineup_info(summary, home["id"], away["id"])
    if lineups:
        hf = (lineups.get("home") or {}).get("formation")
        af = (lineups.get("away") or {}).get("formation")
        if hf or af:
            match_factors.append({"tone": "good", "text": f"İlk 11 dizilişleri açıklandı: {hf or '?'} vs {af or '?'}."})

    pred_payload = {
        "home": home_pct,
        "draw": draw_pct,
        "away": away_pct,
        "pick": pick,
        "confidence": confidence,
        "score": f"{hs}-{aws}",
        "homeXg": hx,
        "awayXg": ax,
        "over15": over15_pct,
        "over25": over25_pct,
        "over35": over35_pct,
        "btts": btts_pct,
        "htOver05": ht_over05_pct,
        "htBtts": ht_btts_pct,
        "shBtts": sh_btts_pct,
        "bothHalvesBtts": both_halves_btts_pct,
        "surprise": surprise,
    }

    graded_note = None
    league_disp = espn.display_name(league, (header.get("league") or {}).get("name"))
    if not fast and status.get("state") == "pre":
        pred_history.record_prematch(event_id, league, home["name"], away["name"], pred_payload, when=when, league_name=league_disp)
    elif status.get("completed") and home.get("score") is not None and away.get("score") is not None:
        graded_note = pred_history.grade_match(event_id, home.get("score"), away.get("score"))
        if graded_note:
            hit_txt = "TUTTU" if graded_note.get("pickHit") else "TUTMADI"
            match_factors.append(
                {
                    "tone": "good" if graded_note.get("pickHit") else "bad",
                    "text": f"Kayıtlı maç öncesi tahmin ({graded_note.get('pick')} / {graded_note.get('score')}): {hit_txt}.",
                }
            )

    cards_info = card_tendency(derby, home_row, away_row, size, box_stats, heavy)
    mkt_odds = market_odds(summary)

    return {
        "sport": "soccer",
        "league": league,
        "leagueName": espn.display_name(league, (header.get("league") or {}).get("name")),
        "eventId": str(event_id),
        "when": when,
        "status": status.get("state") or "pre",
        "statusText": (
            f"{status.get('shortDetail') or status.get('description') or 'Canlı'} • {home.get('score')}-{away.get('score')}"
            if (status.get("state") == "in" and home.get("score") is not None and away.get("score") is not None)
            else (status.get("shortDetail") or status.get("description") or "")
        ),
        "completed": bool(status.get("completed")),
        "venue": venue.get("fullName") or "",
        "city": city,
        "country": country,
        "home": {
            "id": home["id"],
            "name": home["name"],
            "short": home["short"],
            "logo": home["logo"],
            "score": home.get("score"),
            "table": public_row(home_row),
            "form": public_games(home_games),
            "injuries": home_players,
            "factors": home_factors,
            "power": round(home_power, 2),
        },
        "away": {
            "id": away["id"],
            "name": away["name"],
            "short": away["short"],
            "logo": away["logo"],
            "score": away.get("score"),
            "table": public_row(away_row),
            "form": public_games(away_games),
            "injuries": away_players,
            "factors": away_factors,
            "power": round(away_power, 2),
        },
        "weather": sky,
        "matchFactors": match_factors,
        "news": news_items(summary, home["name"], away["name"]),
        "market": mkt_odds,
        "dataQuality": data_quality(home_row, away_row, home_games, away_games, sky, home_roster, away_roster),
        "comparison": build_comparison(home_power, away_power, home_games, away_games, hx, ax, kickoff),
        "h2h": [] if fast else h2h_history(summary, home["id"], away["id"], home_games, away["name"]),
        "leaders": None if fast else player_leaders(summary, home["id"], away["id"]),
        "momentum": None if fast else match_momentum(box_stats),
        "timeline": match_timeline(summary, home["id"], away["id"]),
        "cards": cards_info,
        "userEntry": pred_history.get_entry(event_id),
        "marketAnalysis": None if fast else market_analysis(mkt_odds, home_pct, draw_pct, away_pct),
        "extendedMarkets": extended_markets(home_pct, draw_pct, away_pct),
        "scoreMatrix": None if fast else score_matrix(hx, ax),
        "simulation": None if fast else monte_carlo(hx, ax, runs=10000),
        "firstGoal": None if fast else first_goal_probs(hx, ax),
        "goalTiming": None if fast else goal_timing(hx, ax),
        "narrative": None if fast else match_narrative(
            home["name"], away["name"], pick, confidence,
            home_pct, draw_pct, away_pct, hx, ax, over25_pct, btts_pct,
            surprise, derby, heavy, cards_info
        ),
        "weights": used_weights,
        "stats": box_stats,
        "lineups": lineups,
        "prediction": pred_payload,
        "surprise": surprise,
        "accuracy": pred_history.stats(),
    }
