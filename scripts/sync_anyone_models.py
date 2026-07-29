#!/usr/bin/env python3
import json
import os
import re
import subprocess
import sys
import urllib.request


CHANNEL_ID = int(os.environ.get("ANYONE_CHANNEL_ID", "1"))
MARKUP = float(os.environ.get("ANYONE_PRICE_MARKUP", "1.2"))
POSTGRES_CONTAINER = os.environ.get("POSTGRES_CONTAINER", "new-api-postgres")
APP_CONTAINER = os.environ.get("APP_CONTAINER", "new-api")
DATABASE = os.environ.get("POSTGRES_DB", "new-api")
DATABASE_USER = os.environ.get("POSTGRES_USER", "newapi")
ANYONE_MODELS_DOC_URL = os.environ.get(
    "ANYONE_MODELS_DOC_URL",
    "https://docs.anyone.ai/models.md",
)
DEEPSEEK_PRICING_URL = os.environ.get(
    "DEEPSEEK_PRICING_URL",
    "https://api-docs.deepseek.com/quick_start/pricing",
)

# Anyone's public pricing page can lag behind /v1/models. Keep a conservative
# fallback for currently returned DeepSeek V4 models until Anyone publishes them.
DEFAULT_DEEPSEEK_V4_PRICES = {
    "deepseek-v4-flash": {
        "input": 0.14,
        "output": 0.28,
        "cache_read": 0.014,
    },
    "deepseek-v4-pro": {
        "input": 0.435,
        "output": 0.87,
        "cache_read": 0.0435,
    },
}


def run(cmd, *, input_text=None, check=True):
    result = subprocess.run(
        cmd,
        input=input_text,
        text=True,
        capture_output=True,
        check=False,
    )
    if check and result.returncode != 0:
        raise RuntimeError(
            f"command failed: {' '.join(cmd)}\nstdout={result.stdout}\nstderr={result.stderr}"
        )
    return result.stdout


def psql(sql):
    return run(
        [
            "docker",
            "exec",
            "-i",
            POSTGRES_CONTAINER,
            "psql",
            "-U",
            DATABASE_USER,
            "-d",
            DATABASE,
            "-At",
            "-F",
            "\t",
        ],
        input_text=sql,
    )


def hex_text(value):
    return bytes.fromhex(value).decode("utf-8") if value else ""


def sql_literal(value):
    return "'" + str(value).replace("'", "''") + "'"


def fetch_json(url, headers=None):
    req = urllib.request.Request(url, headers=headers or {})
    with urllib.request.urlopen(req, timeout=30) as response:
        return json.loads(response.read().decode("utf-8"))


def fetch_text(url):
    with urllib.request.urlopen(url, timeout=30) as response:
        return response.read().decode("utf-8")


def normalize_models(models):
    seen = set()
    normalized = []
    for model in models:
        model = str(model).strip()
        if not model or model in seen:
            continue
        seen.add(model)
        normalized.append(model)
    return normalized


def parse_anyone_prices(markdown):
    prices = {}
    for line in markdown.splitlines():
        if not line.startswith("| `"):
            continue
        cells = [cell.strip() for cell in line.split("|")[1:-1]]
        if len(cells) < 5:
            continue
        model_match = re.search(r"`([^`]+)`", cells[0])
        if not model_match:
            continue

        def money(raw):
            if not raw or raw == "—":
                return None
            match = re.search(r"([0-9]+(?:\.[0-9]+)?)", raw)
            return float(match.group(1)) if match else None

        input_price = money(cells[1])
        output_price = money(cells[2])
        if input_price is None or output_price is None:
            continue
        prices[model_match.group(1)] = {
            "input": input_price,
            "output": output_price,
            "cache_read": money(cells[3]),
            "cache_write": money(cells[4]),
        }
    return prices


def parse_deepseek_v4_prices(html):
    def row_prices(label):
        match = re.search(
            label + r".*?<td>\$([0-9.]+).*?</td><td>\$([0-9.]+)",
            html,
            flags=re.IGNORECASE | re.DOTALL,
        )
        if not match:
            return None
        return float(match.group(1)), float(match.group(2))

    cache_hit = row_prices(r"1M INPUT TOKENS \(CACHE HIT\)")
    cache_miss = row_prices(r"1M INPUT TOKENS \(CACHE MISS\)")
    output = row_prices(r"1M OUTPUT TOKENS")
    if not cache_hit or not cache_miss or not output:
        raise ValueError("DeepSeek V4 pricing table not found")
    return {
        "deepseek-v4-flash": {
            "input": cache_miss[0],
            "output": output[0],
            "cache_read": cache_hit[0],
        },
        "deepseek-v4-pro": {
            "input": cache_miss[1],
            "output": output[1],
            "cache_read": cache_hit[1],
        },
    }


def fetch_deepseek_v4_prices():
    try:
        return parse_deepseek_v4_prices(fetch_text(DEEPSEEK_PRICING_URL))
    except Exception as exc:
        print(f"DeepSeek V4 pricing fallback used: {exc}", file=sys.stderr)
        return DEFAULT_DEEPSEEK_V4_PRICES


def build_price_maps(prices):
    model_ratio = {}
    completion_ratio = {}
    cache_ratio = {}
    create_cache_ratio = {}

    for model, price in prices.items():
        input_price = price["input"]
        output_price = price["output"]
        if input_price <= 0:
            model_ratio[model] = 0
            completion_ratio[model] = 1
            continue
        model_ratio[model] = round(input_price * MARKUP / 2, 8)
        completion_ratio[model] = round(output_price / input_price, 8)
        if price.get("cache_read") is not None:
            cache_ratio[model] = round(price["cache_read"] / input_price, 8)
        if price.get("cache_write") is not None:
            create_cache_ratio[model] = round(price["cache_write"] / input_price, 8)

    return {
        "ModelRatio": model_ratio,
        "CompletionRatio": completion_ratio,
        "CacheRatio": cache_ratio,
        "CreateCacheRatio": create_cache_ratio,
    }


def load_channel():
    row = psql(
        f"""
        select
          encode(convert_to(coalesce(key, ''), 'UTF8'), 'hex'),
          encode(convert_to(coalesce(base_url, ''), 'UTF8'), 'hex'),
          encode(convert_to(coalesce("group", ''), 'UTF8'), 'hex'),
          encode(convert_to(coalesce(models, ''), 'UTF8'), 'hex'),
          encode(convert_to(coalesce(settings, ''), 'UTF8'), 'hex')
        from channels
        where id = {CHANNEL_ID};
        """
    ).strip()
    if not row:
        raise RuntimeError(f"channel {CHANNEL_ID} not found")
    key_hex, base_url_hex, group_hex, models_hex, settings_hex = row.split("\t")
    key = next((line.strip() for line in hex_text(key_hex).splitlines() if line.strip()), "")
    if not key:
        raise RuntimeError(f"channel {CHANNEL_ID} has no key")
    return {
        "key": key,
        "base_url": hex_text(base_url_hex).rstrip("/") or "https://api.anyone.ai",
        "groups": normalize_models(hex_text(group_hex).split(",")),
        "models": normalize_models(hex_text(models_hex).split(",")),
        "settings": json.loads(hex_text(settings_hex) or "{}"),
    }


def load_options():
    rows = psql(
        """
        select key, encode(convert_to(coalesce(value, ''), 'UTF8'), 'hex')
        from options
        where key in ('ModelRatio','CompletionRatio','CacheRatio','CreateCacheRatio');
        """
    ).splitlines()
    options = {}
    for row in rows:
        if not row.strip():
            continue
        if "\t" not in row:
            continue
        key, value_hex = row.split("\t", 1)
        try:
            options[key] = json.loads(hex_text(value_hex) or "{}")
        except json.JSONDecodeError:
            options[key] = {}
    return options


def fetch_upstream_model_ids(channel):
    data = fetch_json(
        channel["base_url"] + "/v1/models",
        headers={"Authorization": "Bearer " + channel["key"]},
    )
    return normalize_models(item.get("id") for item in data.get("data", []))


def restart_app():
    run(["docker", "restart", APP_CONTAINER])


def main():
    channel = load_channel()
    upstream_models = fetch_upstream_model_ids(channel)
    if not upstream_models:
        raise RuntimeError("upstream returned no models")

    settings = dict(channel["settings"])
    settings["upstream_model_update_check_enabled"] = True
    settings["upstream_model_update_auto_sync_enabled"] = True
    settings["upstream_model_update_last_detected_models"] = []
    settings["upstream_model_update_last_removed_models"] = []

    prices = parse_anyone_prices(fetch_text(ANYONE_MODELS_DOC_URL))
    prices.update(fetch_deepseek_v4_prices())
    price_maps = build_price_maps(prices)
    options = load_options()
    options_changed = False
    for key, updates in price_maps.items():
        current = dict(options.get(key, {}))
        next_value = dict(current)
        next_value.update(updates)
        if current != next_value:
            options_changed = True
        options[key] = next_value

    models_changed = channel["models"] != upstream_models
    settings_changed = channel["settings"] != settings
    if not models_changed and not settings_changed and not options_changed:
        print(f"Anyone models already current: {len(upstream_models)} models")
        return

    groups = channel["groups"] or ["default"]
    model_csv = ",".join(upstream_models)
    test_model = "gpt-5.4" if "gpt-5.4" in upstream_models else upstream_models[0]

    values = []
    for group in groups:
        for model in upstream_models:
            values.append(
                "("
                + ",".join(
                    [
                        sql_literal(group),
                        sql_literal(model),
                        str(CHANNEL_ID),
                        "true",
                        "0",
                        "0",
                        "NULL",
                    ]
                )
                + ")"
            )

    sql = [
        "BEGIN;",
        (
            "update channels set "
            f"models = {sql_literal(model_csv)}, "
            "model_mapping = '{}', "
            f"test_model = {sql_literal(test_model)}, "
            f"settings = {sql_literal(json.dumps(settings, ensure_ascii=False, separators=(',', ':')))} "
            f"where id = {CHANNEL_ID};"
        ),
        f"delete from abilities where channel_id = {CHANNEL_ID};",
        (
            'insert into abilities ("group", model, channel_id, enabled, priority, weight, tag) values\n'
            + ",\n".join(values)
            + ";"
        ),
    ]
    for key in ("ModelRatio", "CompletionRatio", "CacheRatio", "CreateCacheRatio"):
        sql.append(
            "insert into options (key, value) values "
            f"({sql_literal(key)}, {sql_literal(json.dumps(options[key], sort_keys=True, separators=(',', ':')))}) "
            "on conflict (key) do update set value = excluded.value;"
        )
    sql.append("COMMIT;")

    psql("\n".join(sql))
    restart_app()
    print(
        "Anyone models synced: "
        f"{len(channel['models'])} -> {len(upstream_models)} models, "
        f"groups={','.join(groups)}, restarted={APP_CONTAINER}"
    )


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"Anyone model sync failed: {exc}", file=sys.stderr)
        sys.exit(1)
