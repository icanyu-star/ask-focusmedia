"use strict";

(() => {
  const listings = document.querySelectorAll("[data-stock-quote]");
  if (!listings.length) return;

  const snapshot = new URL("market-quote.json", document.currentScript.src);
  const tencent = "https://gu.qq.com/sz002027/gp";
  const eastmoney = "https://data.eastmoney.com/gzfx/detail/002027.html";
  const english = document.documentElement.lang === "en";
  const locale = english ? "en-GB" : "zh-CN";
  const formatDate = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC", year: "numeric", month: english ? "short" : "long", day: "numeric",
  });
  const formatCap = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });

  // Compare all quote timestamps in Shenzhen time, including for overseas readers.
  function chinaTime() {
    return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 19);
  }

  function validDay(day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
    const date = new Date(day + "T00:00:00Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day &&
      date.getUTCDay() > 0 && date.getUTCDay() < 6;
  }

  function positiveAmount(value) {
    return /^\d+(?:\.\d{1,2})?$/.test(value) && Number.isFinite(Number(value)) && Number(value) > 0;
  }

  function parseMarket(fields) {
    if (!fields || fields[2] !== "002027" || fields[82] !== "CNY" ||
        !positiveAmount(fields[3]) || !positiveAmount(fields[45]) || !(Number(fields[6]) > 0)) return;
    const stamp = fields[30];
    if (!/^\d{14}$/.test(stamp)) return;
    const day = stamp.slice(0, 4) + "-" + stamp.slice(4, 6) + "-" + stamp.slice(6, 8);
    const time = stamp.slice(8, 10) + ":" + stamp.slice(10, 12) + ":" + stamp.slice(12);
    const now = chinaTime();
    if (!validDay(day) || !/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(time) ||
        day + "T" + time > now || time < "09:25:00") return;
    const closed = time >= "15:00:00";
    if (!closed && day !== now.slice(0, 10)) return;

    // Tencent 45 is total cap in CNY 100 million, 73 is total shares (not float).
    const shares = Number(fields[73]);
    const price = Number(fields[3]);
    const cap = Number(fields[45]);
    if (!Number.isSafeInteger(shares) || shares <= 0 ||
        Math.abs(price * shares / 100000000 - cap) > 0.01) return;
    return {day, time: closed ? "" : time, price, cap, url: tencent};
  }

  function show(quote) {
    const {day, time, price, cap, url} = quote;
    const dateText = formatDate.format(new Date(day + "T00:00:00Z"));
    const prefix = time ? (english ? "As of" : "截至") : (english ? "Close" : "收盘");
    const clock = time ? " " + time.slice(0, 5) + (english ? " UTC+8" : " 北京时间") : "";
    for (const listing of listings) {
      const date = listing.querySelector("[data-stock-date]");
      const amount = listing.querySelector("[data-stock-cap]");
      const value = listing.querySelector("[data-stock-price]");
      const citation = listing.querySelector("[data-stock-source]");
      if (!date || !amount || !value || !citation) continue;
      // A late snapshot or an older tick must never replace a newer price.
      const rank = day + "T" + (time || "23:59:59");
      const previous = listing.dataset.quoteRank || date.dateTime + "T23:59:59";
      if (rank < previous) continue;
      listing.dataset.quoteRank = rank;
      date.dateTime = time ? day + "T" + time + "+08:00" : day;
      date.textContent = dateText + clock;
      citation.firstChild.textContent = prefix + " ";
      citation.href = url;
      citation.title = time ? (english ? "Tencent Finance" : "腾讯证券行情") :
        (english ? "View closing data" : "查看收盘行情");
      const liveLink = listing.querySelector("[data-stock-live]");
      if (liveLink) liveLink.hidden = url === tencent;
      value.previousElementSibling.textContent = time ? (english ? "Share price" : "股价") :
        (english ? "Closing price" : "收盘价");
      value.textContent = price.toFixed(2);
      amount.textContent = formatCap.format(amount.dataset.stockUnit === "billion" ? cap / 10 : cap);
    }
  }

  async function read(url, json) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(url, {
        cache: "no-store", referrerPolicy: "no-referrer", credentials: "omit", signal: controller.signal,
      });
      if (!response.ok) return;
      return await (json ? response.json() : response.text());
    } catch {
      // Keep the dated, server-rendered close if a network or data provider is unavailable.
      return;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function updateSnapshot() {
    const data = await read(snapshot, true);
    if (!data || data.symbol !== "002027.SZ" || data.unit !== "CNY_100M" ||
        ![eastmoney, tencent].includes(data.source_url) ||
        !positiveAmount(data.close_cny) || !positiveAmount(data.market_cap_yi) ||
        !validDay(data.as_of) || data.as_of + "T15:00:00" > chinaTime()) return;
    show({day: data.as_of, time: "", price: Number(data.close_cny),
          cap: Number(data.market_cap_yi), url: data.source_url});
  }

  let updating = false;
  async function refresh() {
    if (document.hidden || updating) return;
    updating = true;
    try {
      // Read the quote as plain data. Never execute a third-party script.
      const text = await read("https://qt.gtimg.cn/q=sz002027", false);
      const match = text && /^v_sz002027="([^"]+)";$/.exec(text.trim());
      let quote = parseMarket(match && match[1].split("~"));
      if (!quote) {
        const daily = await read("https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sz002027,day,,,2,", true);
        quote = parseMarket(daily?.data?.sz002027?.qt?.sz002027);
      }
      if (quote) show(quote);
      else if (!document.hidden) await updateSnapshot();
    } finally {
      updating = false;
    }
  }

  updateSnapshot();
  refresh();
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("pageshow", event => { if (event.persisted) refresh(); });
  setInterval(() => {
    const now = chinaTime();
    const hhmm = now.slice(11, 16);
    if (validDay(now.slice(0, 10)) && hhmm >= "09:25" && hhmm <= "15:10" &&
        (hhmm <= "11:31" || hhmm >= "13:00")) refresh();
  }, 60000);
})();
