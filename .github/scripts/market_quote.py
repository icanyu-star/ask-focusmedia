"""Read the published close or refresh it from Tencent's Shenzhen A-share quote."""
import argparse
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import fcntl
import json
import os
from pathlib import Path
import re
from tempfile import NamedTemporaryFile
from urllib.parse import urlencode
from urllib.request import Request, urlopen


SNAPSHOT = Path(__file__).with_name("assets") / "market-quote.json"
QUOTE_FEED = "https://qt.gtimg.cn/q=sz002027"
SOURCE_URL = "https://gu.qq.com/sz002027/gp"
HISTORY_URL = "https://data.eastmoney.com/gzfx/detail/002027.html"
HISTORY_FEED = "https://datacenter-web.eastmoney.com/api/data/v1/get?" + urlencode({
    "reportName": "RPT_VALUEANALYSIS_DET",
    "columns": "SECURITY_CODE,SECUCODE,TRADE_DATE,CLOSE_PRICE,TOTAL_MARKET_CAP,TOTAL_SHARES",
    "filter": '(SECURITY_CODE="002027")', "sortColumns": "TRADE_DATE", "sortTypes": "-1",
    "pageSize": "5", "source": "WEB", "client": "WEB",
})
SHANGHAI = timezone(timedelta(hours=8))


def china_listing_quote(path=SNAPSHOT):
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    if (data["symbol"] != "002027.SZ" or data["unit"] != "CNY_100M"
            or data["source_url"] not in (SOURCE_URL, HISTORY_URL)
            or not re.fullmatch(r"[0-9]+\.[0-9]{2}", data["market_cap_yi"])
            or Decimal(data["market_cap_yi"]) <= 0):
        raise ValueError("Invalid saved market capitalisation")
    # Snapshots written by earlier builds contain only the market capitalisation.
    if "close_cny" in data and not (re.fullmatch(r"[0-9]+\.[0-9]{2}", data["close_cny"])
                                     and Decimal(data["close_cny"]) > 0):
        raise ValueError("Invalid saved closing price")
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
    if int(fields[6]) <= 0:
        raise ValueError("Quote does not identify a traded close")
    return closing_record(stamp.date(), close, cap, shares, SOURCE_URL)


def closing_record(day, close, cap_yi, shares, source):
    if (not all(x.is_finite() for x in (close, cap_yi)) or min(close, cap_yi, shares) <= 0
            or close != close.quantize(Decimal(".01"))
            or abs(close * shares / 100_000_000 - cap_yi) > Decimal(".01")):
        raise ValueError("Market cap does not match the closing price and total shares")
    return {"symbol": "002027.SZ", "as_of": day.isoformat(), "unit": "CNY_100M",
            "close_cny": format(close, ".2f"),
            "market_cap_yi": format(cap_yi.quantize(Decimal(".01"), rounding=ROUND_HALF_UP), ".2f"),
            "source_url": source}


def parse_history(payload, now):
    report = json.loads(payload, parse_float=Decimal)
    if report.get("success") is not True:
        raise ValueError("Missing daily valuation report")
    # The date, unadjusted close, share count and total cap all come from the same row.
    for row in sorted(report["result"]["data"], key=lambda r: r["TRADE_DATE"], reverse=True):
        if row["SECUCODE"] != "002027.SZ" or row["SECURITY_CODE"] != "002027":
            raise ValueError("Unexpected historical security")
        day = datetime.fromisoformat(row["TRADE_DATE"]).date()
        if day.weekday() >= 5 or day > now.date() or (day == now.date() and now.time() < time(15)):
            continue
        return closing_record(day, Decimal(row["CLOSE_PRICE"]), Decimal(row["TOTAL_MARKET_CAP"]) / 100_000_000,
                              int(row["TOTAL_SHARES"]), HISTORY_URL)
    raise ValueError("No completed trading day in the historical report")


def fetch_close():
    candidates = []
    failures = []
    for url, encoding, parse in ((QUOTE_FEED, "gb18030", parse_close), (HISTORY_FEED, "utf-8", parse_history)):
        try:
            request = Request(url, headers={"User-Agent": "Mozilla/5.0", "Accept": "*/*"})
            with urlopen(request, timeout=15) as response:
                payload = response.read(65536).decode(encoding)
            candidates.append(parse(payload, datetime.now(SHANGHAI)))
        except (OSError, ValueError, InvalidOperation, KeyError, IndexError, TypeError) as error:
            failures.append(str(error))
    if not candidates:
        raise ValueError("No verified closing quote: " + " / ".join(failures))
    if len(candidates) == 2 and candidates[0]["as_of"] == candidates[1]["as_of"]:
        if any(candidates[0][key] != candidates[1][key] for key in ("close_cny", "market_cap_yi")):
            raise ValueError("Closing sources disagree for the same trading day")
    return max(candidates, key=lambda q: (q["as_of"], q["source_url"] == HISTORY_URL))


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
