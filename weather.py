import json
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

from macanaliz.cache import get as cache_get
from macanaliz.cache import put as cache_put

UTC = timezone.utc

CODES = {
    0: "Açık",
    1: "Çoğunlukla açık",
    2: "Parçalı bulutlu",
    3: "Kapalı",
    45: "Sisli",
    48: "Kırağılı sis",
    51: "Hafif çisenti",
    53: "Çisenti",
    55: "Yoğun çisenti",
    61: "Hafif yağmur",
    63: "Yağmur",
    65: "Şiddetli yağmur",
    71: "Hafif kar",
    73: "Kar",
    75: "Yoğun kar",
    80: "Hafif sağanak",
    81: "Sağanak",
    82: "Şiddetli sağanak",
    85: "Kar sağanağı",
    95: "Gök gürültülü fırtına",
    96: "Dolulu fırtına",
    99: "Şiddetli dolu fırtınası",
}


def _get(url, ttl=1800, refresh=False):
    if not refresh:
        hit = cache_get(url, ttl)
        if hit is not None:
            return hit
    req = urllib.request.Request(url, headers={"User-Agent": "MacAnaliz/1.0"})
    with urllib.request.urlopen(req, timeout=20) as response:
        data = json.loads(response.read().decode("utf-8"))
    cache_put(url, data)
    return data


def geocode(city, country=""):
    if not city:
        return None
    query = urllib.parse.urlencode(
        {"name": city, "count": 5, "language": "tr", "format": "json"}
    )
    data = _get(f"https://geocoding-api.open-meteo.com/v1/search?{query}", ttl=7 * 86400)
    results = data.get("results") or []
    if not results:
        return None
    country_key = (country or "").lower()
    for item in results:
        blob = f"{item.get('country') or ''} {item.get('country_code') or ''}".lower()
        if country_key and (country_key[:4] in blob or blob[:4] in country_key):
            return item
    return results[0]


def _label(code):
    code = int(code or 0)
    if code in CODES:
        return CODES[code]
    if 50 <= code <= 59:
        return "Çisenti"
    if 60 <= code <= 69:
        return "Yağmur"
    if 70 <= code <= 79:
        return "Kar"
    if 80 <= code <= 84:
        return "Sağanak"
    if code >= 95:
        return "Fırtına"
    return "Bulutlu"


def at_kickoff(city, country, kickoff_iso, refresh=False):
    if not kickoff_iso:
        return None
    kick = datetime.fromisoformat(kickoff_iso.replace("Z", "+00:00")).astimezone(UTC)
    if kick.minute >= 30:
        kick = (kick + timedelta(hours=1)).replace(minute=0, second=0, microsecond=0)
    else:
        kick = kick.replace(minute=0, second=0, microsecond=0)

    place = geocode(city, country)
    if not place:
        return {"ok": False, "reason": f"{city} için konum bulunamadı"}
    day = kick.date()
    params = {
        "latitude": place["latitude"],
        "longitude": place["longitude"],
        "hourly": "temperature_2m,precipitation,wind_speed_10m,weather_code,relative_humidity_2m",
        "timezone": "UTC",
        "wind_speed_unit": "kmh",
    }
    today = datetime.now(UTC).date()
    if day < today - timedelta(days=1):
        params["start_date"] = day.isoformat()
        params["end_date"] = day.isoformat()
        base = "https://archive-api.open-meteo.com/v1/archive"
    else:
        params["forecast_days"] = 16
        base = "https://api.open-meteo.com/v1/forecast"
    try:
        data = _get(base + "?" + urllib.parse.urlencode(params), ttl=1800, refresh=refresh)
    except Exception:
        return {"ok": False, "reason": "Hava verisi alınamadı"}
    hourly = data.get("hourly") or {}
    times = hourly.get("time") or []
    target = kick.strftime("%Y-%m-%dT%H:00")
    if target not in times:
        return {
            "ok": False,
            "reason": "Maç saati hava aralığının dışında",
            "place": place.get("name") or city,
        }
    index = times.index(target)
    code = (hourly.get("weather_code") or [0])[index]
    temp = (hourly.get("temperature_2m") or [None])[index]
    wind = (hourly.get("wind_speed_10m") or [None])[index]
    rain = (hourly.get("precipitation") or [0])[index] or 0
    humid = (hourly.get("relative_humidity_2m") or [None])[index]
    return {
        "ok": True,
        "place": place.get("name") or city,
        "country": place.get("country") or country,
        "temperature": temp,
        "wind": wind,
        "precipitation": rain,
        "humidity": humid,
        "code": code,
        "label": _label(code),
    }


def factors(report):
    if not report or not report.get("ok"):
        text = (report or {}).get("reason") or "Hava durumu alınamadı"
        return [{"tone": "neutral", "text": text}]
    notes = []
    temp = report.get("temperature")
    wind = report.get("wind") or 0
    rain = report.get("precipitation") or 0
    code = int(report.get("code") or 0)
    label = report.get("label")
    if temp is not None:
        notes.append(
            {
                "tone": "neutral",
                "text": f"Maç saatinde {report['place']}: {label}, {temp:.0f}°C, rüzgar {wind:.0f} km/s, yağış {rain:.1f} mm.",
            }
        )
    if code in (45, 48):
        notes.append({"tone": "bad", "text": "Sis görüşü düşürür; uzun pas ve kaleci çıkışı zorlaşır."})
    if rain >= 4 or code in (65, 82, 75):
        notes.append(
            {
                "tone": "bad",
                "text": "Şiddetli yağış zemini kayganlaştırır, top kontrolü ve duran toplar bozulur. Gol beklentisi düşer, beraberlik payı artar.",
            }
        )
    elif rain >= 0.4 or code in (61, 63, 80, 81, 51, 53, 55):
        notes.append({"tone": "bad", "text": "Yağmur teknik oyunu yavaşlatır ve basit hataları artırır."})
    if code in (71, 73, 75, 85) or (code >= 70 and code < 80):
        notes.append({"tone": "bad", "text": "Kar tempoyu ve zemin güvenini düşürür. Sonuç daha rastlantısal olur."})
    if code >= 95:
        notes.append({"tone": "bad", "text": "Fırtına maçı bölebilir veya erteleme riski doğurur."})
    if wind >= 50:
        notes.append({"tone": "bad", "text": f"Çok sert rüzgar ({wind:.0f} km/s) orta açılışlarını ve uzak şutları saptırır."})
    elif wind >= 35:
        notes.append({"tone": "bad", "text": f"Rüzgar {wind:.0f} km/s. Yüksek top ve korner kalitesi düşer."})
    if temp is not None and temp >= 31:
        notes.append({"tone": "bad", "text": f"{temp:.0f}°C sıcaklık ikinci yarıda tempoyu ve pres kalitesini düşürür."})
    elif temp is not None and temp <= 6:
        notes.append({"tone": "bad", "text": f"{temp:.0f}°C soğuk. Kas sakatlığı riski artar, top daha hızlı seker."})
    elif temp is not None and 11 <= temp <= 22 and rain < 0.3 and wind < 28 and code < 45:
        notes.append({"tone": "good", "text": "Isı, rüzgar ve yağış oyunu bozacak düzeyde değil. Hava tarafsızdan olumlu."})
    humid = report.get("humidity")
    if humid is not None and humid >= 90 and temp is not None and temp >= 24:
        notes.append({"tone": "bad", "text": "Yüksek nem sıcaklığı daha ağır hissettirir. Kondisyonu iyi olan taraf avantajlı."})
    return notes
