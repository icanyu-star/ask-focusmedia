"use strict";

// Both editions read the same small file from the website's own domain.
// The build also includes the last verified close for crawlers and offline readers.
(() => {
  const elements = document.querySelectorAll("[data-stock-quote]");
  if (!elements.length) return;
  const source = new URL("market-quote.json", document.currentScript.src);
  const en = document.documentElement.lang === "en";
  const formatDate = new Intl.DateTimeFormat(en ? "en-GB" : "zh-CN", {
    timeZone: "UTC", year: "numeric", month: en ? "short" : "long", day: "numeric",
  });
  async function update() {
    const response = await fetch(source, {cache: "no-cache"});
    if (!response.ok) return;
    const quote = await response.json();
    if (quote.symbol !== "002027.SZ" || quote.unit !== "CNY_100M" ||
        !/^\d+\.\d{2}$/.test(quote.market_cap_yi) || Number(quote.market_cap_yi) <= 0 ||
        !/^\d+\.\d{2}$/.test(quote.close_cny) || Number(quote.close_cny) <= 0 ||
        !["https://data.eastmoney.com/gzfx/detail/002027.html","https://gu.qq.com/sz002027/gp"].includes(quote.source_url) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(quote.as_of)) return;
    const closeDate = new Date(quote.as_of + "T00:00:00Z");
    if (!Number.isFinite(closeDate.getTime()) || closeDate.toISOString().slice(0, 10) !== quote.as_of ||
        closeDate > new Date() || [0, 6].includes(closeDate.getUTCDay())) return;
    for (const element of elements) {
      const cap = element.querySelector("[data-stock-cap]");
      const date = element.querySelector("[data-stock-date]");
      const price = element.querySelector("[data-stock-price]");
      const citation = element.querySelector("[data-stock-source]");
      if (!price || !cap || !date || !citation || date.dateTime > quote.as_of) continue;
      price.textContent = quote.close_cny;
      citation.href = quote.source_url;
      const billions = cap.dataset.stockUnit === "billion";
      cap.textContent = (Number(quote.market_cap_yi) / (billions ? 10 : 1)).toLocaleString(en ? "en-GB" : "zh-CN", {
        minimumFractionDigits: 2, maximumFractionDigits: 2,
      });
      date.dateTime = quote.as_of;
      date.textContent = formatDate.format(closeDate);
    }
  }
  update().catch(() => { /* The dated, server-rendered close remains visible. */ });
})();
