"""Read the published close or refresh it from Tencent's Shenzhen A-share quote."""
import argparse
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
import fcntl
import json
import os
from pathlib import Path
import re
from tempfile import NamedTemporaryFile
from urllib.request import urlopen


SNAPSHOT = Path(__file__).with_name("assets") / "market-quote.json"
QUOTE_FEED = "https://qt.gtimg.cn/q=sz002027"
SOURCE_URL = "https://gu.qq.com/sz002027/gp"
SHANGHAI = timezone(timedelta(hours=8))


def china_listing_quote(path=SNAPSHOT):
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    if (data["symbol"] != "002027.SZ" or data["unit"] != "CNY_100M"
            or data["source_url"] != SOURCE_URL
            or not re.fullmatch(r"[0-9]+\.[0-9]{2}", data["market_cap_yi"])
            or Decimal(data["market_cap_yi"]) <= 0):
        raise ValueError("Invalid saved market capitalisation")
    date.fromisoformat(data["as_of"])
    return data


def parse_close(payload, now):
    match = re.fullmatch(r'v_sz002027="([^"]+)";', payload.strip())
    if not match:
        raise ValueError("Unexpected quote response")
    fields = match[1].split("~")
    if (len(fields) < 83 or fields[2] != "002027" or fields[82] != "CNY"
            or not re.fullmatch(r"[0-9]{14}", fields[30])):
        raise ValueError("Unexpected symbol, currency or quote format")
    stamp = datetime.strptime(fields[30], "%Y%m%d%H%M%S").replace(tzinfo=SHANGHAI)
    if stamp > now or stamp.weekday() >= 5 or stamp.time() < time(15):
        raise ValueError("Quote does not identify a completed Shenzhen trading day")
    # Tencent field 45 is total market cap in RMB 100 million. Field 44 is float.
    cap = Decimal(fields[45])
    close = Decimal(fields[3])
    shares = int(fields[73])  # Total shares outstanding on the same quote.
    if (not cap.is_finite() or not close.is_finite() or min(cap, close, shares) <= 0
            or int(fields[6]) <= 0 or abs(close * shares / 100_000_000 - cap) > Decimal("0.01")):
        raise ValueError("Total market cap does not match close and outstanding shares")
    return {"symbol": "002027.SZ", "as_of": stamp.date().isoformat(),
            "unit": "CNY_100M", "market_cap_yi": format(cap, ".2f"), "source_url": SOURCE_URL}


def fetch_close():
    with urlopen(QUOTE_FEED, timeout=15) as response:
        return parse_close(response.read(16384).decode("gb18030"), datetime.now(SHANGHAI))


def refresh(path):
    quote = fetch_close()
    # Serialize the compare-and-replace so a delayed job cannot undo a newer close.
    directory = os.open(path.parent, os.O_RDONLY)
    try:
        fcntl.flock(directory, fcntl.LOCK_EX)
        previous = china_listing_quote(path)
        if previous and (previous["as_of"] > quote["as_of"] or previous == quote):
            return previous
        with NamedTemporaryFile("w", dir=path.parent, encoding="utf-8", delete=False) as temp:
            name = Path(temp.name)
            try:
                json.dump(quote, temp, indent=2)
                temp.write("\n")
                temp.flush()
                os.fchmod(temp.fileno(), 0o644)
                os.replace(name, path)
            finally:
                name.unlink(missing_ok=True)
        return quote
    finally:
        os.close(directory)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=SNAPSHOT, help="Site's market-quote.json file")
    args = parser.parse_args()
    latest = refresh(args.output)
    print(f'{latest["symbol"]} {latest["as_of"]} 收盘总市值 {latest["market_cap_yi"]} 亿元人民币')
