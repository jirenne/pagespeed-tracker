// ============================================================
// DIAGNOSTICKÁ FUNKCE – spusť ji jako první pro zjištění chyby
// ============================================================

function debugApiCall() {
  const testUrl = CONFIG.URL; // z hlavního skriptu
  const strategy = "DESKTOP";

  const apiUrl =
    "https://www.googleapis.com/pagespeedonline/v5/runPagespeed" +
    "?url=" + encodeURIComponent(testUrl) +
    "&strategy=" + strategy +
    "&category=performance" +
    (CONFIG.API_KEY ? "&key=" + CONFIG.API_KEY : "");

  Logger.log("=== DEBUG: Volám API ===");
  Logger.log("URL požadavku: " + apiUrl);

  try {
    const response = UrlFetchApp.fetch(apiUrl, {
      muteHttpExceptions: true,
      headers: {
        "Accept": "application/json",
      },
    });

    const code = response.getResponseCode();
    const body = response.getContentText();

    Logger.log("HTTP Status: " + code);
    Logger.log("Délka odpovědi: " + body.length + " znaků");

    if (code !== 200) {
      // Zobraz chybovou zprávu z API
      Logger.log("❌ CHYBA od API:");
      Logger.log(body.substring(0, 2000)); // první 2000 znaků chyby
      SpreadsheetApp.getUi().alert(
        "❌ API chyba (HTTP " + code + ")\n\n" +
        body.substring(0, 500) + "\n\n" +
        "Zkopíruj celý Log (View → Logs) a podívej se na chybu."
      );
      return;
    }

    const json = JSON.parse(body);

    // Zkontroluj strukturu odpovědi
    Logger.log("✅ API odpovědělo správně");
    Logger.log("lighthouseResult exists: " + !!json.lighthouseResult);
    Logger.log("categories exists: " + !!json.lighthouseResult?.categories);
    Logger.log("audits exists: " + !!json.lighthouseResult?.audits);

    if (json.lighthouseResult?.categories?.performance) {
      const score = Math.round(json.lighthouseResult.categories.performance.score * 100);
      Logger.log("✅ Performance score: " + score);
      SpreadsheetApp.getUi().alert(
        "✅ API funguje správně!\n\nDesktop Performance Score: " + score + "/100\n\nMůžeš spustit runManualCheck()."
      );
    } else {
      Logger.log("⚠️ Neočekávaná struktura odpovědi");
      Logger.log("Klíče v odpovědi: " + Object.keys(json).join(", "));
    }

  } catch (e) {
    Logger.log("❌ Výjimka: " + e.message);
    SpreadsheetApp.getUi().alert("❌ Chyba: " + e.message);
  }
}

// ============================================================
// OPRAVENÁ VERZE fetchPageSpeedData s lepším error handlingem
// Nahraď tuto funkcí tu původní v PageSpeedTracker.gs
// ============================================================

function fetchPageSpeedData(url, strategy) {
  const apiUrl =
    "https://www.googleapis.com/pagespeedonline/v5/runPagespeed" +
    "?url=" + encodeURIComponent(url) +
    "&strategy=" + strategy +
    "&category=performance" +
    (CONFIG.API_KEY ? "&key=" + CONFIG.API_KEY : "");

  Logger.log("Volám API pro " + strategy + ": " + url);

  try {
    // Počkej 2 sekundy mezi voláními (rate limit ochrana)
    if (strategy === "MOBILE") Utilities.sleep(2000);

    const response = UrlFetchApp.fetch(apiUrl, {
      muteHttpExceptions: true,
      headers: { "Accept": "application/json" },
    });

    const code = response.getResponseCode();
    const body = response.getContentText();

    if (code === 429) {
      Logger.log("Rate limit zasažen – čekám 60s a zkouším znovu");
      Utilities.sleep(60000);
      return fetchPageSpeedData(url, strategy); // 1 retry
    }

    if (code !== 200) {
      Logger.log("API chyba " + code + " pro " + strategy + ": " + body.substring(0, 500));
      return null;
    }

    let json;
    try {
      json = JSON.parse(body);
    } catch (parseErr) {
      Logger.log("Nelze parsovat JSON odpověď: " + parseErr.message);
      return null;
    }

    // Bezpečné načtení lighthouseResult
    const lr = json.lighthouseResult;
    if (!lr) {
      Logger.log("lighthouseResult chybí v odpovědi pro " + strategy);
      return null;
    }

    const cats = lr.categories;
    const audits = lr.audits;

    if (!cats || !audits) {
      Logger.log("categories nebo audits chybí pro " + strategy);
      return null;
    }

    // Pomocná funkce pro bezpečné čtení metriky
    const safeNum = (key) => Math.round(audits[key]?.numericValue || 0);
    const safeStr = (key) => audits[key]?.displayValue || "–";
    const safeFloat = (key) => parseFloat((audits[key]?.numericValue || 0).toFixed(3));

    return {
      strategy: strategy,
      score:        Math.round((cats.performance?.score || 0) * 100),
      fcp:          safeNum("first-contentful-paint"),
      lcp:          safeNum("largest-contentful-paint"),
      tbt:          safeNum("total-blocking-time"),
      cls:          safeFloat("cumulative-layout-shift"),
      tti:          safeNum("interactive"),
      speedIndex:   safeNum("speed-index"),
      ttfb:         safeNum("server-response-time"),
      fcpDisplay:   safeStr("first-contentful-paint"),
      lcpDisplay:   safeStr("largest-contentful-paint"),
      tbtDisplay:   safeStr("total-blocking-time"),
    };

  } catch (e) {
    Logger.log("Výjimka v fetchPageSpeedData (" + strategy + "): " + e.message);
    return null;
  }
}
