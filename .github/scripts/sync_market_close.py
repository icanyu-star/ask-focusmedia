"""Publish a verified Shenzhen close in the JSON and HTML of each preview edition."""
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
import json
from pathlib import Path
import re

from market_quote import china_listing_quote, fetch_close


PAGES = (
    "index.html", "en/index.html", "v2/index.html", "en/v2/index.html",
    "v2/network/cn/index.html", "en/v2/network/china/index.html",
)
DATE_FIELD = re.compile(r'(<time data-stock-date) datetime="([^"]+)">[^<]*(</time>)')
CAP_FIELD = re.compile(r'(<strong data-stock-cap(?: data-stock-unit="(billion)")?>)[^<]*(</strong>)')


def render_close(html, quote):
    when = date.fromisoformat(quote["as_of"])
    cap = Decimal(quote["market_cap_yi"])
    language = re.search(r'<html\b[^>]*\blang="(en|zh-CN)"', html)
    dates = list(DATE_FIELD.finditer(html))
    amounts = list(CAP_FIELD.finditer(html))
    if not language or len(dates) != 1 or len(amounts) != 1:
        raise ValueError("Expected one dated listing quote on the page")
    if dates[0][2] > quote["as_of"]:
        raise ValueError("Refusing to replace a newer published closing date")
    label = (f"{when.day} {when:%b %Y}" if language[1] == "en"
             else f"{when.year}年{when.month}月{when.day}日")
    if amounts[0][2] == "billion":
        cap /= 10
    amount = cap.quantize(Decimal(".01"), rounding=ROUND_HALF_UP)
    html = DATE_FIELD.sub(lambda m: f'{m[1]} datetime="{when.isoformat()}">{label}{m[3]}', html)
    return CAP_FIELD.sub(lambda m: f"{m[1]}{amount:,.2f}{m[3]}", html)


def publish():
    snapshots = sorted(Path("weixin").glob("global-preview*/v2/assets/market-quote.json"))
    if not snapshots:
        raise ValueError("No market quote snapshots found")
    quote = fetch_close()
    changes = {}
    for snapshot in snapshots:
        previous = china_listing_quote(snapshot)
        if previous["as_of"] > quote["as_of"]:
            raise ValueError(f"Source returned an older close than {snapshot}")
        changes[snapshot] = json.dumps(quote, indent=2) + "\n"
        edition = snapshot.parents[2]
        for rel in PAGES:
            page = edition / rel
            changes[page] = render_close(page.read_text(encoding="utf-8"), quote)
    for path, content in changes.items():
        if path.read_text(encoding="utf-8") != content:
            path.write_text(content, encoding="utf-8")
    print(f'{quote["as_of"]} close: {quote["market_cap_yi"]} (CNY 100 million), '
          f'{len(snapshots)} previews checked')


if __name__ == "__main__":
    publish()
