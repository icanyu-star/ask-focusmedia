"""Publish a verified Shenzhen close in the JSON and HTML of each preview edition."""
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
import json
from pathlib import Path
import re

from market_quote import SOURCE_URL, china_listing_quote, fetch_close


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
    en = language[1] == "en"
    price = quote["close_cny"]
    if "data-stock-price" not in html:
        marker = '<div class="listing-value">'
        if html.count(marker) != 1:
            raise ValueError("Expected one market-cap row")
        price_label, unit = ("Closing price", "RMB/share") if en else ("收盘价", "元/股")
        row = f'<div class="listing-value"><span>{price_label}</span> <strong data-stock-price>{price}</strong> {unit}</div>'
        html = html.replace(marker, row + marker)
    html, price_count = re.subn(r'(<strong data-stock-price>)[^<]*(</strong>)',
                                lambda m: m[1] + price + m[2], html)
    if price_count != 1:
        raise ValueError("Expected one closing price on the page")
    title = "View closing data" if en else "查看收盘行情"
    html, source_count = re.subn(r'(<a class="listing-source" data-stock-source) href="[^"]+" title="[^"]+"',
                                 lambda m: f'{m[1]} href="{quote["source_url"]}" title="{title}"', html)
    if source_count != 1:
        raise ValueError("Missing source link for the closing quote")
    if 'data-stock-live' not in html:
        live = "Latest quote" if en else "查看最新行情"
        start = html.index('<a class="listing-source" data-stock-source')
        end = html.index('</a>', start) + len('</a>')
        html = html[:end] + f' <a class="listing-source" data-stock-live href="{SOURCE_URL}">{live} ↗</a>' + html[end:]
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
