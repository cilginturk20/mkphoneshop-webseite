/* MK-Webseite – Seitenlogik. Kein Framework, keine Fremd-Dienste.
   Daten: <script id="seiten-daten"> (beim Bau eingesetzt). Live-Stand aus NizamOne kommt – falls eine
   Gegenstelle eingetragen ist – von GET <dienst>/api/site?store=<id> und ersetzt Katalog, Telefon und Zeiten. */
(() => {
  "use strict";
  const D = JSON.parse(document.getElementById("seiten-daten").textContent);
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const sym = (n, k = "") => `<svg${k ? ` class="${k}"` : ""} aria-hidden="true" focusable="false"><use href="#s-${n}"/></svg>`;
  const SEITE = document.body.dataset.seite;
  const L = D.laden;
  const TAGE = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
  const KURZ = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

  // ------------------------------------------------------------ Hilfen
  const preisText = (it) => {
    if (!it || it.price_mode === "request" || it.price_cents == null) return "Preis auf Anfrage";
    const b = (it.price_cents / 100).toFixed(2).replace(".", ",").replace(",00", "");
    return (it.price_mode === "from" ? "ab " : "") + b + " €";
  };
  const normal = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9äöüß+]/g, "");
  const uuid = () => {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };
  const minuten = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
  const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  const wochentag = (d) => (d.getDay() + 6) % 7; // 0 = Montag
  const isoTag = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  // ------------------------------------------------------------ Öffnungszeiten
  let zeiten = L.oeffnungszeiten; // [{tag, zeiten:[[von,bis]]}] oder null

  function zeitenParsen(text) {
    // Versteht Zeilen wie „Mo–Fr 10:00–19:00", „Sa 10-16 Uhr", „So geschlossen", „Mo, Mi 9-12, 14-18".
    const kurz = { mo: 0, di: 1, mi: 2, do: 3, fr: 4, sa: 5, so: 6 };
    const tage = Array(7).fill(null);
    const zeilen = text.split(/\n|;/).map((z) => z.trim()).filter(Boolean);
    if (!zeilen.length) return null;
    for (const roh of zeilen) {
      const z = roh.toLowerCase().replace(/uhr/g, "").replace(/\s+/g, " ").trim();
      const m = z.match(/^([a-zäöü .,&+–-]+?)\s*:?\s*((?:\d{1,2}(?:[:.]\d{2})?\s*(?:–|-|bis)\s*\d{1,2}(?:[:.]\d{2})?[ ,und&]*)+|geschlossen|ruhetag|zu)$/);
      if (!m) return null;
      const liste = [];
      for (const teil of m[1].split(/,|&|\+|\bund\b/).map((t) => t.trim()).filter(Boolean)) {
        const r = teil.match(/^([a-zäöü]{2})[a-zäöü.]*\s*(?:(?:–|-|bis)\s*([a-zäöü]{2})[a-zäöü.]*)?$/);
        if (!r || !(r[1] in kurz) || (r[2] && !(r[2] in kurz))) return null;
        const von = kurz[r[1]], bis = r[2] ? kurz[r[2]] : von;
        for (let t = von; t <= bis; t++) liste.push(t);
      }
      const z2 = /geschlossen|ruhetag|^zu$/.test(m[2]) ? [] :
        [...m[2].matchAll(/(\d{1,2})(?:[:.](\d{2}))?\s*(?:–|-|bis)\s*(\d{1,2})(?:[:.](\d{2}))?/g)]
          .map((x) => [hhmm(+x[1] * 60 + +(x[2] || 0)), hhmm(+x[3] * 60 + +(x[4] || 0))]);
      liste.forEach((t) => { tage[t] = z2; });
    }
    return tage.map((z, i) => ({ tag: i, zeiten: z || [] }));
  }

  const zeitenAm = (tag) => (zeiten ? (zeiten.find((t) => t.tag === tag) || { zeiten: [] }).zeiten : []);

  // Gesetzliche Feiertage in Rheinland-Pfalz: an diesen Tagen keine Termine und kein „Jetzt geöffnet“.
  function ostersonntag(j) { // Gaußsche Osterformel (gregorianisch)
    const a = j % 19, b = Math.floor(j / 100), c = j % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const monat = Math.floor((h + l - 7 * m + 114) / 31), tag = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(j, monat - 1, tag);
  }
  const feiertagListe = {};
  function feiertag(datum) { // Name des Feiertags oder ""
    const j = datum.getFullYear();
    if (!feiertagListe[j]) {
      const o = ostersonntag(j), plus = (n) => isoTag(new Date(j, o.getMonth(), o.getDate() + n));
      feiertagListe[j] = {
        [`${j}-01-01`]: "Neujahr", [`${j}-05-01`]: "Tag der Arbeit", [`${j}-10-03`]: "Tag der Deutschen Einheit",
        [`${j}-11-01`]: "Allerheiligen", [`${j}-12-25`]: "1. Weihnachtstag", [`${j}-12-26`]: "2. Weihnachtstag",
        [plus(-2)]: "Karfreitag", [plus(1)]: "Ostermontag", [plus(39)]: "Christi Himmelfahrt",
        [plus(50)]: "Pfingstmontag", [plus(60)]: "Fronleichnam",
      };
    }
    return feiertagListe[j][isoTag(datum)] || "";
  }
  // Reihenfolge: Sondertag aus dem Profil (z. B. Heiligabend) vor Feiertag vor Wochentag
  const sondertag = (datum) => (L.sondertage || []).find((t) => t.datum === isoTag(datum));
  const zeitenAmDatum = (datum) => {
    const s = sondertag(datum);
    return s ? s.zeiten : feiertag(datum) ? [] : zeitenAm(wochentag(datum));
  };

  // Abweichende Tage der nächsten zwei Wochen (Sondertage und Feiertage, die sonst offen wären)
  function abweichendeTage(jetzt = new Date()) {
    const liste = [];
    for (let i = 0; i < 14; i++) {
      const d = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate() + i);
      const s = sondertag(d), z = zeitenAmDatum(d);
      if (JSON.stringify(z) === JSON.stringify(zeitenAm(wochentag(d)))) continue;
      liste.push({ datum: d, name: (s && s.name) || feiertag(d), zeiten: z });
    }
    return liste;
  }

  function statusText(jetzt = new Date()) {
    if (!zeiten) return null;
    const min = jetzt.getHours() * 60 + jetzt.getMinutes();
    for (const [von, bis] of zeitenAmDatum(jetzt)) {
      if (min >= minuten(von) && min < minuten(bis)) return { offen: true, text: `Jetzt geöffnet · bis ${bis} Uhr` };
    }
    for (let i = 0; i < 8; i++) {
      const tagDatum = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate() + i);
      for (const [von] of zeitenAmDatum(tagDatum)) {
        if (i > 0 || minuten(von) > min) {
          const wann = i === 0 ? "heute" : i === 1 ? "morgen" : KURZ[wochentag(tagDatum)];
          return { offen: false, text: `Geschlossen · öffnet ${wann} um ${von} Uhr` };
        }
      }
    }
    return { offen: false, text: "Geschlossen" };
  }

  // Geschützte Leerzeichen: Eine Zeile bricht nur zwischen zwei Zeiträumen um, nie mitten in einem.
  const zeitenText = (z) => (z.length ? z.map(([v, b]) => `${v}\u00a0–\u00a0${b}`).join(", ") : "geschlossen");

  function zeitenZeigen(freitext) {
    const heute = wochentag(new Date());
    const kurz = $("[data-status-kurz]"), jetzt = L.zeiten_platzhalter ? null : statusText();
    if (kurz) { kurz.hidden = !jetzt; if (jetzt) { kurz.textContent = jetzt.text; kurz.className = "status-punkt " + (jetzt.offen ? "offen" : "zu"); } }
    $$("#oeffnungszeiten").forEach((karte) => {
      const tbody = $("[data-zeiten]", karte), text = $("[data-zeiten-text]", karte), punkt = $("[data-status]", karte);
      if (zeiten) {
        const zeilen = [];
        for (let i = 0; i < 7;) {
          let j = i;
          const a = JSON.stringify(zeitenAm(i));
          while (j + 1 < 7 && JSON.stringify(zeitenAm(j + 1)) === a) j++;
          const z = zeitenAm(i);
          const tage = []; for (let k = i; k <= j; k++) tage.push(k);
          zeilen.push(`<tr class="${tage.includes(heute) ? "heute" : ""}"><td>${i === j ? TAGE[i] : `${TAGE[i]} – ${TAGE[j]}`}</td><td>${zeitenText(z)}</td></tr>`);
          i = j + 1;
        }
        tbody.innerHTML = zeilen.join("");
        tbody.closest("table").hidden = false;
        text.hidden = true;
        const sonder = $("[data-sonderzeiten]", karte), tage14 = L.zeiten_platzhalter ? [] : abweichendeTage();
        if (sonder) {
          $("tbody", sonder).innerHTML = tage14.map((t) =>
            `<tr><td>${KURZ[wochentag(t.datum)]} ${t.datum.getDate()}.${t.datum.getMonth() + 1}. ${esc(t.name)}</td><td>${zeitenText(t.zeiten)}</td></tr>`).join("");
          sonder.hidden = !tage14.length;
        }
        const s = statusText();
        if (s && !L.zeiten_platzhalter) { punkt.textContent = s.text; punkt.className = "status-punkt " + (s.offen ? "offen" : "zu"); punkt.hidden = false; }
      } else if (freitext) {
        tbody.closest("table").hidden = true;
        text.textContent = freitext; text.style.whiteSpace = "pre-line"; text.hidden = false;
      }
    });
  }

  // ------------------------------------------------------------ Live-Stand aus NizamOne
  async function liveHolen() {
    if (!D.dienst.store_id) return null;
    const ctrl = new AbortController(), uhr = setTimeout(() => ctrl.abort(), 5000);
    try {
      const r = await fetch(`${D.dienst.adresse}/api/site?store=${encodeURIComponent(D.dienst.store_id)}`,
        { cache: "no-store", credentials: "omit", signal: ctrl.signal });
      if (!r.ok) return null;
      const j = await r.json();
      return j && j.ok && j.site ? j.site : null;
    } catch { return null; } finally { clearTimeout(uhr); }
  }

  function liveUebernehmen(site) {
    if (Array.isArray(site.items) && site.items.length) {
      // In der Vorschau die „Beispiel"-Schilder des Start-Katalogs behalten (NizamOne kennt dieses Feld nicht)
      const beispiel = new Set(D.katalog.items.filter((i) => i.beispiel).map((i) => i.id));
      D.katalog.items = site.items.map((i) => (D.vorschau && beispiel.has(i.id) ? { ...i, beispiel: true } : i));
    }
    if (site.phone && site.phone.replace(/\D/g, "") !== L.telefon.replace(/\D/g, "")) {
      L.telefon = site.phone;
      L.telefon_link = "tel:" + site.phone.replace(/[^\d+]/g, "");
      $$('a[href^="tel:"]').forEach((a) => { a.href = L.telefon_link; });
      $$('[data-kontakt="telefon"] .wert, [data-telefon]').forEach((w) => { w.textContent = site.phone; });
    }
    if (site.email) {
      L.email = site.email;
      $$('a[href^="mailto:"]').forEach((a) => { a.href = "mailto:" + site.email; if (!a.children.length && a.textContent.includes("@")) a.textContent = site.email; });
      $$('[data-kontakt="mail"] .wert').forEach((w) => { w.textContent = site.email; });
    }
    if (site.hours) {
      const p = zeitenParsen(site.hours);
      zeiten = p; L.zeiten_platzhalter = false;
      $$("#oeffnungszeiten .platzhalter").forEach((x) => x.remove());
      zeitenZeigen(p ? null : site.hours);
    }
  }

  // ------------------------------------------------------------ Blatt (Dialog) und Formulare
  const blatt = $("#blatt");
  function blattOeffnen(titel, inhalt) {
    blatt.innerHTML = `<div class="blatt-griff"></div><div class="blatt-kopf"><h2 id="blatt-titel">${esc(titel)}</h2>
      <button class="blatt-zu" type="button" aria-label="Schließen">${sym("schliessen")}</button></div><div class="blatt-inhalt">${inhalt}</div>`;
    $(".blatt-zu", blatt).addEventListener("click", () => blatt.close());
    if (typeof blatt.showModal === "function") blatt.showModal(); else blatt.setAttribute("open", "");
    const erstes = $("input:not([type=hidden]):not([name=website]), textarea", blatt);
    if (erstes && matchMedia("(min-width: 761px)").matches) erstes.focus();
  }
  blatt.addEventListener("click", (ev) => { if (ev.target === blatt) blatt.close(); });

  const NACHRICHT = D.anfragen === "nachricht" && !D.dienst.store_id; // Formulare öffnen WhatsApp/E-Mail mit fertigem Text
  const telefonFeld = (text) => `<label class="feld"><span>${text}</span><input name="phone" type="tel" autocomplete="tel" inputmode="tel" maxlength="50"></label>`;
  const KONTAKT_HTML = `
    <label class="feld"><span>Ihr Name</span><input name="name" autocomplete="name" maxlength="120" required></label>
    ${NACHRICHT ? telefonFeld("Telefon (freiwillig, falls wir Sie anrufen sollen)") : `<div class="zwei-spalten">${telefonFeld("Telefon")}
      <label class="feld"><span>E-Mail</span><input name="email" type="email" autocomplete="email" inputmode="email" maxlength="254"></label>
    </div><p class="klein leise" style="margin:-4px 0 0">Telefon oder E-Mail genügt.</p>`}
    <label class="honig" aria-hidden="true">Webseite<input name="website" tabindex="-1" autocomplete="off"></label>
    <p class="klein leise" style="margin:0">Wir nutzen Ihre Angaben nur für diese Anfrage. Mehr in der <a href="datenschutz.html">Datenschutzerklärung</a>.</p>
    <div class="meldung fehler" data-fehler hidden></div>`;

  // Abschicken: Der Knopf sagt, was er öffnet (wie senden_knoepfe in bauen.py).
  const sendenHtml = (text) => (NACHRICHT
    ? `<div class="senden-wahl"><button class="knopf breit" type="submit" value="whatsapp">In WhatsApp öffnen</button><button class="knopf zweit breit" type="submit" value="mail">Als E-Mail öffnen</button></div>`
    : `<button class="knopf breit" type="submit">${esc(text)}</button>`);
  const waLink = (text) => (L.whatsapp ? `${L.whatsapp}?text=${encodeURIComponent(text)}` : "");
  const mailLink = (betreff, text) => `mailto:${L.email}?subject=${encodeURIComponent(betreff)}&body=${encodeURIComponent(text.replace(/\n/g, "\r\n"))}`;

  async function kopieren(knopf, text) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch { // ältere Browser
      const feld = document.createElement("textarea");
      feld.value = text; feld.style.cssText = "position:fixed;opacity:0"; (knopf.closest("dialog") || document.body).append(feld);
      feld.select(); ok = document.execCommand("copy"); feld.remove();
    }
    knopf.textContent = ok ? "Text ist kopiert" : "Bitte den Text unten markieren";
  }

  const alternativen = () => `<div class="alternativen">
      <a href="${esc(L.telefon_link)}">${sym("telefon")}Anrufen</a>
      ${L.whatsapp ? `<a href="${esc(L.whatsapp)}" target="_blank" rel="noopener">${sym("nachricht")}WhatsApp</a>` : `<a href="mailto:${esc(L.email)}">${sym("mail")}E-Mail</a>`}
      <a href="${esc(L.route)}" target="_blank" rel="noopener">${sym("route")}Route</a></div>`;

  const geladen = Date.now();
  const chipWert = (form, name) => $$(`[data-chips="${name}"] .chip[aria-pressed="true"]`, form).map((c) => c.dataset.wert);

  function fehlerZeigen(form, text, feld) {
    const f = $("[data-fehler]", form);
    f.textContent = text; f.hidden = !text;
    $$(".feld.fehler", form).forEach((x) => x.classList.remove("fehler"));
    if (feld) { const el = form.elements[feld]; if (el) { el.closest(".feld")?.classList.add("fehler"); el.focus(); } }
  }

  function pruefen(form, p) {
    if (!NACHRICHT && !p.phone && !p.email) return ["Bitte Telefon oder E-Mail angeben, damit wir antworten können.", "phone"];
    if (p.email && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(p.email)) return ["Die E-Mail-Adresse sieht nicht vollständig aus.", "email"];
    if (p.phone && !/^[+()0-9 /.-]{4,50}$/.test(p.phone)) return ["Bitte die Telefonnummer nur mit Ziffern eintragen.", "phone"];
    if (p.kind !== "general" && !p.device) return ["Bitte das Gerät angeben.", "device"];
    if (!p.problem) return ["Bitte kurz beschreiben, worum es geht.", "problem"];
    if (p.kind === "appointment" && (!p.day || !p.clock)) return ["Bitte Tag und Uhrzeit wählen.", null];
    if (!p.name) return ["Bitte Ihren Namen eintragen.", "name"];
    return null;
  }

  // ------------------------------------------------------------ Nachrichten-Weg (ohne Gegenstelle)
  // Die Seite speichert und sendet nichts: Sie setzt den Text zusammen, der Kunde sendet ihn selbst per WhatsApp oder E-Mail.
  function tagLesbar(iso) {
    const [j, m, t] = String(iso || "").split("-").map(Number);
    if (!j || !m || !t) return iso || "";
    const d = new Date(j, m - 1, t);
    return `${KURZ[wochentag(d)]}, ${String(t).padStart(2, "0")}.${String(m).padStart(2, "0")}.${j}`;
  }

  function nachrichtText(p) {
    const ohneMarke = (s) => s.replace(/^\[(Reparatur|Reservierung|Ankauf|Einsendung)\]\s*/, (x, art) => `${art}: `).replace(/ · Nr\. \S+$/m, ""); // die Artikelkennung braucht nur die Gegenstelle
    const anliegen = [];
    let betreff;
    if (p.kind === "appointment") {
      betreff = `Terminwunsch ${tagLesbar(p.day)}, ${p.clock} Uhr`;
      anliegen.push(`Terminwunsch: ${tagLesbar(p.day)}, ${p.clock} Uhr`, `Gerät: ${p.device}`, `Anliegen: ${p.problem}`);
    } else if (p.kind === "repair") {
      betreff = /^\[Einsendung\]/.test(p.problem) ? `Einsendung: ${p.device}` : `Reparatur-Anfrage: ${p.device}`;
      anliegen.push(`Gerät: ${p.device}`, ohneMarke(p.problem));
    } else {
      const art = (p.problem.match(/^\[(Reservierung|Ankauf)\]/) || [])[1];
      betreff = art === "Reservierung" ? `Reservierung: ${p.device}` : art === "Ankauf" ? `Ankauf-Anfrage: ${p.device}` : "Anfrage über die Webseite";
      if (art === "Ankauf" && p.device) anliegen.push(`Gerät: ${p.device}`);
      anliegen.push(ohneMarke(p.problem));
    }
    const kontakt = [`Name: ${p.name}`];
    if (p.phone) kontakt.push(`Telefon: ${p.phone}`);
    if (p.email) kontakt.push(`E-Mail: ${p.email}`);
    const text = [`Hallo ${L.name},`, "", ...anliegen.filter(Boolean), "", ...kontakt].join("\n");
    return { betreff, text };
  }

  function nachrichtOeffnen(form, p, weg) {
    if (form.elements.website && form.elements.website.value) return; // Lockfeld ausgefüllt: Roboter
    const { betreff, text } = nachrichtText(p);
    const wa = waLink(text), mail = mailLink(betreff, text), perMail = weg === "mail" || !wa;
    const app = perMail ? "Ihr E-Mail-Programm" : "WhatsApp";
    const feld = document.createElement("div");
    feld.className = "nachricht-bereit";
    feld.setAttribute("role", "status");
    // Nicht „gesendet“ behaupten: Abgeschickt wird erst in der App, die Seite erfährt davon nichts.
    feld.innerHTML = `<h3>Jetzt noch auf „Senden“ tippen</h3>
      <p>${app} öffnet sich mit Ihrer fertigen Nachricht. Erst wenn Sie dort auf „Senden“ tippen, kommt sie bei uns an.</p>
      <div class="nachricht-vorschau"><span class="klein leise">Ihre Nachricht</span><pre>${esc(text)}</pre></div>
      <p class="klein leise" style="margin-top:18px">Hat sich nichts geöffnet?</p>
      <div class="senden-wahl">
        ${wa ? `<a class="knopf ${perMail ? "zweit " : ""}breit" href="${esc(wa)}" target="_blank" rel="noopener" data-senden="whatsapp">WhatsApp öffnen</a>` : ""}
        <a class="knopf ${perMail ? "" : "zweit "}breit" href="${esc(mail)}" data-senden="mail">E-Mail öffnen</a>
        <button class="knopf zweit breit" type="button" data-kopieren>Text kopieren</button>
      </div>
      <p class="klein leise">Unsere Nummer: <a href="${esc(L.telefon_link)}">${esc(L.telefon)}</a> · E-Mail: <a href="mailto:${esc(L.email)}">${esc(L.email)}</a></p>
      <p class="klein"><button type="button" class="text-knopf" data-aendern>Angaben ändern</button></p>`;
    $("[data-aendern]", feld).addEventListener("click", () => { feld.remove(); form.hidden = false; form.scrollIntoView({ block: "nearest" }); });
    $("[data-kopieren]", feld).addEventListener("click", (ev) => kopieren(ev.currentTarget, text));
    form.hidden = true;
    form.after(feld);
    feld.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    $(`[data-senden="${perMail ? "mail" : "whatsapp"}"]`, feld).click(); // noch im Tipp des Kunden, sonst sperrt der Browser das neue Fenster
  }

  async function senden(form, p, erfolgText, weg) {
    const knopf = $("button[type=submit]", form);
    const v = (n) => (form.elements[n] ? form.elements[n].value.trim() : "");
    Object.assign(p, { name: v("name"), phone: v("phone"), email: v("email") });
    p.device = (p.device || "").slice(0, 160);
    p.problem = (p.problem || "").slice(0, 2000);
    const fehler = pruefen(form, p);
    if (fehler) return fehlerZeigen(form, ...fehler);
    fehlerZeigen(form, "");
    form.dataset.anfrage = form.dataset.anfrage || uuid(); // gleiche Kennung bei „Nochmal" = keine Doppel-Anfrage
    const nutzlast = { store_id: D.dienst.store_id, request_id: form.dataset.anfrage, kind: p.kind, name: p.name,
      email: p.email, phone: p.phone, device: p.device || "", problem: p.problem, day: p.day || "", clock: p.clock || "",
      website: v("website"), dauer_ms: Date.now() - geladen };
    if (NACHRICHT) return nachrichtOeffnen(form, p, weg);
    let vorschau = false;
    if (!D.dienst.store_id) {
      vorschau = true; // Vorschau ohne Gegenstelle: nichts senden
    } else {
      knopf.disabled = true; const alt = knopf.textContent; knopf.textContent = "Wird gesendet …";
      try {
        const ctrl = new AbortController(), uhr = setTimeout(() => ctrl.abort(), 12000);
        const r = await fetch(`${D.dienst.adresse}/api/anfrage`, { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(nutzlast), credentials: "omit", cache: "no-store", signal: ctrl.signal }).finally(() => clearTimeout(uhr));
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.ok) throw Object.assign(new Error(j.meldung || "Das Senden hat nicht geklappt."), { antwort: true });
      } catch (err) {
        knopf.disabled = false; knopf.textContent = "Nochmal senden";
        const text = err.antwort ? err.message : "Keine Verbindung. Bitte nochmal senden – oder erreichen Sie uns direkt:";
        const f = $("[data-fehler]", form); f.hidden = false;
        f.innerHTML = `${esc(text)}${alternativen()}`;
        return;
      }
      knopf.textContent = alt;
    }
    const vorname = p.name.split(/\s+/)[0];
    const erfolg = document.createElement("div");
    erfolg.className = "erfolg";
    erfolg.setAttribute("role", "status");
    erfolg.innerHTML = `<div class="haken">${sym("haken")}</div><h3>Danke, ${esc(vorname)}!</h3><p>${esc(erfolgText)}</p>
      ${vorschau ? `<p class="meldung info" style="margin-top:14px">Vorschau: Diese Anfrage wurde <b>nicht</b> gesendet. Im Echtbetrieb landet sie in NizamOne unter „Website &amp; Shop".</p>` : ""}
      ${alternativen()}`;
    form.replaceWith(erfolg);
    erfolg.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function chipsVerdrahten(wurzel) {
    $$("[data-chips]", wurzel).forEach((gruppe) => {
      gruppe.addEventListener("click", (ev) => {
        const c = ev.target.closest(".chip"); if (!c || c.disabled) return;
        if (gruppe.hasAttribute("data-mehrfach")) c.setAttribute("aria-pressed", c.getAttribute("aria-pressed") === "true" ? "false" : "true");
        else $$(".chip", gruppe).forEach((x) => x.setAttribute("aria-pressed", String(x === c)));
      });
    });
  }

  // ------------------------------------------------------------ Reparatur-Finder
  const R = D.katalog.reparatur;
  const ARTEN = R.geraetearten;
  const MARKEN_WORTE = { Apple: ["iphone", "ipad", "macbook", "apple"], Samsung: ["galaxy", "samsung"], Google: ["pixel"],
    Xiaomi: ["redmi", "xiaomi", "poco"], PlayStation: ["playstation", "ps5", "ps4", "dualsense", "dualshock"],
    Nintendo: ["switch", "joy-con", "nintendo"], Xbox: ["xbox"], Lenovo: ["lenovo", "thinkpad"], HP: ["hp "], Dell: ["dell"], ASUS: ["asus"] };

  function artVon(modell) {
    const m = " " + modell.toLowerCase() + " ";
    // spezifische Arten zuerst (Watch vor Smartphone, Tab vor Galaxy …)
    for (const id of ["smartwatch", "tablet", "laptop", "konsole", "smartphone"]) {
      const a = ARTEN.find((x) => x.id === id);
      if (a && a.worte.some((w) => m.includes(w))) return a.id;
    }
    return "smartphone";
  }
  function schadenVon(arbeit) {
    const t = arbeit.toLowerCase();
    for (const [key, s] of Object.entries(R.schaeden)) if (s.worte.some((w) => t.includes(w))) return key;
    return "sonstiges";
  }
  function preise() {
    // NizamOne-Leistungen heißen „Modell · Arbeit · Qualität" (so baut website_desk.suggest sie).
    return D.katalog.items.filter((i) => i.kind === "service").map((i) => {
      const t = i.title.split(/\s+[·|]\s+/);
      const modell = t[0].trim(), arbeit = (t[1] || "").trim();
      return { item: i, modell, norm: normal(modell), art: artVon(modell), schaden: schadenVon(arbeit || i.description || ""),
        arbeit, qualitaet: t.slice(2).join(" · ") };
    });
  }
  function modelle(art) {
    const a = ARTEN.find((x) => x.id === art), liste = [], gesehen = new Set();
    for (const mk of a.marken) for (const m of mk.modelle) { if (!gesehen.has(normal(m))) { gesehen.add(normal(m)); liste.push({ name: m, marke: mk.name }); } }
    for (const p of preise().filter((p) => p.art === art)) {
      if (gesehen.has(p.norm)) continue;
      gesehen.add(p.norm);
      const marke = Object.entries(MARKEN_WORTE).find(([, w]) => w.some((x) => (" " + p.modell.toLowerCase()).includes(x)))?.[0] || "Andere Marke";
      liste.push({ name: p.modell.replace(/\b(iphone|ipad|macbook|galaxy|pixel)\b/gi, (w) => ({ iphone: "iPhone", ipad: "iPad", macbook: "MacBook", galaxy: "Galaxy", pixel: "Pixel" })[w.toLowerCase()]), marke });
    }
    return liste;
  }

  const finder = $("#finder");
  let markeFilter = "", sucheText = "", letzteStufe = -1;

  function stufe(n) {
    const namen = ["Gerät", "Modell", "Schaden", "Preis"];
    return `<div class="schritte" aria-hidden="true">${namen.map((x, i) => `<span class="schritt-punkt ${i === n ? "aktiv" : i < n ? "fertig" : ""}">${i + 1}. ${x}</span>`).join("")}</div>`;
  }
  const kopf = (titel, zurueck) => `<div class="schritt-kopf">${zurueck != null ? `<button class="zurueck" type="button" data-hash="${esc(zurueck)}">Zurück</button>` : ""}<h2>${esc(titel)}</h2></div>`;
  const hashVon = (...t) => "#" + t.map(encodeURIComponent).join("/");

  function finderZeigen() {
    if (!finder) return;
    const [art, modell, schaden] = location.hash.slice(1).split("/").map((x) => decodeURIComponent(x || ""));
    const A = ARTEN.find((x) => x.id === art);
    // Schritt vor: Inhalt gleitet von rechts herein, zurück: von links (beim allerersten Bild gar nicht).
    const n = !A ? 0 : !modell ? 1 : !schaden ? 2 : 3;
    if (letzteStufe >= 0 && n !== letzteStufe) {
      finder.classList.remove("rein-vor", "rein-zurueck");
      void finder.offsetWidth; // Animation neu anstoßen
      finder.classList.add(n > letzteStufe ? "rein-vor" : "rein-zurueck");
    }
    letzteStufe = n;
    if (!A) {
      finder.innerHTML = stufe(0) + `<div class="auswahl">${ARTEN.map((a) => `<button class="wahl" type="button" data-hash="${esc(hashVon(a.id))}">${sym(a.symbol)}<span class="name">${esc(a.name)}</span></button>`).join("")}</div>`;
    } else if (!modell) {
      const liste = modelle(art);
      const marken = [...new Set(A.marken.map((m) => m.name).concat(liste.map((m) => m.marke)))];
      finder.innerHTML = stufe(1) + kopf(A.name, "#") +
        `<input class="suche" type="search" placeholder="Modell suchen" value="${esc(sucheText)}" aria-label="Modell suchen" data-suche>
         <div class="marken"><div class="segment" role="group" aria-label="Marke">${["", ...marken].map((m) => `<button type="button" aria-pressed="${m === markeFilter}" data-marke="${esc(m)}">${esc(m || "Alle")}</button>`).join("")}</div></div>
         <div class="auswahl liste" data-modelle></div>`;
      const zeichnen = () => {
        const s = normal(sucheText);
        const treffer = liste.filter((m) => (!markeFilter || m.marke === markeFilter) && (!s || normal(m.name).includes(s) || normal(m.marke + m.name).includes(s)));
        // Steht das Getippte schon genau so in der Liste, braucht es keine „übernehmen“-Kachel.
        const genau = s && treffer.some((m) => normal(m.name) === s || normal(m.marke + m.name) === s);
        // Genauer Treffer zuerst („iphone 11“ zeigt iPhone 11 vor iPhone 11 Pro).
        if (genau) treffer.sort((a, b) => (normal(b.name) === s) - (normal(a.name) === s));
        $("[data-modelle]", finder).innerHTML = treffer.map((m) => `<button class="wahl" type="button" data-hash="${esc(hashVon(art, m.name))}"><span class="name">${esc(m.name)}</span></button>`).join("") +
          (genau ? "" : `<button class="wahl" type="button" data-anderes><span class="name">${sucheText ? `„${esc(sucheText)}" übernehmen` : "Anderes Modell eingeben"}</span></button>`);
      };
      zeichnen();
      $("[data-suche]", finder).addEventListener("input", (ev) => { sucheText = ev.target.value; zeichnen(); });
      $(".marken", finder).addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-marke]"); if (!b) return;
        markeFilter = b.dataset.marke;
        $$("[data-marke]", finder).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        zeichnen();
      });
      $("[data-modelle]", finder).addEventListener("click", (ev) => {
        if (!ev.target.closest("[data-anderes]")) return;
        const name = sucheText.trim();
        if (!name) { const s = $("[data-suche]", finder); s.placeholder = "Ihr Modell hier eintippen …"; s.focus(); return; }
        location.hash = hashVon(art, (markeFilter && markeFilter !== "Andere Marke" && !normal(name).includes(normal(markeFilter)) ? markeFilter + " " : "") + name);
      });
    } else if (!schaden) {
      const p = preise().filter((x) => x.norm === normal(modell));
      const keys = [...new Set(A.schaeden.concat(p.map((x) => x.schaden)))];
      if (keys.includes("sonstiges")) { keys.splice(keys.indexOf("sonstiges"), 1); keys.push("sonstiges"); }
      finder.innerHTML = stufe(2) + kopf(modell, hashVon(art)) + `<div class="auswahl schaeden">${keys.map((k) => {
        const s = R.schaeden[k] || { name: k, text: "" };
        const eig = p.filter((x) => x.schaden === k && x.item.price_mode !== "request");
        const ab = eig.length ? Math.min(...eig.map((x) => x.item.price_cents)) : null;
        return `<button class="wahl" type="button" data-hash="${esc(hashVon(art, modell, k))}">${sym(k)}<span class="name">${esc(s.name)}</span><span class="zusatz">${esc(ab != null ? `${eig.length > 1 || eig[0].item.price_mode === "from" ? "ab " : ""}${(ab / 100).toFixed(2).replace(".", ",").replace(",00", "")} €` : s.text)}</span></button>`;
      }).join("")}</div>`;
    } else {
      const S = R.schaeden[schaden] || { name: schaden };
      const p = preise().filter((x) => x.norm === normal(modell) && x.schaden === schaden);
      const name = (x) => x.qualitaet || x.arbeit || S.name;
      const erklaert = (x) => (L.qualitaeten[x.qualitaet] ? `<small>${esc(L.qualitaeten[x.qualitaet])}</small>` : "");
      let preisHtml;
      if (!p.length) preisHtml = `<h3>Preis auf Anfrage</h3><p class="leise" style="margin:0">Für dieses Gerät steht noch kein Preis auf der Seite. Schreiben Sie uns kurz, Gerät und Schaden stehen schon in der Nachricht.</p>`;
      else if (p.length === 1) preisHtml = `<h3>Richtpreis</h3><div class="${p[0].item.price_mode === "request" ? "preis-anfrage" : "preis-gross"}">${esc(preisText(p[0].item))}</div><p class="leise klein" style="margin:0">${esc(p[0].item.description || [p[0].qualitaet, L.qualitaeten[p[0].qualitaet]].filter(Boolean).join(": "))}</p>`;
      else preisHtml = `<h3>Richtpreise</h3><div class="varianten">${p.map((x) => `<div class="variante"><span>${esc(name(x))}${erklaert(x)}</span><b>${esc(preisText(x.item))}</b></div>`).join("")}</div>`;
      const anliegen = S.name + (p.length === 1 && p[0].qualitaet ? ` (${p[0].qualitaet})` : "");
      const richt = p.length ? p.map((x) => `${name(x)}: ${preisText(x.item)}`).join(", ") : "Preis auf Anfrage";
      const text = `Hallo ${L.name},\n\nich möchte etwas reparieren lassen:\nGerät: ${modell}\nSchaden: ${S.name}\n${p.length ? `Richtpreis von Ihrer Webseite: ${richt}\n\nWann kann ich vorbeikommen?` : "\nWas kostet das, und wann kann ich vorbeikommen?"}`;
      const termin = `buchen.html?${new URLSearchParams({ geraet: modell, anliegen }).toString()}`;
      // Ein Tipp genügt: Die Nachricht ist schon fertig, ein Formular dazwischen kostet nur Anfragen.
      const wege = NACHRICHT ? `${L.whatsapp ? `<a class="knopf breit" href="${esc(waLink(text))}" target="_blank" rel="noopener">Per WhatsApp anfragen</a>` : ""}
            <a class="knopf zweit breit" href="${esc(L.telefon_link)}">Anrufen: ${esc(L.telefon)}</a>
            <a class="knopf zweit breit" href="${esc(termin)}">Wunschtermin anfragen</a>`
        : `<a class="knopf breit" href="${esc(termin)}">Wunschtermin anfragen</a>
            <button class="knopf zweit breit" type="button" data-reparatur-anfrage>Anfrage senden</button>`;
      finder.innerHTML = stufe(3) + kopf(`${modell}, ${S.name}`, hashVon(art, modell)) + `<div class="ergebnis">
        <div class="karte">${preisHtml}<p class="leise klein" style="margin-top:auto;padding-top:14px">Wir sehen uns das Gerät kurz an und nennen Ihnen den Endpreis, bevor wir anfangen.</p></div>
        <div class="karte"><div class="wege">${wege}</div>
          <p class="klein leise" style="margin:16px 0 0">${NACHRICHT ? `Lieber per E-Mail? <a href="${esc(mailLink(`Reparatur-Anfrage: ${modell}`, text))}">${esc(L.email)}</a>` : `Lieber sprechen? <a href="${esc(L.telefon_link)}">${esc(L.telefon)}</a>`}</p></div></div>`;
      $("[data-reparatur-anfrage]", finder)?.addEventListener("click", () => {
        blattOeffnen("Reparatur anfragen", `<div class="blatt-bezug"><b>${esc(modell)}</b> · ${esc(anliegen)}<br><span class="leise">Richtpreis: ${esc(richt)}</span></div>
          <form class="formular" novalidate data-blatt-form>
          <label class="feld"><span>Was ist passiert? (freiwillig)</span><textarea name="nachricht" maxlength="1500" placeholder="z. B. seit gestern Streifen im Bild"></textarea></label>${KONTAKT_HTML}
          ${sendenHtml("Anfrage senden")}</form>`);
        $("[data-blatt-form]", blatt).addEventListener("submit", (ev) => {
          ev.preventDefault();
          const f = ev.currentTarget;
          senden(f, { kind: "repair", device: modell, problem: `[Reparatur] ${anliegen} – Richtpreis: ${richt}\n${f.elements.nachricht.value.trim()}`.trim() },
            "Wir melden uns mit dem genauen Preis und einem Termin.", ev.submitter?.value);
        });
      });
    }
  }

  // Nach einem Schritt den Anfang des Finders zeigen – aber nur, wenn er aus dem Bild gerutscht ist.
  function finderInsBild() {
    const oben = finder.getBoundingClientRect().top;
    if (oben < 70 || oben > innerHeight * 0.6) {
      finder.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  }

  if (finder) {
    finder.addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-hash]");
      if (b) { sucheText = ""; if (b.dataset.hash === "#") markeFilter = ""; location.hash = b.dataset.hash === "#" ? "" : b.dataset.hash; }
    });
    window.addEventListener("hashchange", () => { finderZeigen(); finderInsBild(); });
  }

  // ------------------------------------------------------------ Shop
  function shopZeichnen() {
    const ziel = $("#produkte"); if (!ziel) return;
    const kat = (t) => { const l = t.toLowerCase(); return (L.kategorien.find((k) => k.worte.some((w) => l.includes(w))) || L.kategorien[0]).id; };
    ziel.innerHTML = D.katalog.items.filter((i) => i.kind === "product").map((i) => `<article class="produkt" data-kategorie="${esc(kat(i.title))}">${i.image ? `<img src="${esc(i.image)}" alt="" loading="lazy">` : ""}
      <div class="produkt-text"><h3>${esc(i.title)}${i.beispiel && D.vorschau ? ' <span class="platzhalter">Beispiel</span>' : ""}</h3><p>${esc(i.description || "")}</p>${i.availability ? `<span class="verfuegbar">${esc(i.availability)}</span>` : ""}</div>
      <div class="produkt-kauf"><span class="preis">${esc(preisText(i))}</span>${i.price_mode === "request" || i.price_cents == null
        ? `<a class="knopf zweit klein" href="${esc(waLink(`Hallo ${L.name}, ich interessiere mich für: ${i.title}. Was haben Sie da, und was kostet das?`))}" target="_blank" rel="noopener">Per WhatsApp fragen</a>`
        : `<button class="knopf klein" type="button" data-reservieren="${esc(i.id)}">Reservieren</button>`}</div></article>`).join("");
    shopFiltern();
  }
  function shopFiltern() {
    const aktiv = $("#shop-filter [aria-pressed=true]")?.dataset.filter || "";
    let n = 0;
    $$("#produkte .produkt").forEach((p) => { const zeigen = !aktiv || p.dataset.kategorie === aktiv; p.hidden = !zeigen; n += zeigen; });
    const z = $("#shop-anzahl"); if (z) z.textContent = `${n} Artikel`;
  }
  if ($("#produkte")) {
    $("#shop-filter").addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-filter]"); if (!b) return;
      $$("#shop-filter button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      shopFiltern();
    });
    if (location.hash === "#geraete") { const b = $('#shop-filter [data-filter="geraete"]'); if (b) b.click(); }
    $("#produkte").addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-reservieren]"); if (!b) return;
      const it = D.katalog.items.find((i) => i.id === b.dataset.reservieren); if (!it) return;
      blattOeffnen("Reservieren", `<div class="blatt-bezug"><b>${esc(it.title)}</b> · ${esc(preisText(it))}<br><span class="leise">Abholen und bezahlen im Laden.</span></div>
        <form class="formular" novalidate data-blatt-form>
        <label class="feld"><span>Für welches Modell?</span><textarea name="nachricht" maxlength="1200" placeholder="z. B. für iPhone 15, Farbe Schwarz"></textarea></label>${KONTAKT_HTML}
        ${sendenHtml("Reservieren")}</form>`);
      $("[data-blatt-form]", blatt).addEventListener("submit", (ev2) => {
        ev2.preventDefault();
        const f = ev2.currentTarget;
        senden(f, { kind: "general", device: it.title, problem: `[Reservierung] ${it.title} · ${preisText(it)} · Nr. ${it.id}\nAbholung im Laden.\n${f.elements.nachricht.value.trim()}`.trim() },
          "Wir legen den Artikel zurück und melden uns, sobald er abholbereit ist.", ev2.submitter?.value);
      });
    });
    shopFiltern();
  }

  // ------------------------------------------------------------ Formulare auf den Seiten
  const terminSlots = (d) => {
    // Halbe Stunden innerhalb der Öffnungszeiten; heute erst ab jetzt + 1 Stunde.
    const jetzt = new Date();
    const z = zeiten ? zeitenAmDatum(d) : (feiertag(d) || wochentag(d) === 6 ? [] : [["10:00", "18:00"]]);
    const frueh = isoTag(d) === isoTag(jetzt) ? jetzt.getHours() * 60 + jetzt.getMinutes() + 60 : 0;
    const liste = [];
    for (const [v, b] of z) for (let m = minuten(v); m + 30 <= minuten(b); m += 30) if (m >= frueh) liste.push(hhmm(m));
    return liste;
  };

  function termineZeichnen(form) {
    const tageBox = $("[data-tage]", form), zeitBox = $("[data-uhrzeiten]", form);
    if (!tageBox) return;
    const jetzt = new Date();
    delete form.dataset.tag; delete form.dataset.uhr;
    zeitBox.innerHTML = '<span class="leise klein">Bitte zuerst einen Tag wählen.</span>';
    const tage = [];
    for (let i = 0; tage.length < 14 && i < 30; i++) {
      const d = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate() + i);
      if (terminSlots(d).length) tage.push(d);
    }
    tageBox.innerHTML = tage.map((d) => {
      const heute = isoTag(d) === isoTag(jetzt);
      const morgen = isoTag(d) === isoTag(new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate() + 1));
      return `<button type="button" class="chip" aria-pressed="false" data-tag="${isoTag(d)}">${heute ? "Heute" : morgen ? "Morgen" : KURZ[wochentag(d)]}<small>${d.getDate()}.${d.getMonth() + 1}.</small></button>`;
    }).join("");
  }

  function terminAuswahl(form) {
    const tageBox = $("[data-tage]", form), zeitBox = $("[data-uhrzeiten]", form);
    if (!tageBox) return;
    termineZeichnen(form);
    tageBox.addEventListener("click", (ev) => {
      const c = ev.target.closest("[data-tag]"); if (!c) return;
      $$("[data-tag]", tageBox).forEach((x) => x.setAttribute("aria-pressed", String(x === c)));
      form.dataset.tag = c.dataset.tag; delete form.dataset.uhr;
      const [y, m, d] = c.dataset.tag.split("-").map(Number);
      zeitBox.innerHTML = terminSlots(new Date(y, m - 1, d)).map((s) => `<button type="button" class="chip" aria-pressed="false" data-uhr="${s}">${s}</button>`).join("");
    });
    zeitBox.addEventListener("click", (ev) => {
      const c = ev.target.closest("[data-uhr]"); if (!c) return;
      $$("[data-uhr]", zeitBox).forEach((x) => x.setAttribute("aria-pressed", String(x === c)));
      form.dataset.uhr = c.dataset.uhr;
    });
    const q = new URLSearchParams(location.search);
    if (q.get("geraet")) form.elements.device.value = q.get("geraet").slice(0, 160);
    if (q.get("anliegen")) form.elements.problem.value = q.get("anliegen").slice(0, 1500);
  }

  $$("form[data-formular]").forEach((form) => {
    chipsVerdrahten(form);
    const art = form.dataset.formular;
    if (art === "termin") terminAuswahl(form);
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const v = (n) => (form.elements[n] ? form.elements[n].value.trim() : "");
      const weg = ev.submitter?.value;
      if (art === "termin") {
        senden(form, { kind: "appointment", device: v("device"), problem: v("problem"), day: form.dataset.tag, clock: form.dataset.uhr },
          `Ihr Wunschtermin: ${form.dataset.tag ? form.dataset.tag.split("-").reverse().join(".") : ""}, ${form.dataset.uhr || ""} Uhr. Wir bestätigen ihn kurz per Anruf oder E-Mail.`, weg);
      } else if (art === "ankauf") {
        if (!v("modell")) return fehlerZeigen(form, "Bitte Marke und Modell eintragen.", "modell");
        const teile = [["Art", "art"], ["Speicher", "speicher"], ["Zustand", "zustand"], ["Dabei", "dabei"]]
          .map(([name, feld]) => [name, chipWert(form, feld).join(", ")]).filter(([, wert]) => wert).map((t) => t.join(": "));
        senden(form, { kind: "general", device: v("modell"), problem: `[Ankauf] ${teile.join(" · ")}\n${v("nachricht")}`.trim() },
          "Wir prüfen Ihre Angaben und melden uns mit einem Angebot.", weg);
      } else if (art === "einsenden") {
        if (!v("device")) return fehlerZeigen(form, "Bitte das Gerät angeben.", "device");
        if (!v("problem")) return fehlerZeigen(form, "Bitte kurz beschreiben, was kaputt ist.", "problem");
        senden(form, { kind: "repair", device: v("device"), problem: `[Einsendung] Ich möchte mein Gerät einschicken.\nSchaden: ${v("problem")}` },
          "Ihre Anmeldung ist angekommen. Wir melden uns mit allem, was Sie für den Versand brauchen.", weg);
      } else {
        senden(form, { kind: "general", device: "", problem: v("problem") }, "Ihre Nachricht ist angekommen. Wir melden uns so schnell wie möglich.", weg);
      }
    });
  });

  // ------------------------------------------------------------ Einstiegsfilm (Startseite)
  // Der Rollweg des Abschnitts (0 bis 1) bestimmt, welches Bild der Folge zu sehen ist. Geladen wird von grob nach
  // fein: erst jedes 16. Bild, dann die Lücken. So läuft der Film sofort und wird mit jedem Bild flüssiger.
  function filmStarten() {
    const film = $("#film");
    if (!film) return;
    const leisten = () => { const r = film.getBoundingClientRect(); document.body.classList.toggle("ueber-film", r.bottom > 26); };
    addEventListener("scroll", leisten, { passive: true });
    addEventListener("resize", leisten); // in einem unsichtbaren Fenster geladen, erst später groß
    leisten();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !window.createImageBitmap) return;
    film.classList.add("laeuft");
    const zahl = Number(film.dataset.bilder), ort = film.dataset.ort, buehne = $(".film-buehne", film), schritte = $$(".film-schritt", film);
    const leinwand = $("canvas", film), stift = leinwand.getContext("2d", { alpha: false });
    const hochkant = matchMedia("(max-aspect-ratio: 9/10)"), sparen = navigator.connection && navigator.connection.saveData;
    let art = "", dateien = [], fertig = new Map(), gemalt = -1, ist = -1, aktiv = false, zuletzt = 0, stufe = -1;
    const klemme = (x) => Math.min(1, Math.max(0, x));
    // Entpackt wird im Hintergrund und nur rund um die aktuelle Stelle: So ruckelt nichts, und der Speicher bleibt klein.
    const entpacken = (ziel) => {
      for (const [i, b] of fertig) if (Math.abs(i - ziel) > 12) { if (b) b.close(); fertig.delete(i); }
      for (let d = 0; d <= 8; d++) for (const i of d ? [ziel + d, ziel - d] : [ziel]) {
        if (!dateien[i] || fertig.has(i)) continue;
        const quelle = dateien, ablage = fertig;
        ablage.set(i, null);
        createImageBitmap(quelle[i]).then((b) => { if (ablage === fertig && ablage.has(i)) { ablage.set(i, b); zeichnen(); } else b.close(); }, () => ablage.delete(i));
      }
    };
    const zeichnen = () => {
      const ziel = Math.round(klemme(ist / .9) * (zahl - 1)); // das letzte Zehntel des Wegs steht das fertige Bild
      let da = ziel; // noch nicht geladen: nächstes vorhandenes
      for (let d = 0; d < zahl; d++) { if (dateien[ziel - d]) { da = ziel - d; break; } if (dateien[ziel + d]) { da = ziel + d; break; } }
      entpacken(da);
      let nr = -1;
      for (const [i, b] of fertig) if (b && (nr < 0 || Math.abs(i - da) < Math.abs(nr - da))) nr = i;
      if (nr < 0 || nr === gemalt) return;
      const bild = fertig.get(nr);
      if (leinwand.width !== bild.width || leinwand.height !== bild.height) { leinwand.width = bild.width; leinwand.height = bild.height; }
      stift.drawImage(bild, 0, 0);
      gemalt = nr;
      leinwand.classList.add("bereit");
    };
    const laden = () => {
      const neu = hochkant.matches ? "h" : "b";
      if (neu === art) return;
      for (const b of fertig.values()) if (b) b.close();
      art = neu; dateien = []; fertig = new Map(); gemalt = -1; leinwand.classList.remove("bereit");
      const reihe = [], ablage = dateien;
      for (const schritt of sparen ? [16, 8] : [16, 8, 4, 2, 1]) for (let i = 0; i < zahl; i += schritt) if (!reihe.includes(i)) reihe.push(i);
      const naechstes = async () => {
        while (reihe.length && ablage === dateien) {
          const i = reihe.shift();
          try {
            const antwort = await fetch(`${ort}/${neu}-${String(i).padStart(2, "0")}.webp`);
            if (antwort.ok) { ablage[i] = await antwort.blob(); if (ablage === dateien) zeichnen(); }
          } catch { /* ein fehlendes Bild stört nicht, das nächste vorhandene springt ein */ }
        }
      };
      for (let k = 0; k < 6; k++) naechstes();
    };
    const malen = (jetzt) => {
      const dauer = Math.min(100, Math.max(0, jetzt - zuletzt)); zuletzt = jetzt; // nach Zeit, nicht nach Bildern: überall gleich schnell
      const r = film.getBoundingClientRect(), soll = klemme(-r.top / Math.max(1, r.height - buehne.offsetHeight));
      ist = ist < 0 ? soll : ist + (soll - ist) * (1 - Math.exp(-dauer / 90));
      if (Math.abs(soll - ist) < .0008) ist = soll;
      zeichnen();
      const s = ist < .16 ? 0 : ist < .64 ? 1 : 2;
      if (s !== stufe) { stufe = s; schritte.forEach((x, i) => { x.classList.toggle("aktiv", i === s); x.classList.toggle("vorbei", i < s); }); }
      aktiv = ist !== soll;
      if (aktiv) requestAnimationFrame(malen);
    };
    const anstossen = () => { if (!aktiv) { aktiv = true; zuletzt = performance.now(); requestAnimationFrame(malen); } };
    addEventListener("scroll", anstossen, { passive: true });
    addEventListener("resize", anstossen);
    hochkant.addEventListener("change", () => { laden(); anstossen(); });
    malen(performance.now());
    if (document.readyState === "complete") laden(); else addEventListener("load", laden); // erst die Seite, dann der Film
  }
  filmStarten();

  // ------------------------------------------------------------ Einblenden beim Scrollen
  if ("IntersectionObserver" in window) {
    const sichtbar = new IntersectionObserver((eintraege) => eintraege.forEach((e) => {
      if (!e.isIntersecting) return;
      const el = e.target;
      el.classList.add("kommt");
      el.classList.remove("wartet");
      sichtbar.unobserve(el);
      setTimeout(() => el.classList.remove("kommt", "staffel"), 2200); // danach reagieren Kacheln wieder sofort
    }), { rootMargin: "0px 0px -8% 0px" });
    $$(".einblenden").forEach((el) => {
      if (el.getBoundingClientRect().top <= innerHeight) return; // schon im Bild: nichts verstecken
      // Kachel-Reihen kommen Stück für Stück; nebeneinanderliegende Blöcke (z. B. Versprechen) leicht versetzt.
      if (el.matches(".kacheln, .auswahl")) { el.classList.add("staffel"); [...el.children].forEach((k, i) => k.style.setProperty("--i", i)); }
      const geschwister = el.parentElement ? [...el.parentElement.children].filter((x) => x.classList.contains("einblenden")) : [];
      if (geschwister.length > 1) el.style.setProperty("--i", geschwister.indexOf(el));
      el.classList.add("wartet");
      sichtbar.observe(el);
    });
  }

  // ------------------------------------------------------------ Start
  zeitenZeigen();
  finderZeigen();
  if (finder && location.hash) finder.scrollIntoView({ block: "start", behavior: "instant" }); // z. B. von der Preistafel: gleich zum Preis
  liveHolen().then((site) => {
    if (!site) return;
    liveUebernehmen(site);
    if (SEITE === "shop") shopZeichnen();
    if (SEITE === "reparatur") finderZeigen();
    const termin = $('form[data-formular="termin"]');
    if (termin && site.hours) termineZeichnen(termin);
  });
})();
