/*!
 * HandwerkAI Chatwidget
 * Einbindung:
 *   <script src="https://IHRE-DOMAIN/widget.js" data-business-id="hw_..." async></script>
 *
 * - Rendert in einem Shadow DOM (keine Konflikte mit WordPress-Themes oder Seiten-CSS).
 * - Setzt Inhalte ausschließlich über textContent (kein innerHTML mit Nutzerdaten → XSS-Schutz).
 * - Speichert nur Unterhaltungs-ID und Zugriffstoken (24 h) im localStorage des Besuchers.
 */
(function () {
  "use strict";
  var script = document.currentScript || document.querySelector("script[data-business-id]");
  if (!script) return;
  var BUSINESS = script.getAttribute("data-business-id") || "";
  if (!/^hw_[a-f0-9]{24}$/.test(BUSINESS)) {
    if (window.console) console.warn("[HandwerkAI] Ungültige data-business-id");
    return;
  }
  if (window.__handwerkaiLoaded && window.__handwerkaiLoaded[BUSINESS]) return;
  window.__handwerkaiLoaded = window.__handwerkaiLoaded || {};
  window.__handwerkaiLoaded[BUSINESS] = true;

  var API = new URL(script.src, window.location.href).origin + "/api/widget";
  var STORE_KEY = "handwerkai:" + BUSINESS;
  var SESSION_MS = 24 * 60 * 60 * 1000;

  var state = { config: null, conversation: null, token: null, lastAt: null, open: false, busy: false, poll: null, contactDone: false, seen: {} };

  // ---------------------------------------------------------------------------
  function loadSession() {
    try {
      var s = JSON.parse(window.localStorage.getItem(STORE_KEY) || "null");
      if (s && s.conversation && s.token && Date.now() - s.ts < SESSION_MS) {
        state.conversation = s.conversation;
        state.token = s.token;
        state.contactDone = !!s.contactDone;
      }
    } catch { /* Speicher nicht verfügbar (z. B. privater Modus) */ }
  }
  function saveSession() {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify({ conversation: state.conversation, token: state.token, ts: Date.now(), contactDone: state.contactDone }));
    } catch { /* Speicher nicht verfügbar (z. B. privater Modus) */ }
  }
  function clearSession() {
    state.conversation = null;
    state.token = null;
    state.contactDone = false;
    try { window.localStorage.removeItem(STORE_KEY); } catch { /* Speicher nicht verfügbar (z. B. privater Modus) */ }
  }

  function request(method, path, body) {
    var headers = { "Content-Type": "application/json" };
    if (state.token) headers["X-Widget-Token"] = state.token;
    return fetch(API + path, { method: method, headers: headers, body: body ? JSON.stringify(body) : undefined, credentials: "omit" }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var err = new Error(data.message || "Es ist ein Fehler aufgetreten.");
          err.status = res.status;
          err.code = data.error;
          throw err;
        }
        return data;
      });
    });
  }

  // ---------------------------------------------------------------------------
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (k === "text") node.textContent = attrs[k];
        else if (k === "class") node.className = attrs[k];
        else if (k.indexOf("on") === 0) node.addEventListener(k.slice(2), attrs[k]);
        else node.setAttribute(k, attrs[k]);
      }
    }
    (children || []).forEach(function (c) { if (c) node.appendChild(c); });
    return node;
  }

  var host = el("div", { id: "handwerkai-widget" });
  var root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
  var color = "#12295c";

  var css =
    ":host{all:initial}*{box-sizing:border-box;font-family:Inter,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}" +
    ".launcher{position:fixed;right:20px;bottom:20px;z-index:2147483000;width:60px;height:60px;border-radius:50%;border:0;cursor:pointer;box-shadow:0 8px 24px rgba(11,23,48,.25);display:flex;align-items:center;justify-content:center;color:#fff;transition:transform .15s}" +
    ".launcher:hover{transform:scale(1.05)}.launcher svg{width:28px;height:28px}" +
    ".panel{position:fixed;right:20px;bottom:92px;z-index:2147483000;width:380px;max-width:calc(100vw - 24px);height:600px;max-height:calc(100vh - 120px);background:#fff;border-radius:16px;box-shadow:0 16px 48px rgba(11,23,48,.25);display:none;flex-direction:column;overflow:hidden;color:#0b1730;font-size:14px;line-height:1.45}" +
    ".panel.open{display:flex}" +
    "@media (max-width:480px){.panel{right:0;bottom:0;width:100vw;max-width:100vw;height:100%;max-height:100%;border-radius:0}.launcher.hidden{display:none}}" +
    ".head{display:flex;align-items:center;gap:10px;padding:14px 16px;color:#fff}.head img{width:32px;height:32px;border-radius:8px;object-fit:cover;background:#fff}" +
    ".head .t{flex:1;min-width:0}.head .n{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.head .s{font-size:12px;opacity:.85}" +
    ".x{background:transparent;border:0;color:#fff;cursor:pointer;font-size:22px;line-height:1;padding:4px 8px}" +
    ".body{flex:1;overflow-y:auto;padding:16px;background:#f4f6fa;display:flex;flex-direction:column;gap:10px}" +
    ".msg{max-width:85%;padding:9px 12px;border-radius:14px;white-space:pre-wrap;word-wrap:break-word}" +
    ".msg.assistant,.msg.staff{background:#fff;border:1px solid #e3e8f1;align-self:flex-start;border-bottom-left-radius:4px}" +
    ".msg.staff{border-color:#f5a524}.msg .who{display:block;font-size:11px;color:#5b6780;margin-bottom:2px}" +
    ".msg.customer{color:#fff;align-self:flex-end;border-bottom-right-radius:4px}" +
    ".note{font-size:12px;color:#5b6780;text-align:center}" +
    ".card{background:#fff;border:1px solid #e3e8f1;border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:10px}" +
    ".card h3{margin:0;font-size:14px}.card p{margin:0;color:#5b6780;font-size:13px}" +
    "label{font-size:12px;font-weight:500;display:flex;flex-direction:column;gap:4px}" +
    "input,textarea{font:inherit;font-size:16px;border:1px solid #d5dce8;border-radius:8px;padding:9px 10px;width:100%;color:#0b1730;background:#fff}" +
    "textarea{resize:vertical;min-height:64px}" +
    ".consent{flex-direction:row;align-items:flex-start;gap:8px;font-weight:400;color:#5b6780}.consent input{width:16px;height:16px;margin-top:2px;flex:none}" +
    ".btn{border:0;border-radius:8px;padding:10px 14px;font-weight:600;color:#fff;cursor:pointer;font-size:14px}.btn:disabled{opacity:.5;cursor:default}" +
    ".btn.ghost{background:#eef2f9;color:#12295c}" +
    ".slots{display:grid;grid-template-columns:1fr 1fr;gap:6px}.slot{border:1px solid #d5dce8;background:#fff;border-radius:8px;padding:8px;font-size:13px;cursor:pointer;color:#0b1730}.slot:hover{border-color:#12295c}" +
    ".foot{display:flex;gap:8px;padding:12px;border-top:1px solid #e3e8f1;background:#fff}.foot input{flex:1}" +
    ".err{color:#c62828;font-size:12px}.typing{font-size:12px;color:#5b6780;align-self:flex-start}" +
    ".brand{font-size:11px;color:#8a94a8;text-align:center;padding:4px 0 8px;background:#fff}" +
    ".hp{position:absolute;left:-9999px;height:0;overflow:hidden}";
  var styleEl = el("style", { text: css });
  // Seiten mit Content Security Policy geben dem Script eine Nonce mit; das Stylesheet übernimmt sie.
  if (script.nonce) styleEl.nonce = script.nonce;
  root.appendChild(styleEl);

  var chatIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
  var launcher = el("button", { class: "launcher", type: "button", "aria-label": "Chat öffnen" });
  launcher.innerHTML = chatIcon; // statisches SVG, keine Nutzerdaten
  var panel = el("div", { class: "panel", role: "dialog", "aria-label": "Chat" });
  var headName = el("div", { class: "n" });
  var headSub = el("div", { class: "s" });
  var headLogo = null;
  var closeBtn = el("button", { class: "x", type: "button", "aria-label": "Chat schließen", text: "×" });
  var head = el("div", { class: "head" }, [el("div", { class: "t" }, [headName, headSub]), closeBtn]);
  var body = el("div", { class: "body", "aria-live": "polite" });
  var input = el("input", { type: "text", placeholder: "Ihre Nachricht …", "aria-label": "Nachricht", maxlength: "2000" });
  var sendBtn = el("button", { class: "btn", type: "submit", text: "Senden" });
  var foot = el("form", { class: "foot" }, [input, sendBtn]);
  var brand = el("div", { class: "brand", text: "Digitaler Assistent · bereitgestellt von HandwerkAI" });
  panel.appendChild(head);
  panel.appendChild(body);
  panel.appendChild(foot);
  panel.appendChild(brand);
  root.appendChild(launcher);
  root.appendChild(panel);

  function applyColor() {
    launcher.style.background = color;
    head.style.background = color;
    sendBtn.style.background = color;
  }

  function scroll() { body.scrollTop = body.scrollHeight; }

  function addMessage(role, text, id) {
    if (id) {
      if (state.seen[id]) return;
      state.seen[id] = true;
    }
    var bubble = el("div", { class: "msg " + role });
    if (role === "customer") bubble.style.background = color;
    if (role === "staff") bubble.appendChild(el("span", { class: "who", text: "Mitarbeiter" }));
    bubble.appendChild(document.createTextNode(text));
    body.appendChild(bubble);
    scroll();
  }

  function addNote(text) { body.appendChild(el("div", { class: "note", text: text })); scroll(); }

  function setFootEnabled(on) {
    foot.style.display = on ? "flex" : "none";
  }

  // ---------------------------------------------------------------------------
  function renderConsent() {
    body.textContent = "";
    setFootEnabled(false);
    var cfg = state.config;
    addMessage("assistant", cfg.greeting);
    var cb = el("input", { type: "checkbox", id: "hw-consent" });
    var txt = el("span", {});
    txt.appendChild(document.createTextNode("Ich bin einverstanden, dass " + cfg.name + " meine Angaben zur Bearbeitung meiner Anfrage verarbeitet." +
      (cfg.aiEnabled ? " Antworten werden mithilfe eines KI-Dienstes erstellt; bitte keine sensiblen Daten eingeben." : "") + " "));
    if (cfg.privacyUrl && /^https?:\/\//.test(cfg.privacyUrl)) {
      txt.appendChild(el("a", { href: cfg.privacyUrl, target: "_blank", rel: "noopener noreferrer", text: "Datenschutzhinweise" }));
    }
    var hp = el("input", { type: "text", class: "hp", tabindex: "-1", autocomplete: "off", "aria-hidden": "true" });
    var err = el("div", { class: "err" });
    var start = el("button", { class: "btn", type: "button", text: "Chat starten" });
    start.style.background = color;
    start.addEventListener("click", function () {
      if (!cb.checked) { err.textContent = "Bitte stimmen Sie der Verarbeitung zu, um den Chat zu nutzen."; return; }
      start.disabled = true;
      request("POST", "/conversations", { business: BUSINESS, consent: true, website: hp.value || undefined })
        .then(function (d) {
          state.conversation = d.conversation;
          state.token = d.token;
          saveSession();
          body.textContent = "";
          state.seen = {};
          return loadHistory();
        })
        .then(function () {
          setFootEnabled(true);
          if (!state.config.aiEnabled) renderContactForm("Hinterlassen Sie uns Ihre Kontaktdaten und Ihr Anliegen – wir melden uns bei Ihnen.");
          input.focus();
        })
        .catch(function (e) { err.textContent = e.message; start.disabled = false; });
    });
    body.appendChild(el("div", { class: "card" }, [el("label", { class: "consent" }, [cb, txt]), hp, err, start]));
  }

  function loadHistory() {
    return request("GET", "/messages?business=" + BUSINESS + "&conversation=" + state.conversation).then(function (d) {
      (d.messages || []).forEach(function (m) { addMessage(m.role, m.content, m.id); state.lastAt = m.created_at; });
      if (d.status === "human_takeover") headSub.textContent = "Ein Mitarbeiter ist im Chat";
    });
  }

  function poll() {
    if (!state.conversation || !state.open) return;
    var q = "/messages?business=" + BUSINESS + "&conversation=" + state.conversation + (state.lastAt ? "&after=" + encodeURIComponent(state.lastAt) : "");
    request("GET", q).then(function (d) {
      (d.messages || []).forEach(function (m) { addMessage(m.role, m.content, m.id); state.lastAt = m.created_at; });
      headSub.textContent = d.status === "human_takeover" ? "Ein Mitarbeiter ist im Chat" : state.config.assistantName;
    }).catch(function (e) { if (e.status === 401 || e.status === 410) { clearSession(); renderConsent(); } });
  }

  function renderContactForm(intro) {
    if (state.contactDone || body.querySelector(".contact")) return;
    var name = el("input", { type: "text", autocomplete: "name", maxlength: "100" });
    var phone = el("input", { type: "tel", autocomplete: "tel", maxlength: "30" });
    var email = el("input", { type: "email", autocomplete: "email", maxlength: "320" });
    var concern = el("textarea", { maxlength: "2000" });
    var review = el("input", { type: "checkbox", id: "hw-review-consent" });
    var lastCustomer = Array.prototype.slice.call(body.querySelectorAll(".msg.customer")).pop();
    if (lastCustomer) concern.value = lastCustomer.textContent.slice(0, 500);
    var err = el("div", { class: "err" });
    var submit = el("button", { class: "btn", type: "button", text: "Anfrage senden" });
    submit.style.background = color;
    var card = el("div", { class: "card contact" }, [
      el("h3", { text: "Ihre Kontaktdaten" }),
      el("p", { text: intro || "Damit wir uns bei Ihnen melden können:" }),
      el("label", {}, [document.createTextNode("Name"), name]),
      el("label", {}, [document.createTextNode("Telefon"), phone]),
      el("label", {}, [document.createTextNode("E-Mail (optional, wenn Telefon angegeben)"), email]),
      el("label", {}, [document.createTextNode("Ihr Anliegen"), concern]),
      el("label", { class: "consent" }, [review, document.createTextNode("Freiwillig: Nach dem Auftrag darf mich der Betrieb per E-Mail um eine Bewertung bitten. Ich kann jederzeit widersprechen.")]),
      err, submit,
    ]);
    submit.addEventListener("click", function () {
      err.textContent = "";
      submit.disabled = true;
      request("POST", "/contact", { business: BUSINESS, conversation: state.conversation, name: name.value, phone: phone.value, email: email.value, concern: concern.value, feedback_consent: review.checked && !!email.value })
        .then(function () {
          state.contactDone = true;
          saveSession();
          card.remove();
          addNote("Vielen Dank! Ihre Anfrage wurde an das Team übermittelt.");
          if (state.config.appointmentsEnabled) renderSlotsOffer();
        })
        .catch(function (e) { err.textContent = e.message; submit.disabled = false; });
    });
    body.appendChild(card);
    scroll();
  }

  function renderSlotsOffer() {
    if (body.querySelector(".slotsCard")) return;
    var btn = el("button", { class: "btn ghost", type: "button", text: "Freie Termine anzeigen" });
    var card = el("div", { class: "card slotsCard" }, [el("h3", { text: "Termin vor Ort" }), el("p", { text: "Möchten Sie direkt einen Terminwunsch angeben?" }), btn]);
    btn.addEventListener("click", function () { loadSlots(card); });
    body.appendChild(card);
    scroll();
  }

  var fmt = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  function loadSlots(card) {
    card.textContent = "";
    card.appendChild(el("p", { text: "Freie Zeitfenster werden geladen …" }));
    request("GET", "/slots?business=" + BUSINESS + "&conversation=" + state.conversation).then(function (d) {
      card.textContent = "";
      card.appendChild(el("h3", { text: "Wählen Sie einen Terminwunsch" }));
      if (!d.slots || !d.slots.length) { card.appendChild(el("p", { text: "Aktuell sind online keine freien Termine verfügbar. Wir melden uns mit Terminvorschlägen bei Ihnen." })); return; }
      var grid = el("div", { class: "slots" });
      var err = el("div", { class: "err" });
      d.slots.forEach(function (s) {
        var b = el("button", { class: "slot", type: "button", text: fmt.format(new Date(s.start)) + " Uhr" });
        b.addEventListener("click", function () {
          Array.prototype.forEach.call(grid.querySelectorAll("button"), function (x) { x.disabled = true; });
          request("POST", "/appointments", { business: BUSINESS, conversation: state.conversation, start: s.start })
            .then(function (r) {
              card.remove();
              addNote(r.status === "confirmed"
                ? "Ihr Termin am " + fmt.format(new Date(s.start)) + " Uhr wurde eingetragen. Sie erhalten bei Änderungen eine Rückmeldung."
                : "Ihr Terminwunsch für " + fmt.format(new Date(s.start)) + " Uhr wurde übermittelt. Das Team bestätigt den Termin in Kürze.");
            })
            .catch(function (e) { err.textContent = e.message; if (e.status === 409) loadSlots(card); });
        });
        grid.appendChild(b);
      });
      card.appendChild(grid);
      card.appendChild(err);
      card.appendChild(el("p", { text: "Alle Zeiten in deutscher Zeit. Der Termin ist erst nach Bestätigung verbindlich." }));
    }).catch(function (e) { card.textContent = ""; card.appendChild(el("p", { text: e.message })); });
  }

  function send(ev) {
    if (ev) ev.preventDefault();
    var text = input.value.trim();
    if (!text || state.busy || !state.conversation) return;
    state.busy = true;
    sendBtn.disabled = true;
    input.value = "";
    addMessage("customer", text);
    var typing = el("div", { class: "typing", text: state.config.aiEnabled ? "schreibt …" : "" });
    body.appendChild(typing);
    scroll();
    request("POST", "/messages", { business: BUSINESS, conversation: state.conversation, content: text })
      .then(function (d) {
        typing.remove();
        if (d.reply) addMessage("assistant", d.reply);
        else addNote("Ihre Nachricht wurde an das Team übermittelt.");
        state.lastAt = new Date().toISOString();
        if (d.askContact) renderContactForm();
        else if (d.wantsAppointment && state.contactDone) renderSlotsOffer();
        else if (d.wantsAppointment) renderContactForm("Für einen Terminwunsch benötigen wir Ihre Kontaktdaten:");
      })
      .catch(function (e) {
        typing.remove();
        addNote(e.message);
        if (e.status === 401 || e.status === 410) { clearSession(); renderConsent(); }
      })
      .then(function () { state.busy = false; sendBtn.disabled = false; input.focus(); });
  }

  function openPanel() {
    state.open = true;
    panel.classList.add("open");
    launcher.classList.add("hidden");
    launcher.setAttribute("aria-label", "Chat schließen");
    if (!body.childNodes.length) {
      if (state.conversation) {
        setFootEnabled(true);
        loadHistory().catch(function () { clearSession(); renderConsent(); });
      } else renderConsent();
    }
    if (!state.poll) state.poll = setInterval(poll, 8000);
  }

  function closePanel() {
    state.open = false;
    panel.classList.remove("open");
    launcher.classList.remove("hidden");
    launcher.setAttribute("aria-label", "Chat öffnen");
    if (state.poll) { clearInterval(state.poll); state.poll = null; }
  }

  launcher.addEventListener("click", function () { if (state.open) closePanel(); else openPanel(); });
  closeBtn.addEventListener("click", closePanel);
  foot.addEventListener("submit", send);
  panel.addEventListener("keydown", function (e) { if (e.key === "Escape") closePanel(); });

  // ---------------------------------------------------------------------------
  fetch(API + "/config?business=" + BUSINESS, { credentials: "omit" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (cfg) {
      if (!cfg) return; // Betrieb nicht verfügbar → Widget bleibt unsichtbar
      state.config = cfg;
      if (/^#[0-9a-fA-F]{6}$/.test(cfg.color)) color = cfg.color;
      headName.textContent = cfg.name;
      headSub.textContent = cfg.assistantName;
      if (cfg.logoUrl && /^https:\/\//.test(cfg.logoUrl)) {
        headLogo = el("img", { src: cfg.logoUrl, alt: "" });
        head.insertBefore(headLogo, head.firstChild);
      }
      applyColor();
      loadSession();
      var mount = function () {
        document.body.appendChild(host);
        // Knöpfe der Seite mit data-handwerkai-open (z. B. "Anfrage stellen") und Links auf ...#chat
        // (z. B. "Termin vereinbaren" im Google-Unternehmensprofil) öffnen das Fenster.
        document.addEventListener("click", function (e) {
          var t = e.target && e.target.closest ? e.target.closest("[data-handwerkai-open]") : null;
          if (!t) return;
          e.preventDefault();
          openPanel();
        });
        if (window.location.hash === "#chat") openPanel();
        window.addEventListener("hashchange", function () { if (window.location.hash === "#chat" && !state.open) openPanel(); });
      };
      if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);
    })
    .catch(function () {});
})();
