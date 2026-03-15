// ============================================================
// PAGE SPEED TRACKER – Google Apps Script
// Měří rychlost domény každou neděli a ukládá do Google Sheets
// ============================================================

// ─── KONFIGURACE ────────────────────────────────────────────
const CONFIG = {
  // URL domény ke sledování (bez lomítka na konci)
  URL: "https://www.shopea.cz",

  // E-mail pro upozornění (může být více, odděleno čárkou)
  ALERT_EMAIL: "tvuj@email.cz",

  // Práh pro upozornění – odchylka skóre výkonu (0–100)
  // Pokud skóre klesne o víc než THRESHOLD bodů oproti průměru → alert
  THRESHOLD_SCORE: 10,

  // Práh pro LCP v ms (pokud vzroste o víc než X ms → alert)
  THRESHOLD_LCP_MS: 500,

  // PageSpeed Insights API klíč (volitelné – bez klíče je limit 25 req/den)
  // Získáš na: https://console.cloud.google.com/ → APIs → PageSpeed Insights API
  API_KEY: "",

  // Název listu pro data
  SHEET_NAME: "PageSpeed Data",

  // Název listu pro shrnutí / dashboard
  SUMMARY_SHEET: "Dashboard",
};

// ─── HLAVNÍ FUNKCE – spouští se každou neděli ───────────────
function runWeeklyCheck() {
  try {
    Logger.log("Spouštím týdenní měření PageSpeed...");

    const sheet = getOrCreateSheet(CONFIG.SHEET_NAME);
    const summarySheet = getOrCreateSheet(CONFIG.SUMMARY_SHEET);

    // Inicializace hlavičky pokud list je prázdný
    if (sheet.getLastRow() === 0) {
      initializeHeaders(sheet);
    }

    // Stažení dat pro desktop i mobil
    const desktopData = fetchPageSpeedData(CONFIG.URL, "DESKTOP");
    const mobileData = fetchPageSpeedData(CONFIG.URL, "MOBILE");

    if (!desktopData || !mobileData) {
      sendErrorEmail("Nepodařilo se stáhnout data z PageSpeed Insights API.");
      return;
    }

    // Zápis řádku dat
    const row = buildDataRow(desktopData, mobileData);
    sheet.appendRow(row);

    // Aktualizace dashboardu
    updateDashboard(summarySheet, sheet);

    // Kontrola odchylek a případné odeslání alertu
    checkAndAlert(sheet, desktopData, mobileData);

    // Aktualizace grafů
    updateCharts(sheet, summarySheet);

    Logger.log("Měření dokončeno úspěšně.");
  } catch (e) {
    Logger.log("CHYBA: " + e.message);
    sendErrorEmail("Chyba při měření PageSpeed: " + e.message);
  }
}

// ─── STAŽENÍ DAT Z PAGESPEED INSIGHTS API ───────────────────
function fetchPageSpeedData(url, strategy) {
  const apiUrl =
    "https://www.googleapis.com/pagespeedonline/v5/runPagespeed" +
    "?url=" + encodeURIComponent(url) +
    "&strategy=" + strategy +
    (CONFIG.API_KEY ? "&key=" + CONFIG.API_KEY : "");

  try {
    const response = UrlFetchApp.fetch(apiUrl, { muteHttpExceptions: true });
    const code = response.getResponseCode();

    if (code !== 200) {
      Logger.log("API chyba " + code + " pro " + strategy + ": " + response.getContentText());
      return null;
    }

    const json = JSON.parse(response.getContentText());
    const cats = json.lighthouseResult?.categories;
    const audits = json.lighthouseResult?.audits;

    if (!cats || !audits) return null;

    return {
      strategy: strategy,
      score:           Math.round((cats.performance?.score || 0) * 100),
      fcp:             Math.round(audits["first-contentful-paint"]?.numericValue || 0),
      lcp:             Math.round(audits["largest-contentful-paint"]?.numericValue || 0),
      tbt:             Math.round(audits["total-blocking-time"]?.numericValue || 0),
      cls:             parseFloat((audits["cumulative-layout-shift"]?.numericValue || 0).toFixed(3)),
      tti:             Math.round(audits["interactive"]?.numericValue || 0),
      speedIndex:      Math.round(audits["speed-index"]?.numericValue || 0),
      ttfb:            Math.round(audits["server-response-time"]?.numericValue || 0),
      fcpDisplay:      audits["first-contentful-paint"]?.displayValue || "",
      lcpDisplay:      audits["largest-contentful-paint"]?.displayValue || "",
      tbtDisplay:      audits["total-blocking-time"]?.displayValue || "",
    };
  } catch (e) {
    Logger.log("Chyba fetchPageSpeedData (" + strategy + "): " + e.message);
    return null;
  }
}

// ─── SESTAVENÍ ŘÁDKU DAT ─────────────────────────────────────
function buildDataRow(desktop, mobile) {
  const now = new Date();
  return [
    now,                    // A – Datum a čas
    Utilities.formatDate(now, Session.getScriptTimeZone(), "yyyy-MM-dd"),
    Utilities.formatDate(now, Session.getScriptTimeZone(), "EEEE"),
    CONFIG.URL,             // D – URL
    // DESKTOP
    desktop.score,          // E – Desktop Score
    desktop.fcp,            // F – FCP (ms)
    desktop.lcp,            // G – LCP (ms)
    desktop.tbt,            // H – TBT (ms)
    desktop.cls,            // I – CLS
    desktop.tti,            // J – TTI (ms)
    desktop.speedIndex,     // K – Speed Index (ms)
    desktop.ttfb,           // L – TTFB (ms)
    // MOBILE
    mobile.score,           // M – Mobile Score
    mobile.fcp,             // N – FCP (ms)
    mobile.lcp,             // O – LCP (ms)
    mobile.tbt,             // P – TBT (ms)
    mobile.cls,             // Q – CLS
    mobile.tti,             // R – TTI (ms)
    mobile.speedIndex,      // S – Speed Index (ms)
    mobile.ttfb,            // T – TTFB (ms)
  ];
}

// ─── INICIALIZACE HLAVIČKY ───────────────────────────────────
function initializeHeaders(sheet) {
  const headers = [
    "Časové razítko", "Datum", "Den", "URL",
    // Desktop
    "Desktop Skóre", "Desktop FCP (ms)", "Desktop LCP (ms)",
    "Desktop TBT (ms)", "Desktop CLS", "Desktop TTI (ms)",
    "Desktop Speed Index (ms)", "Desktop TTFB (ms)",
    // Mobile
    "Mobile Skóre", "Mobile FCP (ms)", "Mobile LCP (ms)",
    "Mobile TBT (ms)", "Mobile CLS", "Mobile TTI (ms)",
    "Mobile Speed Index (ms)", "Mobile TTFB (ms)",
  ];

  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);

  // Formátování hlavičky
  const headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange.setBackground("#1a73e8");
  headerRange.setFontColor("#ffffff");
  headerRange.setFontWeight("bold");
  headerRange.setFontSize(10);

  // Zmrazení prvního řádku
  sheet.setFrozenRows(1);

  // Šířka sloupců
  sheet.setColumnWidth(1, 150);
  sheet.setColumnWidth(2, 100);
  sheet.setColumnWidth(3, 90);
  sheet.setColumnWidth(4, 200);
  for (let i = 5; i <= 20; i++) {
    sheet.setColumnWidth(i, 130);
  }
}

// ─── KONTROLA ODCHYLEK A ODESÍLÁNÍ ALERTŮ ───────────────────
function checkAndAlert(sheet, desktop, mobile) {
  const lastRow = sheet.getLastRow();

  // Potřebujeme alespoň 4 záznamy pro průměr
  if (lastRow < 5) return;

  // Průměr posledních 4 měření (bez aktuálního)
  const historyRows = lastRow - 2; // řádky 2 až (lastRow-1)
  const startRow = Math.max(2, lastRow - 4);
  const count = lastRow - startRow; // počet historických řádků

  if (count < 3) return;

  // Průměrné desktop skóre z posledních měření
  const scoreRange = sheet.getRange(startRow, 5, count, 1);
  const scoreValues = scoreRange.getValues().flat().filter(v => v !== "");
  const avgDesktopScore = scoreValues.reduce((a, b) => a + b, 0) / scoreValues.length;

  // Průměrné LCP (desktop)
  const lcpRange = sheet.getRange(startRow, 7, count, 1);
  const lcpValues = lcpRange.getValues().flat().filter(v => v !== "");
  const avgLCP = lcpValues.reduce((a, b) => a + b, 0) / lcpValues.length;

  const alerts = [];

  // Kontrola desktop skóre
  const scoreDrop = avgDesktopScore - desktop.score;
  if (scoreDrop >= CONFIG.THRESHOLD_SCORE) {
    alerts.push({
      metric: "Desktop Performance Score",
      current: desktop.score,
      average: Math.round(avgDesktopScore),
      deviation: Math.round(scoreDrop),
      unit: "bodů",
      direction: "poklesl",
    });
  }

  // Kontrola LCP
  const lcpIncrease = desktop.lcp - avgLCP;
  if (lcpIncrease >= CONFIG.THRESHOLD_LCP_MS) {
    alerts.push({
      metric: "Desktop LCP (Largest Contentful Paint)",
      current: desktop.lcp + " ms",
      average: Math.round(avgLCP) + " ms",
      deviation: Math.round(lcpIncrease) + " ms",
      unit: "ms",
      direction: "vzrostl",
    });
  }

  // Kontrola mobile skóre
  const mobileScoreRange = sheet.getRange(startRow, 13, count, 1);
  const mobileScoreValues = mobileScoreRange.getValues().flat().filter(v => v !== "");
  const avgMobileScore = mobileScoreValues.reduce((a, b) => a + b, 0) / mobileScoreValues.length;
  const mobileScoreDrop = avgMobileScore - mobile.score;

  if (mobileScoreDrop >= CONFIG.THRESHOLD_SCORE) {
    alerts.push({
      metric: "Mobile Performance Score",
      current: mobile.score,
      average: Math.round(avgMobileScore),
      deviation: Math.round(mobileScoreDrop),
      unit: "bodů",
      direction: "poklesl",
    });
  }

  if (alerts.length > 0) {
    sendAlertEmail(alerts, desktop, mobile);
  }
}

// ─── ODESLÁNÍ ALERTU ─────────────────────────────────────────
function sendAlertEmail(alerts, desktop, mobile) {
  const date = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "d. M. yyyy");

  let alertRows = alerts.map(a =>
    `<tr>
      <td style="padding:8px;border:1px solid #ddd;font-weight:bold">${a.metric}</td>
      <td style="padding:8px;border:1px solid #ddd;color:#d93025">${a.current}</td>
      <td style="padding:8px;border:1px solid #ddd">${a.average}</td>
      <td style="padding:8px;border:1px solid #ddd;color:#d93025">-${a.deviation} ${a.unit}</td>
    </tr>`
  ).join("");

  const scoreColor = (score) => score >= 90 ? "#0f9d58" : score >= 50 ? "#f4b400" : "#d93025";

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:650px;margin:0 auto">
      <div style="background:#d93025;color:white;padding:20px;border-radius:8px 8px 0 0">
        <h2 style="margin:0">⚠️ PageSpeed Alert – ${CONFIG.URL}</h2>
        <p style="margin:5px 0 0">Detekována odchylka výkonu – ${date}</p>
      </div>

      <div style="background:#fff3f0;padding:20px;border:1px solid #f5c6c0">
        <h3 style="color:#d93025;margin-top:0">Detekované odchylky</h3>
        <table style="width:100%;border-collapse:collapse">
          <tr style="background:#f5f5f5">
            <th style="padding:8px;border:1px solid #ddd;text-align:left">Metrika</th>
            <th style="padding:8px;border:1px solid #ddd">Aktuální hodnota</th>
            <th style="padding:8px;border:1px solid #ddd">Průměr (4 týdny)</th>
            <th style="padding:8px;border:1px solid #ddd">Odchylka</th>
          </tr>
          ${alertRows}
        </table>
      </div>

      <div style="background:white;padding:20px;border:1px solid #e0e0e0">
        <h3 style="margin-top:0">Aktuální výsledky měření</h3>
        <table style="width:100%;border-collapse:collapse">
          <tr style="background:#f5f5f5">
            <th style="padding:8px;border:1px solid #ddd">Metrika</th>
            <th style="padding:8px;border:1px solid #ddd">Desktop</th>
            <th style="padding:8px;border:1px solid #ddd">Mobile</th>
          </tr>
          <tr>
            <td style="padding:8px;border:1px solid #ddd">Performance Score</td>
            <td style="padding:8px;border:1px solid #ddd;color:${scoreColor(desktop.score)};font-weight:bold;text-align:center">${desktop.score}/100</td>
            <td style="padding:8px;border:1px solid #ddd;color:${scoreColor(mobile.score)};font-weight:bold;text-align:center">${mobile.score}/100</td>
          </tr>
          <tr>
            <td style="padding:8px;border:1px solid #ddd">FCP</td>
            <td style="padding:8px;border:1px solid #ddd;text-align:center">${desktop.fcpDisplay}</td>
            <td style="padding:8px;border:1px solid #ddd;text-align:center">${mobile.fcpDisplay}</td>
          </tr>
          <tr>
            <td style="padding:8px;border:1px solid #ddd">LCP</td>
            <td style="padding:8px;border:1px solid #ddd;text-align:center">${desktop.lcpDisplay}</td>
            <td style="padding:8px;border:1px solid #ddd;text-align:center">${mobile.lcpDisplay}</td>
          </tr>
          <tr>
            <td style="padding:8px;border:1px solid #ddd">TBT</td>
            <td style="padding:8px;border:1px solid #ddd;text-align:center">${desktop.tbtDisplay}</td>
            <td style="padding:8px;border:1px solid #ddd;text-align:center">${mobile.tbtDisplay}</td>
          </tr>
        </table>
      </div>

      <div style="background:#e8f0fe;padding:15px;border-radius:0 0 8px 8px;font-size:12px;color:#666">
        Zkontroluj příčinu na
        <a href="https://pagespeed.web.dev/report?url=${encodeURIComponent(CONFIG.URL)}">PageSpeed Insights</a>
        nebo v Google Search Console.
      </div>
    </div>
  `;

  GmailApp.sendEmail(CONFIG.ALERT_EMAIL, `⚠️ PageSpeed Alert: ${CONFIG.URL} (${date})`, "", {
    htmlBody: html,
  });

  Logger.log("Alert e-mail odeslán na: " + CONFIG.ALERT_EMAIL);
}

// ─── ODESLÁNÍ CHYBOVÉHO E-MAILU ──────────────────────────────
function sendErrorEmail(message) {
  GmailApp.sendEmail(
    CONFIG.ALERT_EMAIL,
    "❌ PageSpeed Tracker – chyba skriptu",
    "Při automatickém měření PageSpeed došlo k chybě:\n\n" + message +
    "\n\nURL: " + CONFIG.URL +
    "\nČas: " + new Date().toLocaleString()
  );
}

// ─── AKTUALIZACE DASHBOARDU ──────────────────────────────────
function updateDashboard(summarySheet, dataSheet) {
  summarySheet.clearContents();
  summarySheet.clearFormats();

  const lastRow = dataSheet.getLastRow();
  if (lastRow < 2) return;

  // Poslední měření
  const lastData = dataSheet.getRange(lastRow, 1, 1, 20).getValues()[0];

  const date = lastData[1];
  const desktopScore = lastData[4];
  const mobileScore = lastData[12];
  const desktopLcp = lastData[6];
  const mobileLcp = lastData[14];
  const desktopCls = lastData[8];
  const mobileCls = lastData[16];
  const desktopTbt = lastData[7];
  const mobileTbt = lastData[15];

  // Nadpis
  summarySheet.getRange("A1").setValue("📊 PageSpeed Dashboard");
  summarySheet.getRange("A1").setFontSize(18).setFontWeight("bold").setFontColor("#1a73e8");

  summarySheet.getRange("A2").setValue("Doména: " + CONFIG.URL);
  summarySheet.getRange("A3").setValue("Poslední měření: " + date);
  summarySheet.getRange("A2:A3").setFontColor("#666666").setFontSize(11);

  // Hlavičky sekcí
  summarySheet.getRange("A5").setValue("Metrika").setFontWeight("bold").setBackground("#e8f0fe");
  summarySheet.getRange("B5").setValue("Desktop").setFontWeight("bold").setBackground("#e8f0fe").setHorizontalAlignment("center");
  summarySheet.getRange("C5").setValue("Mobile").setFontWeight("bold").setBackground("#e8f0fe").setHorizontalAlignment("center");
  summarySheet.getRange("D5").setValue("Benchmark").setFontWeight("bold").setBackground("#e8f0fe").setHorizontalAlignment("center");

  const metrics = [
    ["Performance Score", desktopScore, mobileScore, "≥ 90"],
    ["LCP (ms)", desktopLcp, mobileLcp, "≤ 2500"],
    ["TBT (ms)", desktopTbt, mobileTbt, "≤ 200"],
    ["CLS", desktopCls, mobileCls, "≤ 0.1"],
  ];

  metrics.forEach((m, i) => {
    const row = 6 + i;
    summarySheet.getRange(row, 1).setValue(m[0]);
    summarySheet.getRange(row, 2).setValue(m[1]).setHorizontalAlignment("center").setFontWeight("bold");
    summarySheet.getRange(row, 3).setValue(m[2]).setHorizontalAlignment("center").setFontWeight("bold");
    summarySheet.getRange(row, 4).setValue(m[3]).setHorizontalAlignment("center").setFontColor("#666666");
    summarySheet.getRange(row, 1, 1, 4).setBorder(true, true, true, true, true, true, "#e0e0e0", SpreadsheetApp.BorderStyle.SOLID);
  });

  // Barevné podbarvení skóre
  colorScoreCell(summarySheet.getRange("B6"), desktopScore, true);
  colorScoreCell(summarySheet.getRange("C6"), mobileScore, true);

  // Šířka sloupců dashboardu
  summarySheet.setColumnWidth(1, 200);
  summarySheet.setColumnWidth(2, 130);
  summarySheet.setColumnWidth(3, 130);
  summarySheet.setColumnWidth(4, 130);
}

// Barevné podbarvení podle hodnoty skóre
function colorScoreCell(cell, value, isScore) {
  let color;
  if (isScore) {
    color = value >= 90 ? "#e6f4ea" : value >= 50 ? "#fef7e0" : "#fce8e6";
    cell.setFontColor(value >= 90 ? "#137333" : value >= 50 ? "#b06000" : "#c5221f");
  }
  cell.setBackground(color);
}

// ─── AKTUALIZACE GRAFŮ ───────────────────────────────────────
function updateCharts(dataSheet, summarySheet) {
  const lastRow = dataSheet.getLastRow();
  if (lastRow < 3) return;

  // Odstraň staré grafy na datovém listu
  dataSheet.getCharts().forEach(c => dataSheet.removeChart(c));

  // Graf 1: Desktop vs Mobile Performance Score (celý rok = max 52 hodnot)
  const chartRows = Math.min(lastRow - 1, 52);
  const startRow = lastRow - chartRows + 1;

  const scoreChart = dataSheet.newChart()
    .setChartType(Charts.ChartType.LINE)
    .addRange(dataSheet.getRange(startRow, 2, chartRows, 1))  // Datum
    .addRange(dataSheet.getRange(startRow, 5, chartRows, 1))  // Desktop Score
    .addRange(dataSheet.getRange(startRow, 13, chartRows, 1)) // Mobile Score
    .setOption("title", "Performance Score – Desktop vs Mobile (roční přehled)")
    .setOption("hAxis.title", "Datum")
    .setOption("vAxis.title", "Skóre (0–100)")
    .setOption("vAxis.minValue", 0)
    .setOption("vAxis.maxValue", 100)
    .setOption("series", {
      0: { color: "#1a73e8", lineWidth: 2 },
      1: { color: "#34a853", lineWidth: 2 },
    })
    .setOption("legend.position", "top")
    .setOption("curveType", "function")
    .setPosition(3, 22, 0, 0)
    .build();

  dataSheet.insertChart(scoreChart);

  // Graf 2: LCP trend
  const lcpChart = dataSheet.newChart()
    .setChartType(Charts.ChartType.LINE)
    .addRange(dataSheet.getRange(startRow, 2, chartRows, 1))  // Datum
    .addRange(dataSheet.getRange(startRow, 7, chartRows, 1))  // Desktop LCP
    .addRange(dataSheet.getRange(startRow, 15, chartRows, 1)) // Mobile LCP
    .setOption("title", "LCP – Largest Contentful Paint v ms")
    .setOption("hAxis.title", "Datum")
    .setOption("vAxis.title", "LCP (ms)")
    .setOption("series", {
      0: { color: "#1a73e8", lineWidth: 2 },
      1: { color: "#34a853", lineWidth: 2 },
    })
    .setOption("legend.position", "top")
    .setOption("curveType", "function")
    .setPosition(20, 22, 0, 0)
    .build();

  dataSheet.insertChart(lcpChart);
}

// ─── POMOCNÉ FUNKCE ──────────────────────────────────────────
function getOrCreateSheet(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

// ─── NASTAVENÍ AUTOMATICKÉHO SPOUŠTĚNÍ ───────────────────────
// Spusť JEDNOU ručně pro nastavení weekly triggeru
function setupWeeklyTrigger() {
  // Smaž případné staré triggery tohoto skriptu
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === "runWeeklyCheck") {
      ScriptApp.deleteTrigger(t);
    }
  });

  // Nový trigger: každou neděli v 9:00
  ScriptApp.newTrigger("runWeeklyCheck")
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.SUNDAY)
    .atHour(9)
    .create();

  Logger.log("✅ Týdenní trigger nastaven na každou neděli v 9:00.");
  SpreadsheetApp.getUi().alert("✅ Trigger nastaven!\n\nMěření poběží automaticky každou neděli v 9:00.");
}

// ─── RUČNÍ SPUŠTĚNÍ MĚŘENÍ ───────────────────────────────────
// Spusť tuto funkci pro okamžité testovací měření
function runManualCheck() {
  runWeeklyCheck();
  SpreadsheetApp.getUi().alert("✅ Měření dokončeno!\n\nPodívej se na listy 'PageSpeed Data' a 'Dashboard'.");
}

// ─── MENU V GOOGLE SHEETS ────────────────────────────────────
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("⚡ PageSpeed Tracker")
    .addItem("▶ Spustit měření nyní", "runManualCheck")
    .addSeparator()
    .addItem("⏰ Nastavit týdenní automatiku", "setupWeeklyTrigger")
    .addToUi();
}
