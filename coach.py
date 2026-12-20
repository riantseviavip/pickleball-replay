"""Opt-in OpenAI Responses adapter. Only numeric rally summaries are accepted."""
import http.client
import json

MODEL = "gpt-5.4-mini"
PERCENT = {"cover", "near", "level", "pair", "wide", "narrow", "transition"}
COUNTS = {"shots", "winners", "errors"}
INSTRUCTIONS = """Ты тренер по парному пиклболу. Отвечай по-русски простым текстом.
Даны только числовые сводки по игрокам A1, A2, B1, B2 в этом порядке.
duration — секунды, demo — учебная сцена. cover — процент времени с позицией,
near — процент наблюдений около линии кухни, transition — в переходной зоне,
pair — процент времени с обеими позициями пары, level — доля совместных
наблюдений с разницей глубины до 1 м, wide — больше 1,5 м, narrow — сближение.
shots, winners, errors — только помеченные удары, выигрыши и ошибки. Ноль
не доказывает отсутствие события. null означает нет наблюдений.
Дай каждой паре одно наблюдение с цифрами. Затем по одному совету каждому
игроку и одно упражнение с проверяемой целью. При cover или pair меньше 55%
воздержись от соответствующих выводов. Для короткой записи укажи ограничения.
Не придумывай счёт, рейтинг, нарушения, технику, траекторию и исход розыгрыша.
Ты не видел видео. До 250 слов, без Markdown."""


def valid_summary(value):
    if type(value) is not dict or set(value) != {"duration", "demo", "players"}:
        return False
    if type(value["duration"]) not in (int, float) or not 0 < value["duration"] < 2**53:
        return False
    players = value["players"]
    if type(value["demo"]) is not bool or type(players) is not list or len(players) != 4:
        return False
    for player in players:
        if type(player) is not dict or set(player) != PERCENT | COUNTS:
            return False
        for k, n in player.items():
            if n is None and k in PERCENT:
                continue
            if type(n) is not int or not 0 <= n <= (100 if k in PERCENT else 2**31-1):
                return False
    return True


class CoachError(Exception):
    pass


def coach(summary, key, model):
    """One call to a fixed HTTPS host, without redirects or automatic retries."""
    if not valid_summary(summary):
        raise CoachError("Проверь состав сводки.")
    payload = dict(model=model, store=False, max_output_tokens=1200,
                   instructions=INSTRUCTIONS, input=json.dumps(summary, allow_nan=False))
    conn = http.client.HTTPSConnection("api.openai.com", timeout=60)
    try:
        conn.request("POST", "/v1/responses", json.dumps(payload).encode(),
                     {"Authorization": "Bearer " + key, "Content-Type": "application/json"})
        res = conn.getresponse()
        if res.status != 200:
            msg = {401: "Проверь API-ключ и перезапусти программу.",
                   403: "У ключа нет доступа. Проверь права проекта.",
                   404: "Модель недоступна. Проверь OPENAI_MODEL.",
                   429: "Проверь баланс OpenAI API и лимит запросов."}
            raise CoachError(msg.get(res.status, "OpenAI API вернул ошибку. Проверь настройки модели."))
        data = json.loads(res.read())
        answer = "\n".join(part["text"] for item in data.get("output", [])
                           if item.get("type") == "message" for part in item.get("content", [])
                           if part.get("type") == "output_text").strip()
        if data.get("status") != "completed" or not answer:
            raise CoachError("Нет полного ответа. Автоматического повтора не будет.")
        return answer
    finally:
        conn.close()
