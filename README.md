# PageSpeed Tracker

Google Apps Script, který každý týden automaticky měří rychlost webu pomocí [PageSpeed Insights API](https://developers.google.com/speed/docs/insights/v5/get-started) a ukládá výsledky do Google Sheets. Pokud výkon webu výrazně klesne, pošle e-mailový alert.

---

## Co to dělá

- Každou **neděli v 9:00** spustí měření pro **desktop i mobil**
- Ukládá do Google Sheets: Performance Score, LCP, FID, CLS, TBT, FCP, TTFB
- Vykresluje **grafy trendů** přímo v sheetu (Performance Score, LCP)
- Aktualizuje **dashboard** s posledními hodnotami
- Posílá **e-mail alert** pokud:
  - skóre klesne o více než nastavený práh (výchozí: 10 bodů)
  - LCP vzroste o více než nastavený práh (výchozí: 500 ms)
  - skript narazí na chybu

---

## Instalace

### 1. Vytvoř Google Sheet

Otevři [Google Sheets](https://sheets.google.com) a vytvoř nový prázdný sešit.

### 2. Otevři Apps Script editor

V menu sheetu klikni na **Rozšíření → Apps Script**.

### 3. Vlož kód

Smaž výchozí obsah souboru `Code.gs` a vlož obsah souboru [`PageSpeedTracker.gs`](./PageSpeedTracker.gs) z tohoto repozitáře.

### 4. Nastav konfiguraci

Na začátku skriptu uprav objekt `CONFIG`:

```javascript
const CONFIG = {
  URL: "https://www.tvujweb.cz",        // URL webu ke sledování
  ALERT_EMAIL: "tvuj@email.cz",         // Kam posílat alerty
  THRESHOLD_SCORE: 10,                  // Práh poklesu skóre (body)
  THRESHOLD_LCP_MS: 500,               // Práh nárůstu LCP (ms)
  API_KEY: "",                          // Volitelné – viz níže
  SHEET_NAME: "PageSpeed Data",
  SUMMARY_SHEET: "Dashboard",
};
```

### 5. (Volitelně) Přidej API klíč

Bez API klíče je limit **25 požadavků za den**. Pro vlastní klíč bez limitu:

1. Jdi na [Google Cloud Console](https://console.cloud.google.com/)
2. Vytvoř projekt → **APIs & Services → Enable APIs**
3. Vyhledej a povol **PageSpeed Insights API**
4. Vytvoř API klíč (**Credentials → Create credentials → API key**)
5. Vlož klíč do `CONFIG.API_KEY`

### 6. Nastav automatický trigger

Ve skriptu klikni na **Spustit → `setupWeeklyTrigger`**.

Při prvním spuštění tě Google požádá o oprávnění – klikni **Povolit**.

Tím se nastaví automatické spouštění každou neděli v 9:00.

### 7. Otestuj

Spusť funkci `runWeeklyCheck` ručně tlačítkem **Spustit** – ověř, že se data zapíší do sheetu a nevznikne chyba.

---

## Struktura dat

| Sloupec | Obsah |
|---|---|
| Datum | Datum měření |
| Desktop Score | Performance skóre 0–100 |
| Desktop LCP | Largest Contentful Paint (ms) |
| Desktop FID | First Input Delay (ms) |
| Desktop CLS | Cumulative Layout Shift |
| Desktop TBT | Total Blocking Time (ms) |
| Desktop FCP | First Contentful Paint (ms) |
| Desktop TTFB | Time to First Byte (ms) |
| Mobile Score | (stejné metriky pro mobil) |

---

## Soubory

| Soubor | Popis |
|---|---|
| `PageSpeedTracker.gs` | Hlavní skript – produkční verze |
| `PageSpeedTracker_Debug.gs` | Verze s rozšířeným logováním pro ladění |

---

## Požadavky

- Google účet
- Google Sheets
- Přístup k internetu ze skriptu (standardně povoleno)
