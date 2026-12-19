/* Instagram-Werbung (Meta-Pixel) – nur auf der Seite, die das Ladenprofil nennt (werbung > seite),
   und erst nach ausdrücklicher Zustimmung. Ohne Zustimmung wird nichts von Meta geladen.
   Übernommen von der bisherigen Standortseite; derselbe Speicher-Schlüssel, damit die Wahl
   bisheriger Besucher gültig bleibt. Die Wahl gilt 180 Tage. */
(() => {
  "use strict";
  const pixelId = document.currentScript.dataset.metaPixelId;
  const speicherSchluessel = "mk-repair-marketing-v1";
  const gueltigkeit = 180 * 24 * 60 * 60 * 1000;
  let pixel = null;
  let pixelBereit = false;
  let aufrufGemeldet = false;
  let vonUntenGeoeffnet = false;
  let feld, knopf;
  let wahl = wahlLesen();

  function wahlLesen() {
    try {
      const gespeichert = JSON.parse(localStorage.getItem(speicherSchluessel));
      if (!gespeichert || !["granted", "denied"].includes(gespeichert.choice)) return null;
      if (gespeichert.expiresAt > Date.now()) return gespeichert.choice;
      if (gespeichert.choice === "granted") pixelAus();
      localStorage.removeItem(speicherSchluessel);
    } catch {
      // Ohne Speicher gilt die Wahl nur für diesen Seitenaufruf.
    }
    return null;
  }

  function wahlMerken(neu) {
    try {
      localStorage.setItem(speicherSchluessel, JSON.stringify({ choice: neu, expiresAt: Date.now() + gueltigkeit }));
    } catch {
      // Die Wahl gilt trotzdem für diesen Seitenaufruf.
    }
  }

  function feldZeigen(zeigen) {
    feld.hidden = !zeigen;
    knopf.setAttribute("aria-expanded", String(zeigen));
  }

  function aufrufMelden() {
    if (!pixelBereit || wahl !== "granted") return;
    pixel("consent", "grant");
    if (aufrufGemeldet) return;
    pixel("set", "autoConfig", false, pixelId);
    pixel("init", pixelId);
    pixel("track", "PageView");
    aufrufGemeldet = true;
  }

  function pixelAn() {
    if (pixel) { aufrufMelden(); return; }
    if (!/^\d+$/.test(pixelId) || window.fbq) return;
    pixel = function (...args) {
      if (pixel.callMethod) pixel.callMethod.apply(pixel, args);
      else pixel.queue.push(args);
    };
    Object.assign(pixel, { push: pixel, loaded: true, version: "2.0", queue: [] });
    window.fbq = window._fbq = pixel;
    const skript = document.createElement("script");
    skript.async = true;
    skript.src = "https://connect.facebook.net/en_US/fbevents.js";
    skript.addEventListener("load", () => { pixelBereit = true; aufrufMelden(); }, { once: true });
    document.head.append(skript);
  }

  function pixelAus() {
    if (pixelBereit) pixel("consent", "revoke");
    // Meta-Cookies auf dieser Adresse und ihren übergeordneten Adressen entfernen
    const teile = location.hostname.split(".");
    const bereiche = [""];
    for (let i = 0; i < teile.length - 1; i++) bereiche.push("; Domain=" + teile.slice(i).join("."));
    for (const name of ["_fbp", "_fbc"]) {
      for (const bereich of bereiche) document.cookie = name + "=; Max-Age=0; Path=/" + bereich;
    }
    try {
      localStorage.removeItem("multiFbc");
      localStorage.removeItem("fbcEbpOrigin");
    } catch {
      // Der Browser sperrt den Speicher bereits.
    }
  }

  function wahlAnwenden(neu) {
    const alt = wahl;
    wahl = neu;
    if (wahl === "granted") pixelAn();
    else if (alt === "granted") pixelAus();
  }

  function start() {
    feld = document.getElementById("marketing-optionen");
    knopf = document.getElementById("privacy-toggle");
    if (!feld || !knopf) return;
    knopf.hidden = false;
    feldZeigen(!wahl);
    knopf.addEventListener("click", () => {
      vonUntenGeoeffnet = feld.hidden;
      feldZeigen(vonUntenGeoeffnet);
      if (vonUntenGeoeffnet) feld.querySelector("h2").focus();
    });
    for (const k of feld.querySelectorAll("[data-marketing-choice]")) {
      k.addEventListener("click", () => {
        const neu = k.dataset.marketingChoice;
        wahlMerken(neu);
        wahlAnwenden(neu);
        feldZeigen(false);
        if (vonUntenGeoeffnet) knopf.focus();
        vonUntenGeoeffnet = false;
      });
    }
    window.addEventListener("storage", (ereignis) => {
      if (ereignis.key !== speicherSchluessel && ereignis.key !== null) return;
      wahlAnwenden(wahlLesen());
      feldZeigen(!wahl);
    });
    if (wahl === "granted") pixelAn();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
