/* =====================================================================
   FRED QUENZA – LOGICA DEL MOCK-UP
   Conversazione simulata: nessun dato esce dal browser.
   Punti di aggancio per il team di sviluppo segnati con "AGGANCIO".
   ===================================================================== */
window.AL_VOLO_VERSIONE = "21-10 sera";
(function () {
  const FLOW = window.FRED_FLOW;
  const PILOT = window.AL_VOLO_PILOTA || {};

  /* ---------------- pilota: attività e mappa dalla configurazione ---------------- */
  const PREP = { "il": ["del", "nel", "sul"], "lo": ["dello", "nello", "sullo"], "la": ["della", "nella", "sulla"],
                 "l'": ["dell'", "nell'", "sull'"], "i": ["dei", "nei", "sui"], "gli": ["degli", "negli", "sugli"],
                 "le": ["delle", "nelle", "sulle"] };
  function activityForms(activity) {
    const act = String(activity || "questa attività").trim();
    const m = act.match(/^(il|lo|la|i|gli|le)\s+(.+)$/i) || act.match(/^(l['’])\s*(.+)$/i);
    if (!m) return { attivita: act, di_attivita: "di " + act, in_attivita: "in " + act, su_attivita: "su " + act };
    const p = PREP[m[1].toLowerCase().replace("’", "'")], rest = m[2];
    const join = (prep) => (prep.slice(-1) === "'" ? prep + rest : prep + " " + rest);
    return { attivita: act, di_attivita: join(p[0]), in_attivita: join(p[1]), su_attivita: join(p[2]) };
  }
  // attività generica (per tutti): le domande non nominano più un'attività precisa; con FLOW.attivitaGenerica = false
  // si torna all'attività scritta in config.js (es. "l'approvazione delle OdA")
  const GENERICA = FLOW.attivitaGenerica !== false;
  const ATT_TITOLO = GENERICA ? "La tua attività" : String(PILOT.attivita || "Attività");
  (function applyPilotConfig() {
    const forms = GENERICA
      ? { attivita: "un'attività che svolgi al lavoro", di_attivita: "della tua attività", in_attivita: "in quest'attività", su_attivita: "su quest'attività" }
      : activityForms(PILOT.attivita);
    let raw = JSON.stringify(FLOW.sessions);
    Object.keys(forms).forEach((k) => { raw = raw.split("{" + k + "}").join(JSON.stringify(forms[k]).slice(1, -1)); });
    FLOW.sessions = JSON.parse(raw);
    if (PILOT.mappa && Array.isArray(PILOT.mappa.nodes)) {
      FLOW.process = FredDiagram.autoLayout(JSON.parse(JSON.stringify(PILOT.mappa)));
    }
    FLOW.process2 = FLOW.process;
    if (window.FredLLM) FredLLM.setProvider("demo");     // nel pilota nessun modello: le correzioni si annotano testuali
  })();
  const ASSETS = window.FRED_ASSETS || {
    alflyAvatar: "assets/alfly-avatar.jpg",
    allyAvatar: "assets/ally-avatar.jpg",
    roseAvatar: "assets/rose-avatar.jpg",
    alflyScene: "assets/alfly-scena.jpg",
    avatar: "assets/fred-avatar.jpg",
    scene: "assets/fred-scena.jpg"
  };
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const $ = (id) => document.getElementById(id);
  const ui = {
    launcher: $("launcher"), launcherBtn: $("launcherBtn"), teaser: $("teaser"), badge: $("badge"),
    popup: $("popup"), log: $("log"), composer: $("composer"),
    dayLabel: $("dayLabel"), charName: $("charName"), privacy: $("privacy"), minimize: $("minimizeBtn"),
    modal: $("modal"), modalTitle: $("modalTitle"), modalHint: $("modalHint"),
    modalDiagram: $("modalDiagram"), modalNotes: $("modalNotes"), modalClose: $("modalClose"),
    bpmnDownload: $("bpmnDownload"), bpmnCopy: $("bpmnCopy"),
    canvasCol: $("canvasCol"), canvasTitle: $("canvasTitle"), canvasVersion: $("canvasVersion"),
    canvasNote: $("canvasNote"), canvasEmpty: $("canvasEmpty"), canvasSimple: $("canvasSimple"),
    canvasBpmn: $("canvasBpmn"), viewSimple: $("viewSimple"), viewBpmn: $("viewBpmn"),
    exportSvg: $("exportSvg"), exportCopy: $("exportCopy"), exportBpmn: $("exportBpmn")
  };

  // Stato della demo
  const state = {
    mode: "mercoledi",   // "mercoledi" | "venerdi"
    started: false,      // la conversazione è già partita?
    done: false,         // il dipendente ha finito per oggi?
    busy: false,         // Fred sta "scrivendo"
    answers: {},         // risposte raccolte → nel prodotto vanno al backend
    memory: {},          // ciò che resta tra una tappa e l'altra del percorso
    doneSteps: {},       // tappe del percorso già concluse
    run: 0               // serve a interrompere una demo quando se ne avvia un'altra
  };

  /* ------------------------------------------------------------------
     AGGANCIO 1 – risposta di Fred
     Nel mock-up sceglie una frase da flow.js. Nel prodotto qui va la
     chiamata al backend, che passa domanda e risposta al modello
     linguistico e restituisce il commento (ed eventuali domande di
     approfondimento).
     ------------------------------------------------------------------ */
  async function fredReply(question, answer) {
    const list = question.ack || ["Grazie."];
    return list[Math.floor(Math.random() * list.length)];
  }

  /* ------------------------------------------------------------------
     AGGANCIO 2 – salvataggio delle risposte
     Nel prodotto: invio al backend con solo divisione e ruolo.
     ------------------------------------------------------------------ */
  /* ---------------- pilota: profilo, progressi e invio delle risposte ---------------- */
  // versione di test per amici e colleghi: ?test nell'indirizzo → tutto di seguito e NESSUNA risposta inviata al foglio;
  // i progressi di test sono salvati a parte, così non si mescolano con quelli veri sullo stesso telefono
  const TEST = /[?&]test\b/.test(location.search) || PILOT.test === true;
  const STORE = TEST ? "alvolo-pilota-test" : "alvolo-pilota";
  const QUEUE = TEST ? "alvolo-pilota-test-coda" : "alvolo-pilota-coda";
  const endpointOk = () => !TEST && /^https:\/\/script\.google\.com\/.+\/exec$/.test(String(PILOT.endpoint || ""));
  function load(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; }
  }
  function store(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* memoria piena o disattivata */ } }
  let profile = load(STORE, {}).profile || null;
  function saveProgress() {
    try { saveActiveY(); } catch (e) { /* niente */ }
    store(STORE, { profile: profile, doneSteps: state.doneSteps, memory: state.memory });
    saveDraft();
  }
  let flushing = false;
  async function flush() {
    if (flushing || !endpointOk()) return;
    flushing = true;
    try {
      let q = load(QUEUE, []);
      while (q.length) {
        const batch = q.slice(0, 20);
        try {
          // text/plain e no-cors: è il modo in cui Google Apps Script accetta dati da un'altra pagina
          await fetch(PILOT.endpoint, { method: "POST", mode: "no-cors", keepalive: true,
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify({ chiave: PILOT.chiave, righe: batch }) });
        } catch (e) { break; }        // niente rete: le risposte restano in coda e ripartono dopo
        q = load(QUEUE, []).slice(batch.length);
        store(QUEUE, q);
      }
    } finally { flushing = false; }
  }
  /* Immagini delle mappe (scheda "Mappe" del foglio, file PNG nel Drive di chi gestisce lo script).
     Si mandano subito, una alla volta; restano in coda solo se manca la rete, e la coda è piccola
     per non togliere spazio alle risposte. */
  const QUEUE_IMG = QUEUE + "-mappe";
  const IMG_MAX = 1500000;            // circa 1,5 MB di immagini in attesa, al massimo
  let flushingImg = false;
  async function sendImg(item) {
    await fetch(PILOT.endpoint, { method: "POST", mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ chiave: PILOT.chiave, immagini: [item] }) });
  }
  function queueImg(item) {
    const q = load(QUEUE_IMG, []); q.push(item);
    while (q.length > 1 && JSON.stringify(q).length > IMG_MAX) q.shift();
    if (JSON.stringify(q).length <= IMG_MAX) store(QUEUE_IMG, q);
  }
  async function flushImg() {
    if (flushingImg || !endpointOk()) return;
    flushingImg = true;
    try {
      let q = load(QUEUE_IMG, []);
      while (q.length) {
        try { await sendImg(q[0]); } catch (e) { break; }
        q = load(QUEUE_IMG, []).slice(1);
        store(QUEUE_IMG, q);
      }
    } finally { flushingImg = false; }
  }
  // una sola immagine per ogni versione diversa della mappa della persona
  function mapSignature(p) {
    // la stessa mappa vista in più tappe vale una volta; la concordata e quella di Al Fly e Ally contano a parte
    const kind = state.mode === "concordata" ? "C" : p.alAnalisi ? "AL" : "F";
    const t = JSON.stringify([kind, p.lanes, p.nodes.map((n) => [n.label, n.lane, n.status, n.isNew ? 1 : 0, n.freq, n.durata, n.rischio,
      n.attenzione ? 1 : 0, n.attesa ? 1 : 0, n.inefficienza ? 1 : 0, n.level || ""]), p.edges.map((e) => [e.from, e.to, e.label || ""])]);
    let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
    return h.toString(36) + "-" + t.length;
  }
  function saveMapImage(proc) {
    if (!profile || TEST || state.replaying || !endpointOk() || !window.FredDiagram || !FredDiagram.image) return;
    if (!proc || !proc.nodes || !proc.nodes.length || proc === FLOW.process || proc.aggregated) return;
    const p = clone(proc);
    const sig = mapSignature(p);
    const seen = state.memory.mappeImmagini || [];
    if (seen.indexOf(sig) >= 0) return;
    state.memory.mappeImmagini = seen.concat(sig).slice(-80);
    saveProgress();
    const now = new Date();
    const tappa = (FLOW.sessions[state.mode] || {}).dayLabel || state.mode;
    const quando = now.toLocaleDateString("it-IT") + " " + now.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
    const item = { data_ora: now.toISOString(), codice: profile.codice, divisione: profile.divisione, ruolo: profile.ruolo,
                   personaggio: characterName(), tappa: tappa, mappa: mapText(p) };
    const heading = "Codice " + profile.codice + " · " + item.personaggio + " · " + tappa + " · " + quando;
    setTimeout(async () => {
      const png = await FredDiagram.image(p, heading);
      if (!png) return;
      item.png = png;
      try { await sendImg(item); } catch (e) { queueImg(item); }
    }, 300);
  }

  window.addEventListener("online", flush);
  window.addEventListener("online", flushImg);
  // finché ci sono risposte in coda, si riprova da soli ogni 20 secondi
  setInterval(() => { if (load(QUEUE, []).length) flush(); if (load(QUEUE_IMG, []).length) flushImg(); }, 20000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden") return;
    if (state.started && !state.done) saveProgress();
    flush();
  });

  function characterName() {
    const ses = FLOW.sessions[state.mode] || {};
    return (ses.character && ses.character.name) || FLOW.character.name;
  }
  // la mappa della persona in forma leggibile, per la colonna "mappa" del foglio
  function mapText(p) {
    if (!p || !Array.isArray(p.nodes)) return "";
    return orderOf(p).map((id) => {
      const n = p.nodes.find((x) => x.id === id);
      if (!n) return "";
      const tag = n.status === "context" ? (n.context === "before" ? " [precedente]" : " [successiva]") : "";
      return n.label + " (" + ((p.lanes || [])[n.lane] || "") + ")" + tag;
    }).filter(Boolean).join(" → ");
  }
  function currentMapText(mapKey) {
    const k = mapKey || (state.mode === "alfly" ? "alflyProc" : state.mode === "ally" ? "allyProc" : state.mode === "concordata" ? "procC" : state.inY ? "procY" : "proc");
    return mapText(state.memory[k]);
  }
  function saveAnswer(key, value, steps, mapKey) {
    state.answers[key] = value;
    if (!profile || state.replaying || TEST) return;
    const row = {
      data_ora: new Date().toISOString(), codice: profile.codice, divisione: profile.divisione, ruolo: profile.ruolo,
      personaggio: characterName(), tappa: (FLOW.sessions[state.mode] || {}).dayLabel || state.mode,
      domanda_id: key, domanda: state.lastFredText || "",
      risposta: value == null ? "" : (typeof value === "string" ? value : JSON.stringify(value)),
      passaggi: steps || (state.mode === "ally" && state.allyStep) || "",
      mappa: currentMapText(mapKey)
    };
    const q = load(QUEUE, []); q.push(row); store(QUEUE, q);
    saveProgress();
    flush();
  }

  /* ---------------- utilità ---------------- */
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, reduceMotion ? Math.min(ms, 150) : ms));
  /* Scorrimento: la conversazione non salta in fondo. Dopo ogni risposta, il primo messaggio nuovo
     viene portato in vista (se non lo è già); il resto lo si legge scorrendo. */
  let anchorPending = true, anchorEl = null, userScrolled = false, autoScrolling = false;
  // il punto da tenere in vista: il primo messaggio arrivato dopo l'ultima risposta
  function pin() {
    if (!anchorEl || userScrolled || state.replaying) return;
    if (!anchorEl.isConnected) { anchorEl = null; return; }
    const top = anchorEl.getBoundingClientRect().top - ui.log.getBoundingClientRect().top + ui.log.scrollTop;
    const target = Math.max(0, top - 8);
    if (Math.abs(ui.log.scrollTop - target) > 2) { autoScrolling = true; ui.log.scrollTop = target; requestAnimationFrame(() => { autoScrolling = false; }); }
  }
  function scrollDown(elem) {
    if (state.replaying) return;
    if (elem && anchorPending) {
      anchorPending = false; userScrolled = false;
      anchorEl = elem;     // il primo messaggio nuovo va in alto: da lì si legge scorrendo verso il basso
    }
    pin();
  }
  // se la persona scorre da sola, non la si sposta più fino alla prossima risposta
  ["wheel", "touchmove", "keydown"].forEach((ev) => ui.log.addEventListener(ev, () => { if (!autoScrolling) userScrolled = true; }, { passive: true }));
  if (window.ResizeObserver) new ResizeObserver(() => pin()).observe(ui.log);

  /* Tasto "Indietro": ogni risposta della tappa viene annotata; tornando indietro la tappa riparte
     e le risposte già date si rimettono da sole, fino alla domanda precedente, che si può cambiare. */
  state.rec = []; state.replayQ = []; state.replaying = false; state.recPause = 0;

  /* Bozze: la tappa lasciata a metà si salva da sola (risposte già date + memoria di inizio tappa).
     Rientrando nella stessa tappa, la conversazione si rimette com'era e si riprende dalla domanda lasciata.
     Storia: le tappe finite di Fred, Al Fly e Ally restano annotate, così dalla prima domanda di una tappa
     (o di un blocco) «Indietro» riporta all'ultima domanda della tappa precedente dello stesso personaggio. */
  const DRAFT = STORE + "-bozza", HIST = STORE + "-storia";
  function backGroup(mode) { return FRED_STEPS.indexOf(mode) >= 0 ? "fred" : (mode === "alfly" || mode === "ally") ? mode : null; }
  function memSig() {
    const t = JSON.stringify([state.memory, state.doneSteps]);
    let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
    return h.toString(36) + "-" + t.length;
  }
  // una bozza per tappa (chiave = tappa), così aprire un'altra scheda nel frattempo non la cancella
  function clearDraft(mode) { const all = load(DRAFT, {}); if (all && all[mode]) { delete all[mode]; store(DRAFT, all); } }
  function saveDraft() {
    if (!profile || !state.started || state.done || state.replaying || state.restoring || !state.snap) return;
    const all = load(DRAFT, {}) || {};
    all[state.mode] = { mode: state.mode, snap: state.snap, rec: state.rec, partial: state.partial || null, sig: memSig() };
    store(DRAFT, all);
  }
  /* Risposta lasciata a metà (passaggi scritti, ruoli già assegnati, testo non ancora inviato):
     resta nella bozza e al rientro si ritrova nel campo. */
  state.partial = null; state.resumePartial = null;
  let partialTimer = null;
  function setPartial(kind, v) {
    if (state.replaying) return;
    state.partial = { kind: kind, v: v };
    clearTimeout(partialTimer);
    partialTimer = setTimeout(saveDraft, 400);
  }
  function takePartial(kind) {
    const p = state.resumePartial; state.resumePartial = null;
    return p && p.kind === kind ? p.v : null;
  }
  function prevTappa() {
    const g = backGroup(state.mode); if (!g) return null;
    const h = load(HIST, []); const top = h[h.length - 1];
    return top && top.group === g ? top : null;
  }
  function tappaDone() {
    clearDraft(state.mode);
    if (state.replaying || !state.snap || !state.rec.length) return;
    const g = backGroup(state.mode); if (!g) return;
    const h = load(HIST, []);
    h.push({ mode: state.mode, group: g, snap: state.snap, rec: state.rec.slice() });
    while (h.length > 6) h.shift();
    store(HIST, h);
  }
  let doneFlag = false;   // "state.done = true" in qualsiasi punto: la tappa è finita
  Object.defineProperty(state, "done", { configurable: true, enumerable: true, get: () => doneFlag,
    set: (v) => { const was = doneFlag; doneFlag = !!v; if (doneFlag && !was) tappaDone(); } });
  function takeReplay(kind) {
    if (state.recPause || !state.replayQ.length) return null;
    if (state.replayQ[0].kind !== kind) { state.replayQ = []; endReplay(); return null; }
    const r = state.replayQ.shift();
    if (!state.replayQ.length) setTimeout(endReplay, 0);
    return r;
  }
  async function rec(kind, live, encode) {
    const r = takeReplay(kind);
    if (r) { state.rec.push(r); await null; return r.v; }
    if (state.recPause) return live();
    state.recPause++;
    let v;
    try { v = await live(); } finally { state.recPause--; }
    state.rec.push({ kind: kind, v: encode ? encode(v) : v });
    state.partial = null; clearTimeout(partialTimer);
    updateBack();
    saveProgress();
    return v;
  }
  function endReplay() {
    if (!state.replaying) return;
    state.replaying = false;
    const last = [...ui.log.querySelectorAll(".msg-fred")].pop();
    if (last) ui.log.scrollTop = Math.max(0, last.getBoundingClientRect().top - ui.log.getBoundingClientRect().top + ui.log.scrollTop - 8);
    updateBack();
    saveProgress();
  }
  let backBtn = null;
  function updateBack() {
    if (!backBtn) return;
    backBtn.hidden = !((state.rec.length || prevTappa()) && !state.done && !state.replaying && state.started);
  }
  function goBack() {
    if (state.replaying) return;
    let q, snap, mode = state.mode;
    if (state.rec.length) {
      q = state.rec.slice(0, -1);
      snap = clone(state.snap || { memory: state.memory, doneSteps: state.doneSteps });
    } else {
      // prima domanda della tappa: si torna all'ultima domanda della tappa precedente dello stesso personaggio
      const top = prevTappa();
      if (!top) return;
      const h = load(HIST, []); h.pop(); store(HIST, h);
      clearDraft(state.mode);
      q = top.rec.slice(0, -1);
      snap = clone(top.snap);
      state.snap = clone(top.snap);
      mode = top.mode;
    }
    state.rec = []; state.partial = null; state.resumePartial = null;
    saveAnswer("indietro", "torna alla domanda precedente: " + (state.lastAskText || ""));
    state.memory = snap.memory; state.doneSteps = snap.doneSteps;
    state.restoring = true;
    reset(mode);
    state.recPause = 0;               // la domanda lasciata a metà non conta
    state.replayQ = q; state.replaying = q.length > 0;
    open();
    state.restoring = false;
  }

  function guard(run) { if (run !== state.run) throw new Error("demo interrotta"); }

  function addMsg(from, text, extraCls) {
    const m = el("div", "msg msg-" + from + (extraCls ? " " + extraCls : ""), text);
    ui.log.appendChild(m);
    if (from === "user") anchorPending = true; else scrollDown(m);
    if (from === "fred") state.lastAskText = text;
    return m;
  }

  async function fredSay(text, run) {
    state.lastFredText = text;
    state.busy = true;
    const t = el("div", "typing");
    t.setAttribute("aria-label", "Fred sta scrivendo");
    t.innerHTML = "<i></i><i></i><i></i>";
    ui.log.appendChild(t);
    scrollDown(t);
    if (!state.replaying) await sleep(500 + Math.min(text.length * 12, 900));
    const wasAnchor = anchorEl === t;
    t.remove();
    guard(run);
    const msg = addMsg("fred", text);
    if (wasAnchor) { anchorEl = msg; pin(); }
    state.busy = false;
  }

  function clearComposer() { ui.composer.innerHTML = ""; }

  // Indicatore lungo (attesa del modello), con testo
  function thinking(text) {
    const t = el("div", "typing thinking");
    t.setAttribute("role", "status");
    t.innerHTML = "<i></i><i></i><i></i>";
    t.appendChild(el("span", null, text));
    ui.log.appendChild(t);
    scrollDown();
    return t;
  }

  function actions(buttons) {
    clearComposer();
    const nav = (b) => b.onClick === minimize || b.onClick === goHome;       // uscire dalla tappa non è una risposta
    const r = buttons.some((b) => !nav(b)) ? takeReplay("btn") : null;
    if (r && buttons[r.v] && !nav(buttons[r.v])) { state.rec.push(r); setTimeout(() => buttons[r.v].onClick(), 0); return; }
    const row = el("div", "row");
    buttons.forEach((b, i) => {
      const btn = el("button", "btn " + (b.primary ? "btn-primary" : "btn-ghost"), b.label);
      btn.type = "button";
      btn.addEventListener("click", () => {
        if (!nav(b) && !state.recPause) { state.rec.push({ kind: "btn", v: i }); state.partial = null; updateBack(); saveProgress(); }
        b.onClick();
      });
      row.appendChild(btn);
    });
    ui.composer.appendChild(row);
    row.querySelector("button").focus({ preventScroll: true });
    updateBack();
  }

  // Campo di testo libero (con eventuali risposte rapide sopra)
  function askText(opts) { return rec("text", () => askTextLive(opts)); }
  function askTextLive(opts) {
    return new Promise((resolve) => {
      clearComposer();
      if (opts.options && opts.options.length) {
        const chips = el("div", "chips");
        opts.options.forEach((o) => {
          const c = el("button", "chip", o);
          c.type = "button";
          c.addEventListener("click", () => resolve({ text: o, kind: "choice" }));
          chips.appendChild(c);
        });
        ui.composer.appendChild(chips);
      }
      if (opts.noText && opts.options && opts.options.length) {      // solo pulsanti, niente "Oppure scrivilo tu"
        ui.composer.querySelector(".chips button").focus({ preventScroll: true });
        return;
      }
      const fieldId = "f" + Date.now();
      if (opts.options && opts.options.length) {
        const lab = el("label", "field-label", "Oppure scrivilo tu");
        lab.setAttribute("for", fieldId);
        ui.composer.appendChild(lab);
      }
      const row = el("div", "input-row");
      const ta = el("textarea");
      ta.id = fieldId;
      ta.rows = 1;
      ta.placeholder = opts.placeholder || "Scrivi qui…";
      if (!opts.options || !opts.options.length) ta.setAttribute("aria-label", "La tua risposta");
      const send = el("button", "send");
      send.type = "button";
      send.disabled = true;
      send.setAttribute("aria-label", "Invia risposta");
      send.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      row.appendChild(ta);
      row.appendChild(send);
      ui.composer.appendChild(row);

      const hint = el("div", "hint", "Invio per mandare, Maiusc+Invio per andare a capo");
      ui.composer.appendChild(hint);

      if (opts.optional || opts.skipLabel) {
        const skip = el("button", "link-btn", opts.skipLabel || "Salta questa domanda");
        skip.type = "button";
        skip.addEventListener("click", () => resolve({ text: null, kind: "skip" }));
        ui.composer.appendChild(skip);
      }

      const grow = () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 140) + "px"; };
      const started = takePartial("text");
      if (opts.value || started) { ta.value = started || opts.value; send.disabled = !ta.value.trim(); setTimeout(grow, 0); }
      const submit = () => { const v = ta.value.trim(); if (v) resolve({ text: v, kind: "open" }); };
      ta.addEventListener("input", () => { send.disabled = !ta.value.trim(); grow(); setPartial("text", ta.value); });
      ta.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); }
      });
      send.addEventListener("click", submit);
      ta.focus({ preventScroll: true });
      scrollDown();
    });
  }

  function progress(done, total, label) {
    const p = el("div", "progress");
    for (let i = 0; i < total; i++) p.appendChild(el("i", i < done ? "on" : ""));
    p.appendChild(el("span", null, label));
    ui.log.appendChild(p);
    scrollDown();
  }

  function scene() {
    const f = el("figure", "scene");
    const img = el("img");
    img.src = currentCharacter() === "alfly" ? ASSETS.alflyScene : ASSETS.scene;
    img.alt = "Fred Quenza alla radio di bordo, nell'hangar";
    f.appendChild(img);
    ui.log.appendChild(f);
  }

  /* ---------------- schema ---------------- */
  // opts: { proc, onSelect, version, bpmn }
  function diagramCard(opts) {
    opts = opts || {};
    const proc = opts.proc || FLOW.process;
    const card = el("div", "diagram-card");
    if (opts.version) card.appendChild(el("div", "version", proc.title + ", versione " + opts.version));
    const sc = el("div", "diagram-scroll");
    // il ruolo scelto da approfondire resta evidenziato nella mappa intera (tranne nella mappa aggregata)
    if (opts.highlightLane === undefined && state.memory.focus && !proc.aggregated) {
      const li = proc.lanes.indexOf(state.memory.focus.ruolo);
      if (li >= 0) opts.highlightLane = li;
    }
    const view = () => ({ size: "compact", onSelect: opts.onSelect, highlightLane: opts.highlightLane,
                          dimOthers: opts.dimOthers, selectableIds: opts.selectableIds });
    sc.appendChild(FredDiagram.render(proc, Object.assign(view(), { selectedId: opts.selectedId, selectedIds: opts.selectedIds })));
    card._redraw = (ids) => {
      sc.innerHTML = "";
      sc.appendChild(FredDiagram.render(proc, Object.assign(view(), { selectedIds: ids })));
    };
    // dopo la scelta lo schema non è più toccabile: niente tocchi "a vuoto" sulle mappe precedenti
    card._freeze = (ids) => { opts.onSelect = null; card._redraw(ids || []); };
    card.appendChild(sc);
    card.appendChild(FredDiagram.legend(proc));
    if (opts.quote) {
      const q = el("blockquote", "quote");
      q.appendChild(el("strong", null, "Le tue parole"));
      q.appendChild(document.createTextNode("«" + opts.quote + "»"));
      card.appendChild(q);
    }
    const row = el("div", "row");
    const big = el("button", "btn btn-ghost", "Ingrandisci lo schema");
    big.type = "button";
    big.addEventListener("click", () => openModal(opts.onSelect, proc));
    row.appendChild(big);
    if (opts.bpmn) {
      const dl = el("button", "btn btn-ghost", "Scarica BPMN");
      dl.type = "button";
      dl.addEventListener("click", () => downloadBPMN(proc));
      row.appendChild(dl);
    }
    card.appendChild(row);
    ui.log.appendChild(card);
    saveMapImage(proc);
    scrollDown(card);
    scrollDown();
    return card;
  }

  /* ---------------- scarica / copia ---------------- */
  function downloadText(text, fileName, mime) {
    try {
      const url = URL.createObjectURL(new Blob([text], { type: mime }));
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) {
      FredLog.error("[Fred] download non riuscito", err);
    }
  }

  async function copyText(text, btn) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; }
    catch (e) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { ok = document.execCommand("copy"); } catch (e2) { ok = false; }
      ta.remove();
    }
    if (btn) {
      const old = btn.textContent;
      btn.textContent = ok ? "Copiato" : "Copia non riuscita";
      setTimeout(() => { btn.textContent = old; }, 1800);
    }
  }

  function downloadBPMN(proc) {
    downloadText(FredBPMN.toXML(proc), FredBPMN.fileName(proc), "application/xml");
  }
  function copyBPMN(proc, btn) { return copyText(FredBPMN.toXML(proc), btn); }

  let modalProc = null;
  let lastFocus = null;
  function openModal(onSelect, proc) {
    proc = proc || FLOW.process;
    lastFocus = document.activeElement;
    modalProc = proc;
    ui.modalTitle.textContent = proc.title;
    ui.modalHint.textContent = onSelect
      ? "Tocca il passaggio che per te va in modo diverso."
      : proc.nodes.some((n) => n.isNew) ? "In verde i passaggi che hai cambiato tu."
      : (proc === FLOW.process || proc === FLOW.process2) ? "Mappa di partenza, da correggere con le tue parole."
      : "La tua versione della mappa. Puoi scaricarla in formato BPMN 2.0.";
    ui.modalDiagram.innerHTML = "";
    ui.modalDiagram.appendChild(FredDiagram.render(proc, {
      size: "full",
      onSelect: onSelect ? (n) => { closeModal(); onSelect(n); } : null
    }));
    ui.modalDiagram.appendChild(FredDiagram.legend(proc));
    ui.modalNotes.innerHTML = "";
    proc.nodes.filter((n) => n.status !== "confirmed" || n.isNew).forEach((n) => {
      const box = el("div", "note" + (n.isNew ? " note-new" : n.status === "variant" ? " note-var" : ""));
      box.appendChild(el("strong", null, n.label));
      box.appendChild(document.createTextNode(
        n.note ? n.note
        : n.isNew ? "Cambiato da te."
        : n.status === "variant" ? "Variante segnalata."
        : "Da verificare: passaggio dedotto, da confermare."));
      ui.modalNotes.appendChild(box);
    });
    ui.modal.hidden = false;
    ui.modalClose.focus();
  }
  function closeModal() {
    ui.modal.hidden = true;
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
  }
  ui.modalClose.addEventListener("click", closeModal);
  ui.bpmnDownload.addEventListener("click", () => { if (modalProc) downloadBPMN(modalProc); });
  ui.bpmnCopy.addEventListener("click", () => { if (modalProc) copyBPMN(modalProc, ui.bpmnCopy); });
  ui.modal.addEventListener("click", (e) => { if (e.target === ui.modal) closeModal(); });
  ui.modal.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

  /* ---------------- sessione del mercoledì: domande ---------------- */
  /* ---------------- motore delle domande (Fred e Al Fly) ---------------- */
  const CHANGE_TEXTS = {
    thinkingIntegrate: "Sto aggiornando la mappa…",
    reflectIntro: "Quindi, se ho capito, {summary}. Ho aggiornato la mappa così:",
    reflectAsk: "È così?", askCorrect: "Dimmi cosa correggere.", correctPlaceholder: "Scrivi qui…",
    fallbackNote: "Ho annotato le tue parole sul passaggio “{passaggio}”, così come le hai scritte."
  };

  function askFrequency(q) { return rec("freq", () => askFrequencyLive(q)); }
  function askFrequencyLive(q) {
    return new Promise((resolve) => {
      clearComposer();
      const num = el("input", "num-input");
      num.type = "number"; num.min = "0"; num.step = "1"; num.placeholder = "N° volte";
      num.setAttribute("aria-label", "Numero di volte");
      const row = el("div", "input-row"); row.appendChild(num); ui.composer.appendChild(row);
      ui.composer.appendChild(el("div", "field-label", "…e scegli l'unità:"));
      const chips = el("div", "chips");
      q.units.forEach((u) => {
        const b = el("button", "chip", u); b.type = "button";
        b.addEventListener("click", () => {
          const n = parseInt(num.value, 10);
          if (!(n >= 0)) { num.focus(); num.classList.add("needs-value"); return; }
          resolve(n + " " + u);
        });
        chips.appendChild(b);
      });
      ui.composer.appendChild(chips);
      num.focus({ preventScroll: true });
      scrollDown();
    });
  }

  function askMulti(q) { return rec("multi", () => askMultiLive(q)); }
  function askMultiLive(q) {
    return new Promise((resolve) => {
      clearComposer();
      const picked = [];
      const chips = el("div", "chips");
      const ta = el("textarea"); ta.rows = 1; ta.placeholder = q.placeholder || "Altro…"; ta.setAttribute("aria-label", "Altro");
      const done = el("button", "btn btn-primary", q.doneLabel || "Fatto"); done.type = "button"; done.disabled = true;
      const refresh = () => { done.disabled = !picked.length && !ta.value.trim(); };
      q.options.forEach((o) => {
        const b = el("button", "chip", o); b.type = "button"; b.setAttribute("aria-pressed", "false");
        b.addEventListener("click", () => {
          const i = picked.indexOf(o);
          if (i >= 0) picked.splice(i, 1); else picked.push(o);
          b.setAttribute("aria-pressed", String(i < 0)); b.classList.toggle("chip-on", i < 0); refresh();
        });
        chips.appendChild(b);
      });
      ta.addEventListener("input", refresh);
      const row = el("div", "input-row"); row.appendChild(ta);
      ui.composer.appendChild(chips); ui.composer.appendChild(row); ui.composer.appendChild(done);
      done.addEventListener("click", () => resolve({ options: picked.slice(), other: ta.value.trim() }));
      scrollDown();
    });
  }

  function pickSteps(q, proc, multiple) {
    const r = takeReplay("pick");
    if (r) {                 // risposta già data: si ridisegna la scelta e si va avanti
      const nodes = r.v.map((id) => proc.nodes.find((n) => n.id === id)).filter(Boolean);
      diagramCard({ proc: proc, selectedIds: nodes.map((n) => n.id) });
      state.rec.push(r); return Promise.resolve(nodes);
    }
    return rec("pick", () => pickStepsLive(q, proc, multiple), (nodes) => nodes.map((n) => n.id));
  }
  function pickStepsLive(q, proc, multiple) {
    return new Promise((done) => {
      const chosen = [];
      const resolve = (nodes) => { card._freeze(nodes.map((n) => n.id)); done(nodes); };
      let doneBtn = null;
      const only = q.selectableIds || (q.onlyContext ? proc.nodes.filter((n) => n.status === "context").map((n) => n.id) : undefined);
      const card = diagramCard({ proc: proc, selectedIds: [], selectableIds: only, onSelect: (node) => {
        if (!multiple) { resolve([node]); return; }
        const i = chosen.findIndex((n) => n.id === node.id);
        if (i >= 0) chosen.splice(i, 1); else chosen.push(node);
        card._redraw(chosen.map((n) => n.id));
        doneBtn.disabled = !chosen.length;
        doneBtn.textContent = (q.doneLabel || "Fatto") + (chosen.length ? " (" + chosen.length + ")" : "");
      } });
      const buttons = [];
      if (multiple) buttons.push({ label: q.doneLabel || "Fatto", primary: true, onClick: () => resolve(chosen.slice()) });
      if (q.noneLabel) buttons.push({ label: q.noneLabel, onClick: () => resolve([]) });
      actions(buttons);
      if (multiple) { doneBtn = ui.composer.querySelector(".btn-primary"); doneBtn.disabled = true; }
    });
  }

  /* ---------------- la mappa nasce dalle parole della persona ----------------
     "steps": la persona scrive i passaggi uno alla volta; ognuno diventa un riquadro, testo invariato.
     "assignRoles": per ogni passaggio indica chi lo fa; i ruoli diventano le colonne della mappa. */
  function splitSteps(text) {
    return String(text).split(/\r?\n|;/)
      .map((s) => s.replace(/^\s*(?:\d+\s*[.)\-:]|[-•*–])\s*/, "").trim())
      .filter(Boolean);
  }
  function askSteps(q) { return rec("steps", () => askStepsLive(q)); }
  function askStepsLive(q) {
    return new Promise((resolve) => {
      clearComposer();
      const steps = (takePartial("steps") || []).slice();
      const list = el("ol", "steps-list");
      const row = el("div", "input-row");
      const inp = el("input", "step-input");
      inp.type = "text"; inp.enterKeyHint = "next"; inp.setAttribute("aria-label", "Nuovo passaggio");
      const add = el("button", "send"); add.type = "button"; add.setAttribute("aria-label", "Aggiungi il passaggio");
      add.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
      row.appendChild(inp); row.appendChild(add);
      const done = el("button", "btn btn-primary", q.doneLabel || "Ho finito"); done.type = "button";
      const hint = el("div", "steps-hint", q.hint || "");
      const redraw = () => {
        list.innerHTML = "";
        steps.forEach((s, i) => {
          const li = el("li");
          li.appendChild(el("span", "n", String(i + 1)));
          li.appendChild(el("span", "t", s));
          const x = el("button", "x", "✕"); x.type = "button"; x.setAttribute("aria-label", "Togli il passaggio " + (i + 1));
          x.addEventListener("click", () => { steps.splice(i, 1); redraw(); inp.focus({ preventScroll: true }); });
          li.appendChild(x);
          list.appendChild(li);
        });
        list.hidden = !steps.length;
        setPartial("steps", steps.slice());
        inp.placeholder = "Passaggio " + (steps.length + 1) + "…";
        add.disabled = !inp.value.trim();
        const min = q.min || 2;
        done.disabled = steps.length + (inp.value.trim() ? 1 : 0) < min;
        list.scrollTop = list.scrollHeight;
        scrollDown();
      };
      const push = () => { splitSteps(inp.value).forEach((s) => steps.push(s)); inp.value = ""; redraw(); inp.focus({ preventScroll: true }); };
      inp.addEventListener("input", redraw);
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); if (inp.value.trim()) push(); } });
      inp.addEventListener("paste", (e) => {
        const t = (e.clipboardData || window.clipboardData).getData("text");
        if (/\n/.test(t)) { e.preventDefault(); inp.value = t; push(); }
      });
      add.addEventListener("click", () => { if (inp.value.trim()) push(); });
      done.addEventListener("click", () => {
        if (inp.value.trim()) splitSteps(inp.value).forEach((s) => steps.push(s));
        if (steps.length >= (q.min || 2)) resolve(steps.slice());
      });
      ui.composer.appendChild(hint); ui.composer.appendChild(list); ui.composer.appendChild(row); ui.composer.appendChild(done);
      if (q.allowNone) {
        const none = el("button", "link-btn", q.noneLabel || "Nessuna"); none.type = "button";
        none.addEventListener("click", () => resolve([]));
        ui.composer.appendChild(none);
      }
      redraw();
      inp.focus({ preventScroll: true });
    });
  }
  // aggiunge alla mappa le attività che vengono prima dell'inizio o dopo la fine, in una colonna a parte
  function addContext(p, items, side) {
    const laneName = side === "before" ? "Attività precedenti" : "Attività successive";
    p.nodes.filter((n) => n.status === "context" && n.context === side).map((n) => n.id).forEach((id) => deleteNode(p, id));
    let lane = p.lanes.indexOf(laneName);
    if (lane < 0) {
      if (side === "before") { p.lanes.unshift(laneName); p.nodes.forEach((n) => { n.lane += 1; }); lane = 0; }
      else { p.lanes.push(laneName); lane = p.lanes.length - 1; }
    }
    const anchor = side === "before" ? p.nodes.find((n) => n.type === "start") : p.nodes.filter((n) => n.type === "end").pop();
    let k = 1; const nid = () => { while (p.nodes.some((n) => n.id === "c" + k)) k++; return "c" + k++; };
    const made = items.map((label) => ({ id: nid(), type: "task", lane: lane, status: "context", context: side, label: label }));
    made.forEach((n) => p.nodes.push(n));
    made.slice(1).forEach((n, i) => p.edges.push({ from: made[i].id, to: n.id }));
    if (anchor && made.length) {
      if (side === "before") p.edges.push({ from: made[made.length - 1].id, to: anchor.id });
      else p.edges.push({ from: anchor.id, to: made[0].id });
    }
    return p;
  }
  function procFromSteps(steps, title) {
    const nodes = steps.map((s, i) => ({ id: "p" + (i + 1), type: i === 0 ? "start" : i === steps.length - 1 ? "end" : "task",
                                         lane: 0, status: "confirmed", label: s }));
    const edges = nodes.slice(1).map((n, i) => ({ from: nodes[i].id, to: n.id }));
    const t = String(title || ATT_TITOLO);
    return FredDiagram.autoLayout({ title: t.charAt(0).toUpperCase() + t.slice(1), lanes: ["Da indicare"], nodes: nodes, edges: edges });
  }
  function askRoles(q, proc) { return rec("roles", () => askRolesLive(q, proc)); }
  function askRolesLive(q, proc) {
    return new Promise((resolve) => {
      const order = proc.nodes.slice();
      const roles = [];
      const chosen = [];
      let i = 0;
      const started = takePartial("roles");
      if (started && Array.isArray(started.chosen) && started.chosen.length < order.length) {
        started.chosen.forEach((r) => chosen.push(r)); (started.roles || []).forEach((r) => roles.push(r)); i = chosen.length;
      }
      const step = () => {
        clearComposer();
        const n = order[i];
        const box = el("div", "role-step");
        const num = el("span", "role-num", String(i + 1));
        num.setAttribute("aria-label", "Passaggio " + (i + 1) + " di " + order.length);
        box.appendChild(num);
        box.appendChild(el("span", "role-label", n.label));
        ui.composer.appendChild(box);
        const chips = el("div", "chips");
        roles.concat([q.noneLabel || "Non saprei"]).forEach((r) => {
          const c = el("button", "chip", r); c.type = "button";
          c.addEventListener("click", () => pick(r));
          chips.appendChild(c);
        });
        ui.composer.appendChild(chips);
        if (roles.length) { const lab = el("div", "field-label", "Oppure scrivilo tu"); ui.composer.appendChild(lab); }
        const row = el("div", "input-row");
        const inp = el("input", "step-input"); inp.type = "text"; inp.placeholder = q.placeholder || "Scrivi il ruolo…";
        inp.setAttribute("aria-label", "Chi fa questo passaggio");
        const ok = el("button", "send"); ok.type = "button"; ok.disabled = true; ok.setAttribute("aria-label", "Conferma il ruolo");
        ok.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        inp.addEventListener("input", () => { ok.disabled = !inp.value.trim(); });
        inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); if (inp.value.trim()) pick(inp.value.trim()); } });
        ok.addEventListener("click", () => { if (inp.value.trim()) pick(inp.value.trim()); });
        row.appendChild(inp); row.appendChild(ok); ui.composer.appendChild(row);
        if (q.roleHint) ui.composer.appendChild(el("div", "field-label role-hint", q.roleHint));
        if (i > 0) {
          const back = el("button", "link-btn role-back", "‹ Passaggio precedente"); back.type = "button";
          back.addEventListener("click", () => { i--; chosen.pop(); setPartial("roles", { chosen: chosen.slice(), roles: roles.slice() }); step(); });
          ui.composer.appendChild(back);
        }
        if (!roles.length) inp.focus({ preventScroll: true });
        scrollDown();
      };
      const pick = (r) => {
        const same = roles.find((x) => x.toLowerCase() === r.toLowerCase());
        if (!same && r !== (q.noneLabel || "Non saprei")) roles.push(r);
        chosen.push(same || r);
        i++;
        setPartial("roles", { chosen: chosen.slice(), roles: roles.slice() });
        if (i < order.length) step(); else resolve(chosen.slice());
      };
      step();
    });
  }

  async function askQuestion(run, q, ctx) {
    // "map": "y" = la domanda riguarda la mappa dell'attività scelta da approfondire (Y), non quella del processo (X)
    if (q.map === "y" && !ctx.inY) {
      const saved = { proc: ctx.proc, built: ctx.built };
      ctx.proc = ctx.procY || (state.memory.procY ? FredDiagram.autoLayout(clone(state.memory.procY)) : null);
      ctx.built = !!ctx.proc;
      ctx.inY = true; state.inY = true;
      try { await askQuestion(run, q, ctx); }
      finally { if (ctx.built) ctx.procY = ctx.proc; ctx.proc = saved.proc; ctx.built = saved.built; ctx.inY = false; state.inY = false; }
      return;
    }
    const yLabel = (state.memory.focus || {}).label || "";
    const text = fill(q.text, { passaggio: ctx.node ? ctx.node.label : "", y: yLabel });
    if (q.type === "steps") {
      await fredSay(text, run);
      const steps = await askSteps(q);
      guard(run); clearComposer();
      addMsg("user", steps.map((s, i) => (i + 1) + ". " + s).join("\n"), "msg-list");
      saveAnswer(q.id, steps.join("\n"));
      if (ctx.inY) {
        ctx.proc = procFromSteps(steps, yLabel);
        ctx.built = true;
        state.memory.procY = ctx.proc;
        saveProgress();
      } else if (PILOT.mappaDaRacconto !== false) {
        ctx.proc = procFromSteps(steps);
        ctx.built = true;
        state.memory.proc = ctx.proc;
        saveProgress();
      }
      return;
    }
    if (q.type === "contextSteps") {
      await fredSay(text, run);
      const items = await askSteps(Object.assign({ min: 1, allowNone: true }, q));
      guard(run); clearComposer();
      if (!items.length) { addMsg("user", q.noneLabel || "Nessuna", "msg-skip"); saveAnswer(q.id, "nessuna"); return; }
      addMsg("user", items.map((s, i) => (i + 1) + ". " + s).join("\n"), "msg-list");
      ctx.proc = FredDiagram.autoLayout(addContext(clone(ctx.proc), items, q.side));
      if (!ctx.inY) state.memory.proc = ctx.proc;
      saveAnswer(q.id, items.join("\n"));
      saveProgress();
      await fredSay(q.side === "before" ? "Le ho aggiunte alla mappa, prima dell'inizio." : "Le ho aggiunte alla mappa, dopo la fine.", run);
      diagramCard({ proc: ctx.proc });
      return;
    }
    if (q.type === "pickRole") {
      // dopo la mappa dell'intero processo si analizza il lavoro di un solo ruolo
      const lanes = ctx.proc.lanes.filter((l, i) => l !== "Non indicato" && ctx.proc.nodes.some((n) => n.lane === i));
      if (!lanes.length) return;
      await fredSay(text, run);
      let role = lanes[0];
      if (lanes.length > 1) { const k = await choose(lanes); guard(run); clearComposer(); role = lanes[k]; }
      addMsg("user", role);
      ctx.role = role;
      state.memory.focus = { ruolo: role };
      saveAnswer(q.id, role);
      return;
    }
    if (q.type === "pickActivity") {
      const role = ctx.role || (state.memory.focus || {}).ruolo || null;
      const li = role ? ctx.proc.lanes.indexOf(role) : -1;
      const nodes = li >= 0 ? ctx.proc.nodes.filter((n) => n.lane === li) : ctx.proc.nodes.slice();
      if (!nodes.length) return;
      // si possono scegliere più attività: poi Fred le fa approfondire una alla volta (vedi runDomande)
      await fredSay(fill(q.text, { ruolo: role }), run);
      let chosen = await pickSteps({ selectableIds: nodes.map((n) => n.id), doneLabel: q.doneLabel || "Fatto", noneLabel: null }, ctx.proc, true);
      guard(run); clearComposer();
      if (!chosen.length) chosen = [nodes[0]];
      addMsg("user", chosen.map((n) => "“" + n.label + "”").join(", "));
      state.memory.ys = chosen.map((n) => ({ id: n.id, label: n.label, ruolo: role, procY: null, approvedProcY: null }));
      state.memory.focus = null; state.memory.procY = null; state.memory.approvedProcY = null;
      saveAnswer(q.id, chosen.map((n) => n.id).join(","), chosen.map((n) => n.label).join(", "));
      saveProgress();
      return;
    }
    if (q.type === "assignRoles") {
      if (!ctx.built) return askQuestion(run, Object.assign({}, q, { type: "selectSteps",
        text: "Collocale nella mappa: tocca i passaggi in cui intervengono, poi premi «Fatto»." }), ctx);
      await fredSay(text, run);
      const chosen = await askRoles(q, ctx.proc);
      guard(run); clearComposer();
      const p = clone(ctx.proc);
      const lanes = [];
      p.nodes.forEach((n, k) => {
        const r = chosen[k] === (q.noneLabel || "Non saprei") ? "Non indicato" : chosen[k];
        let li = lanes.indexOf(r);
        if (li < 0) { lanes.push(r); li = lanes.length - 1; }
        n.lane = li;
      });
      p.lanes = lanes;
      ctx.proc = FredDiagram.autoLayout(p);
      if (ctx.inY) state.memory.procY = ctx.proc; else state.memory.proc = ctx.proc;
      addMsg("user", p.nodes.map((n) => "“" + n.label + "”: " + lanes[n.lane]).join("\n"), "msg-list");
      saveAnswer(q.id, JSON.stringify(p.nodes.map((n) => ({ passaggio: n.label, ruolo: lanes[n.lane] }))));
      saveAnswer(ctx.inY ? "schema_iniziale_attivita" : "schema_iniziale", JSON.stringify({ title: p.title, lanes: p.lanes,
        nodes: p.nodes.map((n) => ({ id: n.id, type: n.type, lane: n.lane, label: n.label })),
        edges: p.edges.map((e) => ({ from: e.from, to: e.to, label: e.label || "" })) }));
      await fredSay("Ecco la mappa con i tuoi passaggi e le tue parole.", run);
      if (ctx.inY && state.memory.proc) { saveActiveY(); diagramCard({ proc: mergeYs(state.memory.proc, ysList()) }); }   // l'approfondimento dentro la mappa del processo
      else diagramCard({ proc: ctx.proc });
      return;
    }
    if (q.type === "selectStep" || q.type === "selectSteps") {
      if (q.onlyContext && !ctx.proc.nodes.some((n) => n.status === "context")) {
        saveAnswer(q.id, "nessuna (nessuna attività precedente o successiva indicata)");
        return;
      }
      await fredSay(text, run);
      if (q.note) addMsg("fred", q.note, "msg-note");
      const nodes = await pickSteps(q, ctx.proc, q.type === "selectSteps");
      guard(run); clearComposer();
      if (!nodes.length) { addMsg("user", q.noneLabel); saveAnswer(q.id, "nessuno"); return; }
      addMsg("user", nodes.map((n) => "“" + n.label + "”").join(", "));
      saveAnswer(q.id, nodes.map((n) => n.id).join(","), nodes.map((n) => n.label).join(" | "));
      const target = nodes.length === 1 ? nodes[0] : { id: null, label: nodes.map((n) => n.label).join(", ") };
      for (const f of q.followUps || []) await askQuestion(run, f, Object.assign({}, ctx, { node: target }));
      return;
    }
    if (q.type === "mapChange") {
      await fredSay(text, run);
      const yes = await new Promise((resolve) => actions([
        { label: q.options[0], primary: true, onClick: () => resolve(true) },
        { label: q.options[1], onClick: () => resolve(false) }]));
      guard(run); clearComposer();
      addMsg("user", yes ? q.options[0] : q.options[1]);
      if (!yes) return;
      let which = "x";
      saveActiveY();
      const ysm = ysList().map((y, k) => ({ y: y, k: k })).filter((o) => o.y.procY);
      if (ysm.length) {
        await fredSay(q.askWhich || "Quale mappa?", run);
        const opts = [fill(q.whichX || "La mappa del processo", {})].concat(ysm.map((o) => fill(q.whichY || "La mappa di «{y}»", { y: o.y.label })));
        const k = await choose(opts); guard(run); clearComposer(); addMsg("user", opts[k]);
        if (k > 0) { activateY(ysm[k - 1].k); which = "y"; }
      }
      if (which === "y") {
        const py = FredDiagram.autoLayout(clone(state.memory.procY));
        diagramCard({ proc: py });
        const res = await editMap(run, py, { askSelect: q.askSelect, askHow: q.askHow, memKey: "procY" });
        if (res.changed) ctx.procY = res.proc;
        saveActiveY(); saveProgress();
        return;
      }
      const res = await editMap(run, ctx.proc, { askSelect: q.askSelect, askHow: q.askHow });
      if (res.changed) ctx.proc = FredDiagram.autoLayout(clone(res.proc));
      return;
    }
    await fredSay(text, run);
    let answer;
    if (q.type === "frequency") {
      answer = await askFrequency(q);
      guard(run); clearComposer(); addMsg("user", answer); saveAnswer(q.id, answer);
    } else if (q.type === "multiChoice") {
      const m = await askMulti(q);
      guard(run); clearComposer();
      answer = m.options.concat(m.other ? [m.other] : []).join(", ");
      addMsg("user", answer); saveAnswer(q.id, answer);
    } else {
      const ans = await askText({ options: q.type === "choice" ? q.options : null, placeholder: q.placeholder, optional: q.optional });
      guard(run); clearComposer();
      if (ans.kind === "skip") { addMsg("user", "Domanda saltata", "msg-skip"); saveAnswer(q.id, null); return; }
      answer = ans.text; addMsg("user", answer); saveAnswer(q.id, answer);
      if (ctx.collected) ctx.collected.push("Domanda: " + text + " Risposta: " + answer);
    }
    for (const f of ((q.followUpsIf || {})[answer] || [])) await askQuestion(run, f, ctx);
    for (const f of q.followUps || []) await askQuestion(run, f, ctx);
  }

  async function runDomande(run, ses) {
    if (ses.showScene) scene();
    let greeting = ses.greeting;
    let qs = ses.questions;
    const lc = state.memory.lastChange;
    const followUp = !!(ses.greetingIfChange && lc && lc.edits);
    if (followUp) {
      greeting = ses.greetingIfChange
        .map((l) => fill(l, { summary: lc.summary, passaggio: lc.node, testo: lc.text }));
      // domande sul caso che ha descritto lui, poi quelle generali
      const asks = ses.modelFollowUps === false ? [] : (state.memory.followUps || ses.fallbackFollowUps || []);
      qs = asks.map((t, i) => ({ id: "approfondimento-" + (i + 1), type: "open", text: t,
        placeholder: "Racconta con parole tue…", ack: ["Grazie, mi è utile."] }))
        .concat(ses.questions);   // prima le domande sul suo caso, poi tutte quelle della tappa
    }
    const collected = [];
    const focus = ysList().length ? ysList().map((y) => y.label).join("», «") : (state.memory.focus && state.memory.focus.label);
    greeting = greeting.filter((l) => focus || l.indexOf("{focus}") < 0).map((l) => fill(l, { focus: focus || "" }));
    for (const line of greeting) await fredSay(line, run);
    guard(run);
    await new Promise((resolve) => actions([
      { label: ses.showStart ? "Iniziamo" : "Va bene", primary: true, onClick: resolve },
      { label: "Più tardi", onClick: minimize }
    ]));
    guard(run);
    clearComposer();

    // mappa su cui indicare i passaggi: quella della persona, se l'ha già corretta, altrimenti quella di base
    const ctx = { ses: ses, proc: FredDiagram.autoLayout(clone(state.memory.proc || FLOW.process)), node: null, collected: collected };
    ctx.proc.nodes.forEach((n) => { delete n.isNew; });
    let shown = false;
    for (let qi = 0; qi < qs.length; qi++) {
      const q = qs[qi];
      if (!shown && ["selectStep", "selectSteps", "mapChange"].includes(q.type)) { diagramCard({ proc: ctx.proc }); shown = true; }
      if (q.type === "assignRoles") shown = true;      // la mappa compare alla fine dell'assegnazione
      for (const line of [].concat(q.before || [])) await fredSay(line, run);   // messaggi di Fred prima della domanda
      await askQuestion(run, q, ctx);
      if (q.type === "pickActivity") {
        // le domande sull'attività (map: "y") che seguono si ripetono per ogni attività scelta
        const group = [];
        while (qi + 1 < qs.length && qs[qi + 1].map === "y") group.push(qs[++qi]);
        const ys = ysList();
        for (let k = 0; k < ys.length; k++) {
          activateY(k);
          ctx.procY = null; ctx.built = false;
          if (ys.length > 1) await fredSay(fill(q.eachIntro || "Approfondiamo «{y}».", { y: ys[k].label, n: k + 1, tot: ys.length }), run);
          for (const f of q.followUps || []) await askQuestion(run, f, ctx);
          for (const g of group) await askQuestion(run, g, ctx);
          saveActiveY(); saveProgress();
        }
        mergeYsForGood();
        if (state.memory.proc) ctx.proc = FredDiagram.autoLayout(clone(state.memory.proc));
        ctx.procY = null;
        ctx.built = true;
      }
    }
    if (followUp) state.memory.answers2 = collected.join("\n");
    await fredSay(ses.closing, run);
    if (ses.progress) progress(ses.progress.done, ses.progress.total, ses.progress.label);
    finish();
  }

  /* ---------------- sessione di verifica (venerdì) ----------------
     Se il dipendente dice "Non proprio" e spiega come lavora, Fred:
     1. chiede al modello di integrare ESATTAMENTE le sue parole nello schema;
     2. gli restituisce una riformulazione ("Quindi, se ho capito bene, …")
        e lo schema aggiornato, con i passaggi nuovi evidenziati;
     3. gli chiede se è giusto e, se no, corregge.
     Senza modello, annota le sue parole sul passaggio, così come le ha scritte.
     Le tappe successive ripartono da questo schema. */
  const clone = (p) => JSON.parse(JSON.stringify(p));
  const fill = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));

  // segna come "nuovi" i passaggi aggiunti o cambiati rispetto allo schema precedente
  function markNew(prev, next) {
    const old = {};
    (prev ? prev.nodes : []).forEach((n) => { old[n.id] = n; });
    const outs = (p, id) => p.edges.filter((e) => e.from === id).map((e) => e.to + ":" + (e.label || "")).sort().join("|");
    next.nodes.forEach((n) => {
      const o = old[n.id];
      n.isNew = !!prev && (!o || o.label !== n.label || o.type !== n.type || outs(prev, n.id) !== outs(next, n.id));
    });
    return next;
  }

  function localAnnotate(proc, node, text) {
    const p = clone(proc);
    p.nodes.forEach((n) => { n.isNew = false; });
    const n = p.nodes.find((x) => x.id === node.id);
    if (n) { n.status = "variant"; n.note = "Detto da te: «" + text + "»"; n.isNew = true; }
    return p;
  }

  async function integrateChange(run, ses, proc, node, text, opts) {
    opts = opts || {};
    let current = proc;
    let userText = text;
    for (let round = 0; round < 3; round++) {
      const wait = thinking(ses.thinkingIntegrate);
      let res = null;
      try { res = await FredLLM.integrate(current, { kind: "fix", node: node.label, text: userText }); }
      catch (err) { FredLog.error("[Fred] integrazione non riuscita", err); }
      wait.remove();
      guard(run);

      if (!res || !res.summary) {
        // nessun modello (o nessun cambiamento capito): le sue parole restano, testuali
        const annotated = localAnnotate(current, node, text);
        await fredSay(fill(ses.fallbackNote, { passaggio: node.label }), run);
        diagramCard({ proc: annotated, bpmn: true, quote: text });
        state.memory.proc = annotated;
        state.memory.lastChange = { node: node.label, text: text, summary: null };
        state.memory.followUps = null;
        return annotated;
      }

      const updated = markNew(proc, FredDiagram.autoLayout(res.process));
      await fredSay(fill(ses.reflectIntro, { summary: res.summary }), run);
      diagramCard({ proc: updated, bpmn: true, quote: text });
      if (opts.noConfirm) {          // la conferma arriva con la domanda di approvazione
        state.memory.proc = updated;
        state.memory.lastChange = { node: node.label, text: text, summary: res.summary };
        return updated;
      }
      await fredSay(ses.reflectAsk, run);
      const right = await new Promise((resolve) => actions([
        { label: "Sì, è così", primary: true, onClick: () => resolve(true) },
        { label: "Non esattamente", onClick: () => resolve(false) }
      ]));
      guard(run);
      clearComposer();
      addMsg("user", right ? "Sì, è così" : "Non esattamente");

      state.memory.proc = updated;
      state.memory.lastChange = { node: node.label, text: text, summary: res.summary };
      state.memory.followUps = res.followUps && res.followUps.length ? res.followUps : null;
      if (right || round === 2) return updated;

      await fredSay(ses.askCorrect, run);
      const corr = await askText({ placeholder: ses.correctPlaceholder });
      guard(run);
      clearComposer();
      addMsg("user", corr.text);
      saveAnswer("correzione", corr.text);
      current = updated;
      userText = text + " — Correzione del dipendente alla tua interpretazione: " + corr.text;
    }
  }


  /* ---------------- la persona modifica la mappa (senza modello) ----------------
     Ogni modifica esegue alla lettera ciò che la persona sceglie e scrive:
     riscrivere, eliminare, aggiungere prima o dopo, cambiare chi lo fa, commentare. */
  const isTerminal = (n) => n.type === "start" || n.type === "end";
  const q2 = (s) => "“" + s + "”";

  function choose(list) { return rec("choose", () => chooseLive(list)); }
  function chooseLive(list) {          // pulsanti a scelta; restituisce l'indice
    return new Promise((resolve) => {
      clearComposer();
      const chips = el("div", "chips");
      list.forEach((label, i) => {
        const b = el("button", "chip", label); b.type = "button";
        b.addEventListener("click", () => resolve(i));
        chips.appendChild(b);
      });
      ui.composer.appendChild(chips);
      chips.querySelector("button").focus({ preventScroll: true });
      scrollDown();
    });
  }
  function newNodeId(p) { let i = 1; while (p.nodes.some((n) => n.id === "u" + i)) i++; return "u" + i; }
  function pruneLanes(p) {         // toglie le colonne rimaste vuote
    const used = Array.from(new Set(p.nodes.map((n) => n.lane))).sort((a, b) => a - b);
    const idx = {}; used.forEach((l, i) => { idx[l] = i; });
    p.lanes = used.map((l) => p.lanes[l]);
    p.nodes.forEach((n) => { n.lane = idx[n.lane]; });
  }
  function deleteNode(p, id) {     // toglie il passaggio e ricollega chi viene prima con chi viene dopo
    const ins = p.edges.filter((e) => e.to === id && e.from !== id);
    const outs = p.edges.filter((e) => e.from === id && e.to !== id);
    p.edges = p.edges.filter((e) => e.from !== id && e.to !== id);
    p.nodes = p.nodes.filter((n) => n.id !== id);
    ins.forEach((i) => outs.forEach((o) => {
      if (i.from === o.to || p.edges.some((e) => e.from === i.from && e.to === o.to)) return;
      const label = i.label || o.label;
      p.edges.push(label ? { from: i.from, to: o.to, label: label } : { from: i.from, to: o.to });
    }));
    pruneLanes(p);
  }
  async function askLane(run, p, prompt) {
    await fredSay(prompt, run);
    const ans = await askText({ options: p.lanes.slice(), placeholder: "Scrivi il ruolo…" });
    guard(run); clearComposer(); addMsg("user", ans.text);
    let i = p.lanes.indexOf(ans.text);
    if (i < 0) { p.lanes.push(ans.text); i = p.lanes.length - 1; }
    return i;
  }

  // opts: { askSelect, askHow, node }  → restituisce la mappa modificata (o quella di prima, se annulla)
  async function editMap(run, proc, opts) {
    opts = opts || {};
    const wasInY = state.inY;
    if (opts.memKey === "procY") state.inY = true;
    try { return await editMapInner(run, proc, opts); } finally { state.inY = wasInY; }
  }
  async function editMapInner(run, proc, opts) {
    let p = clone(proc);
    p.nodes.forEach((n) => { delete n.isNew; });
    const log = [];
    let pre = opts.node ? p.nodes.find((n) => n.id === opts.node.id) : null;
    for (;;) {
      let node = pre; pre = null;
      if (!node) {
        await fredSay(opts.askSelect || "Tocca nella mappa il passaggio da modificare.", run);
        node = (await pickSteps({ noneLabel: "Annulla" }, p, false))[0];
        guard(run); clearComposer();
        if (!node) { addMsg("user", "Annulla", "msg-skip"); break; }
        node = p.nodes.find((n) => n.id === node.id);
        addMsg("user", "Il passaggio " + q2(node.label));
      }
      await fredSay("Cosa vuoi fare con " + q2(node.label) + "?", run);
      const menu = [
        { k: "riscrivi", l: "Riscrivilo" },
        { k: "elimina", l: "Eliminalo", ok: p.nodes.length > 2 },
        { k: "prima", l: "Aggiungi un passaggio prima" },
        { k: "dopo", l: "Aggiungi un passaggio dopo" },
        { k: "ruolo", l: "Cambia chi lo fa" },
        { k: "commento", l: "Lascia un commento" },
        { k: "annulla", l: "Annulla" }
      ].filter((m) => m.ok !== false);
      const pick = menu[await choose(menu.map((m) => m.l))];
      guard(run); clearComposer(); addMsg("user", pick.l, pick.k === "annulla" ? "msg-skip" : null);
      if (pick.k === "annulla") break;

      const before = node.label;
      let record = null;
      if (pick.k === "riscrivi") {
        await fredSay("Scrivilo con le tue parole: comparirà nella mappa esattamente così.", run);
        const a = await askText({ value: node.label, placeholder: "Scrivi qui…" });
        guard(run); clearComposer(); addMsg("user", a.text);
        node.label = a.text; node.status = "confirmed"; delete node.note; node.isNew = true; delete node.level; delete node.count;
        record = { azione: "riscritto", passaggio: before, testo: a.text };
        log.push("hai riscritto " + q2(before) + " come " + q2(a.text));
      } else if (pick.k === "elimina") {
        const wasType = node.type;
        const nextIds = p.edges.filter((e) => e.from === node.id).map((e) => e.to);
        const prevIds = p.edges.filter((e) => e.to === node.id).map((e) => e.from);
        deleteNode(p, node.id);
        // se era l'inizio (o la fine), il passaggio subito dopo (o prima) diventa l'inizio (o la fine)
        if (wasType === "start") nextIds.forEach((id) => { const n = p.nodes.find((x) => x.id === id); if (n && n.type === "task") n.type = "start"; });
        if (wasType === "end") prevIds.forEach((id) => {
          const n = p.nodes.find((x) => x.id === id);
          if (n && n.type === "task" && !p.edges.some((e) => e.from === id)) n.type = "end";
        });
        record = { azione: "eliminato", passaggio: before };
        log.push("hai eliminato " + q2(before));
      } else if (pick.k === "prima" || pick.k === "dopo") {
        await fredSay("Scrivi il nuovo passaggio con le tue parole.", run);
        const a = await askText({ placeholder: "Scrivi qui…" });
        guard(run); clearComposer(); addMsg("user", a.text);
        const lane = await askLane(run, p, "Chi lo fa?");
        const nid = newNodeId(p);
        // un passaggio aggiunto dentro un approfondimento è anche lui una sotto attività
        const subOf = node.sub || (pick.k === "dopo" && p.nodes.some((n) => n.sub === node.id) ? node.id : null);
        let newType = "task";
        if (pick.k === "dopo" && node.type === "end") { node.type = "task"; newType = "end"; }        // nuovo ultimo passaggio
        if (pick.k === "prima" && node.type === "start" && !subOf) { node.type = "task"; newType = "start"; }   // nuovo primo passaggio
        const nn = { id: nid, type: newType, lane: lane, status: "confirmed", label: a.text, isNew: true };
        if (subOf) nn.sub = subOf;
        p.nodes.push(nn);
        let branch = "";
        if (pick.k === "prima") {
          p.edges.filter((e) => e.to === node.id).forEach((e) => { e.to = nid; });
          p.edges.push({ from: nid, to: node.id });
        } else {
          let outs = p.edges.filter((e) => e.from === node.id);
          if (outs.length > 1) {
            const name = (e) => (e.label ? e.label + ": " : "") + "prima di " + q2((p.nodes.find((n) => n.id === e.to) || {}).label || "");
            await fredSay("In quale caso?", run);
            const i = await choose(outs.map(name));
            guard(run); clearComposer(); addMsg("user", name(outs[i]));
            outs = [outs[i]];
            branch = outs[0].label || "";
          }
          outs.forEach((e) => { e.from = nid; delete e.label; });
          p.edges.push(branch ? { from: node.id, to: nid, label: branch } : { from: node.id, to: nid });
        }
        record = { azione: "aggiunto " + pick.k, passaggio: before, testo: a.text, ruolo: p.lanes[lane], caso: branch };
        log.push("hai aggiunto " + q2(a.text) + " " + pick.k + " " + q2(before));
      } else if (pick.k === "ruolo") {
        const lane = await askLane(run, p, "Chi lo fa?");
        node.lane = lane; node.isNew = true; delete node.level; delete node.count;
        pruneLanes(p);
        record = { azione: "cambiato ruolo", passaggio: before, ruolo: p.lanes[node.lane] };
        log.push("hai indicato che " + q2(before) + " lo fa: " + p.lanes[node.lane]);
      } else if (pick.k === "commento") {
        await fredSay("Scrivi il tuo commento: lo riporto così come lo scrivi.", run);
        const a = await askText({ placeholder: "Scrivi qui…" });
        guard(run); clearComposer(); addMsg("user", a.text);
        node.status = "variant"; node.note = "Detto da te: «" + a.text + "»"; node.isNew = true; delete node.level; delete node.count;
        record = { azione: "commento", passaggio: before, testo: a.text };
        log.push("hai commentato " + q2(before));
      }
      p = FredDiagram.autoLayout(p);
      saveAnswer("modifica_mappa", JSON.stringify(record), before);
      if (opts.memKey) state.memory[opts.memKey] = p;
      else {
        state.memory.proc = p;
        state.memory.lastChange = { node: before, text: log.join("; "), summary: null, edits: true };
        state.memory.followUps = null;
      }
      saveProgress();
      await fredSay("Ecco la mappa con la tua modifica.", run);
      diagramCard({ proc: p, bpmn: true });
      await fredSay("Vuoi cambiare altro?", run);
      const more = await new Promise((resolve) => actions([
        { label: "Sì, un altro passaggio", primary: true, onClick: () => resolve(true) },
        { label: "No, ho finito", onClick: () => resolve(false) }]));
      guard(run); clearComposer(); addMsg("user", more ? "Sì, un altro passaggio" : "No, ho finito");
      if (!more) break;
    }
    return { proc: p, changed: log.length > 0, log: log };
  }

  // Domanda finale facoltativa di una verifica (es. "C'è altro che vuoi aggiungere?")
  async function finalQuestion(run, ses) {
    const q = ses.finalQuestion;
    if (!q) return;
    await fredSay(q.text, run);
    const ans = await askText({ placeholder: q.placeholder, optional: true });
    guard(run);
    clearComposer();
    if (ans.kind === "skip") addMsg("user", "Domanda saltata", "msg-skip");
    else { addMsg("user", ans.text); saveAnswer(q.id, ans.text); }
  }

  // Ultima fase: la persona approva lo schema (che finisce tra gli schemi confermati) o lo corregge
  /* ---------------- Al Fly: la mappa che unisce le mappe di tutti ----------------
     Le mappe confermate arrivano dal foglio (script, ?mappe=1). I passaggi simili
     (stesse parole importanti) diventano un solo riquadro; il colore dice in quante
     mappe compare: verde quasi tutte, arancio alcune, rosso poche. */
  const STOP = new Set(("il lo la i gli le l un uno una di a da in con su per tra fra del dello della dei degli delle dell al allo alla ai agli alle all " +
    "dal dallo dalla dai dagli dalle dall nel nello nella nei negli nelle nell sul sullo sulla sui sugli sulle sull e ed o che se poi " +
    "quando ci si mi ti vi ne non è viene vengono").split(" "));
  function keyWords(label) {
    return String(label).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/['’]/g, " ")
      .replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w && !STOP.has(w)).map((w) => w.slice(0, 5));
  }
  function similar(a, b) {
    if (!a.length || !b.length) return 0;
    const A = new Set(a), B = new Set(b);
    let common = 0; A.forEach((w) => { if (B.has(w)) common++; });
    return (2 * common) / (A.size + B.size);
  }
  function orderOf(p) {          // passaggi in ordine di percorso, dall'inizio
    const out = {}; p.nodes.forEach((n) => { out[n.id] = []; });
    p.edges.forEach((e) => { if (out[e.from]) out[e.from].push(e.to); });
    const seen = new Set(), list = [];
    const inDeg = {}; p.edges.forEach((e) => { inDeg[e.to] = (inDeg[e.to] || 0) + 1; });
    const ctxRoots = p.nodes.filter((n) => n.status === "context" && n.context === "before" && !inDeg[n.id]).map((n) => n.id);
    const starts = ctxRoots.length ? ctxRoots : p.nodes.filter((n) => n.type === "start").map((n) => n.id);
    const queue = starts.length ? starts.slice() : (p.nodes[0] ? [p.nodes[0].id] : []);
    while (queue.length) { const id = queue.shift(); if (seen.has(id)) continue; seen.add(id); list.push(id); (out[id] || []).forEach((t) => queue.push(t)); }
    p.nodes.forEach((n) => { if (!seen.has(n.id)) list.push(n.id); });
    return list;
  }
  function aggregateMaps(maps, ses) {
    const soglie = (ses && ses.soglie) || { alta: 0.75, media: 0.4 };
    const clusters = [];
    maps.forEach((p, mi) => {
      const ids = orderOf(p);
      const used = new Set();
      ids.forEach((id, k) => {
        const n = p.nodes.find((x) => x.id === id);
        if (!n || !String(n.label || "").trim()) return;
        const kw = keyWords(n.label);
        let best = null, bestS = 0;
        clusters.forEach((c) => {
          if (used.has(c)) return;
          const sc = similar(kw, c.kw);
          if (sc > bestS) { bestS = sc; best = c; }
        });
        if (!best || bestS < 0.5) { best = { kw: kw, labels: {}, maps: new Set(), pos: [], roles: {} }; clusters.push(best); }
        used.add(best);
        best.labels[n.label] = (best.labels[n.label] || 0) + 1;
        best.maps.add(mi);
        best.pos.push(ids.length > 1 ? k / (ids.length - 1) : 0);
        const role = String((p.lanes || [])[n.lane] || "Non indicato").trim();
        best.roles[role] = (best.roles[role] || 0) + 1;
      });
    });
    const total = maps.length;
    const top = (o) => Object.keys(o).sort((a, b) => o[b] - o[a])[0];
    clusters.forEach((c) => { c.avg = c.pos.reduce((a, b) => a + b, 0) / c.pos.length; });
    clusters.sort((a, b) => a.avg - b.avg);
    const lanes = [];
    const nodes = clusters.map((c, i) => {
      const role = top(c.roles);
      if (lanes.indexOf(role) < 0) lanes.push(role);
      const ratio = c.maps.size / total;
      return { id: "a" + (i + 1), type: i === 0 ? "start" : i === clusters.length - 1 ? "end" : "task", lane: lanes.indexOf(role),
               status: "confirmed", label: top(c.labels), count: c.maps.size + "/" + total,
               level: ratio >= soglie.alta ? "alta" : ratio >= soglie.media ? "media" : "bassa" };
    });
    const edges = nodes.slice(1).map((n, i) => ({ from: nodes[i].id, to: n.id }));
    const title = (maps[0] && maps[0].title) || "Mappa unita";
    return FredDiagram.autoLayout({ title: title, lanes: lanes.length ? lanes : ["Non indicato"], nodes: nodes, edges: edges, aggregated: true, total: total });
  }
  async function fetchMaps() {
    if (!endpointOk()) return [];
    try {
      const res = await fetch(PILOT.endpoint + "?mappe=1", { method: "GET", cache: "no-store" });
      const data = await res.json();
      return (data && data.ok && Array.isArray(data.mappe)) ? data.mappe : [];
    } catch (e) { return []; }
  }
  async function fetchConcordata() {
    if (!endpointOk()) return null;
    try {
      const res = await fetch(PILOT.endpoint + "?concordata=1", { method: "GET", cache: "no-store" });
      const data = await res.json();
      return (data && data.ok && data.mappa && Array.isArray(data.mappa.nodes)) ? data.mappa : null;
    } catch (e) { return null; }
  }
  // la mappa concordata dall'ufficio: l'ultima arrivata nel foglio, o quella scritta su questo telefono (null se non c'è)
  async function concordataMap(run, waitText) {
    const wait0 = thinking(waitText || "Sto preparando la mappa…");
    const remoteC = await fetchConcordata();
    wait0.remove(); guard(run);
    if (remoteC) state.concordataOk = true;
    const c = state.memory.procC || remoteC;     // chi l'ha scritta su questo telefono vede subito la sua versione
    if (!c) return null;
    const p = FredDiagram.autoLayout(clone(c));
    p.nodes.forEach((n) => { delete n.isNew; delete n.level; delete n.count; });
    p.concordata = true; p.own = true; p.total = 1;
    return p;
  }
  async function buildAggregate(run, ses) {
    const own = state.memory.approvedProc || state.memory.proc || null;   // senza Fred la persona non ha una sua mappa
    const wait = thinking(ses.thinkingAggregate || "Al Fly sta unendo le mappe…");
    const remote = await fetchMaps();
    wait.remove(); guard(run);
    const others = remote.filter((m) => m && m.mappa && Array.isArray(m.mappa.nodes) && (!profile || m.codice !== profile.codice))
                         .map((m) => m.mappa);
    const maps = (own ? [own] : []).concat(others);
    const agg = aggregateMaps(maps.length ? maps : [FLOW.process], ses);
    agg.own = !!own; agg.example = !maps.length;
    return agg;
  }

  async function runEsplorazione(run, ses) {
    const groups = ses.tappe || [ses.questions.map((q) => q.id)];
    const i = alflyIndex();
    const qs = ses.questions.filter((q) => groups[i].indexOf(q.id) >= 0);
    const usesMap = (q) => ["selectStep", "selectSteps", "mapChange"].indexOf(q.type) >= 0;
    let proc;
    if (i === 0 || !state.memory.alflyProc || !state.memory.alflyProc.concordata) {
      scene();
      for (const line of ses.greeting) await fredSay(line, run);
      proc = await concordataMap(run, ses.thinkingAggregate);
      if (!proc) {
        // Al Fly lavora solo sulla mappa concordata: finché non c'è, si torna più tardi
        await fredSay(ses.waitConcordata || "La mappa concordata dal tuo ufficio non c'è ancora. Torna quando il o la responsabile l'avrà compilata!", run);
        state.done = true; ui.badge.hidden = true; ui.teaser.hidden = true;
        actions([{ label: "Torna all'equipaggio", primary: true, onClick: goHome }]);
        return;
      }
      state.memory.alflyProc = proc;
      saveProgress();
      const n = proc.total || 1;
      const introTpl = proc.concordata ? (ses.introConcordata || ses.intro) : proc.example ? (ses.introExample || ses.introAlone)
        : !proc.own ? (ses.introOthers || ses.intro)
        : n > 1 ? ses.intro : (ses.introAlone || ses.intro);
      await fredSay(fill(introTpl, { n: n }), run);
      diagramCard({ proc: proc });
      saveAnswer(proc.concordata ? "mappa_concordata_usata" : "mappa_aggregata", JSON.stringify({ mappe: n, nodes: proc.nodes.map((x) => ({ label: x.label, ruolo: proc.lanes[x.lane], quante: x.count })) }));
      // la persona può modificare ancora una volta la mappa
      await fredSay(ses.askEdit || "Vuoi modificare qualcosa in questa mappa?", run);
      const edit = await new Promise((resolve) => actions([{ label: "Sì", primary: true, onClick: () => resolve(true) },
                                                           { label: "No", onClick: () => resolve(false) }]));
      guard(run); clearComposer(); addMsg("user", edit ? "Sì" : "No");
      if (edit) {
        const res = await editMap(run, proc, { memKey: "alflyProc" });
        if (res.changed) {
          proc = res.proc;
          saveAnswer(proc.concordata ? "mappa_concordata_modificata" : "mappa_aggregata_modificata", JSON.stringify({ nodes: proc.nodes.map((x) => ({ label: x.label, ruolo: proc.lanes[x.lane] })) }));
        }
      }
      await new Promise((resolve) => actions([{ label: "Va bene, iniziamo", primary: true, onClick: resolve },
                                              { label: "Più tardi", onClick: minimize }]));
      guard(run);
      clearComposer();
    } else {
      proc = FredDiagram.autoLayout(clone(state.memory.alflyProc));
      const ga = ses.greetingAgain || [];
      if (ga.length) await fredSay(ga[(i - 1) % ga.length], run);
      if (qs.length && !usesMap(qs[0])) diagramCard({ proc: proc });   // la mappa resta sotto gli occhi
    }
    const ctx = { ses: ses, proc: proc, node: null };
    for (const q of qs) await askQuestion(run, q, ctx);
    state.memory.alflyTappa = i + 1;
    state.memory.alflyGiorno = todayKey();
    const last = i + 1 >= groups.length;
    const gate = ses.unaAlGiorno && !PROVA;
    await fredSay(last ? (ses.closingLast || ses.closing) : gate ? (ses.closingDay || ses.closing) : ses.closing, run);
    if (last) { finish(); return; }
    // tappa finita, ma Al Fly ha ancora domande: si riprende quando si vuole
    state.done = true;
    saveProgress();
    ui.badge.hidden = true;
    ui.teaser.hidden = true;
    const btns = [{ label: "Torna all'equipaggio", primary: true, onClick: goHome }];
    if (!gate) btns.push({ label: "Un'altra domanda adesso", onClick: () => startFromHome("alfly") });
    actions(btns);
  }

  /* Attività approfondite (Y): la persona può sceglierne più di una. memory.ys = [{id, label, ruolo, procY, approvedProcY}];
     quella "attiva" sta in memory.focus / procY / approvedProcY, come prima, e si scambia con activateY(k). */
  function ysList() {
    const m = state.memory;
    if (!m.ys && m.focus && m.focus.id) m.ys = [{ id: m.focus.id, label: m.focus.label, ruolo: m.focus.ruolo, procY: m.procY || null, approvedProcY: m.approvedProcY || null }];
    return m.ys || [];
  }
  function saveActiveY() {
    const m = state.memory, f = m.focus;
    if (!m.ys || !f || !f.id) return;
    const e = m.ys.find((y) => y.id === f.id);
    if (e) { e.procY = m.procY || null; e.approvedProcY = m.approvedProcY || null; }
  }
  function activateY(k) {
    saveActiveY();
    const y = ysList()[k]; if (!y) return;
    const m = state.memory;
    m.focus = { ruolo: y.ruolo, id: y.id, label: y.label };
    m.procY = y.procY || null; m.approvedProcY = y.approvedProcY || null;
  }
  /* Gli approfondimenti entrano nella mappa del processo: i passaggi di ogni attività approfondita
     diventano sotto attività (sub = id della macro attività, bordo quadrato), ognuna nella colonna del suo ruolo,
     e il passaggio successivo dell'attività viene dopo l'ultimo di loro. */
  function chainOrder(py) {
    const ins = {}; py.edges.forEach((e) => { ins[e.to] = true; });
    const out = [], seen = {};
    let cur = py.nodes.find((n) => !ins[n.id]) || py.nodes[0];
    while (cur && !seen[cur.id]) {
      seen[cur.id] = true; out.push(cur);
      const e = py.edges.find((x) => x.from === cur.id && !seen[x.to]);
      cur = e ? py.nodes.find((n) => n.id === e.to) : null;
    }
    py.nodes.forEach((n) => { if (!seen[n.id]) out.push(n); });
    return out;
  }
  function mergeYs(base, ys) {
    const p = clone(base);
    (ys || []).forEach((y) => {
      const py = y && y.procY;
      if (!py || !py.nodes || !py.nodes.length) return;
      const parent = p.nodes.find((n) => n.id === y.id && !n.sub);
      if (!parent || p.nodes.some((n) => n.sub === parent.id)) return;      // attività non trovata o già unita
      const used = {}; p.nodes.forEach((n) => { used[n.id] = true; });
      const subs = chainOrder(py).map((n, i) => {
        let id = parent.id + "-a" + (i + 1); while (used[id]) id += "x"; used[id] = true;
        const role = (py.lanes || [])[n.lane] || "Non indicato";
        let li = p.lanes.indexOf(role); if (li < 0) { p.lanes.push(role); li = p.lanes.length - 1; }
        const m = { id: id, type: "task", lane: li, status: n.status || "confirmed", label: n.label, sub: parent.id };
        if (n.note) m.note = n.note;
        return m;
      });
      if (parent.type === "end") { parent.type = "task"; subs[subs.length - 1].type = "end"; }   // l'attività era l'ultima: ora finisce l'approfondimento
      p.edges.filter((e) => e.from === parent.id).forEach((e) => { e.from = subs[subs.length - 1].id; });
      p.edges.push({ from: parent.id, to: subs[0].id });
      subs.slice(1).forEach((n, i) => p.edges.push({ from: subs[i].id, to: n.id }));
      p.nodes.splice(p.nodes.indexOf(parent) + 1, 0, ...subs);
    });
    return FredDiagram.autoLayout(p);
  }
  // fine della tappa 1 (e chi aveva già mappe separate): gli approfondimenti entrano per sempre nella mappa del processo
  function mergeYsForGood() {
    const m = state.memory;
    saveActiveY();
    const ys = ysList();
    if (!m.proc || !ys.some((y) => y.procY)) return;
    m.proc = mergeYs(m.proc, ys);
    if (m.approvedProc) m.approvedProc = mergeYs(m.approvedProc, ys.map((y) => ({ id: y.id, procY: y.approvedProcY || y.procY })));
    ys.forEach((y) => { y.procY = null; y.approvedProcY = null; y.unita = true; });
    m.procY = null; m.approvedProcY = null;
    saveProgress();
  }
  // le mappe della persona: quella del processo (X) e quelle delle attività approfondite (Y)
  function personMaps() {
    saveActiveY();
    const list = [{ key: "proc", proc: state.memory.proc || FLOW.process, label: null }];
    ysList().forEach((y, k) => { if (y.procY) list.push({ key: "procY", proc: y.procY, label: y.label, yIndex: k }); });
    return list.map((m) => { const p = FredDiagram.autoLayout(clone(m.proc)); p.nodes.forEach((n) => { delete n.isNew; }); return Object.assign(m, { proc: p }); });
  }
  const saveSchema = (id, p) => saveAnswer(id, JSON.stringify({ title: p.title, lanes: p.lanes,
    nodes: p.nodes.map((n) => ({ id: n.id, type: n.type, lane: n.lane, label: n.label, note: n.note, approfondisce: n.sub || undefined })),
    edges: p.edges.map((e) => ({ from: e.from, to: e.to, label: e.label || "" })) }));

  async function approveOne(run, ses, m) {
    if (m.yIndex != null) activateY(m.yIndex);
    state.inY = m.key === "procY";
    try { return await approveOneInner(run, ses, m); } finally { state.inY = false; saveActiveY(); }
  }
  async function approveOneInner(run, ses, m) {
    const rounds = ses.maxRounds || 3;
    let proc = m.proc, approved = false;
    for (let round = 0; round < rounds; round++) {
      await fredSay(ses.approvalQuestion, run);
      const yes = await new Promise((resolve) => actions([
        { label: ses.approveLabel, primary: true, onClick: () => resolve(true) },
        { label: ses.notYetLabel, onClick: () => resolve(false) }
      ]));
      guard(run);
      clearComposer();
      addMsg("user", yes ? ses.approveLabel : ses.notYetLabel);
      if (yes) { approved = true; break; }
      if (round === rounds - 1) break;
      const res = await editMap(run, proc, { askSelect: ses.askSelect, askHow: ses.askHow, memKey: m.key === "procY" ? "procY" : undefined });
      if (res.changed) proc = res.proc;
    }
    if (approved) {
      proc = clone(proc);
      proc.nodes.forEach((n) => { if (n.status === "verify") n.status = "confirmed"; });   // confermati da chi approva
      if (m.key === "procY") { state.memory.approvedProcY = proc; saveSchema("schema_confermato_attivita", proc); }
      else { state.memory.approvedProc = proc; saveSchema("schema_confermato", proc); }   // Al Fly unisce le mappe del processo
      saveAnswer(m.key === "procY" ? "approvazione_attivita" : "approvazione", "approvato");
    }
    return approved;
  }
  async function runApproval(run, ses) {
    const maps = personMaps();
    let all = true;
    for (let i = 0; i < maps.length; i++) {
      if (i > 0) await fredSay(fill(ses.nextMapLine || "Ora la mappa di «{y}».", { y: maps[i].label }), run);
      if (i > 0) diagramCard({ proc: maps[i].proc, bpmn: true });
      if (!(await approveOne(run, ses, maps[i]))) all = false;
    }
    await fredSay(all ? ((maps.length > 1 && ses.approvedTextMany) || ses.approvedText) : ses.notApprovedText, run);
    await finalQuestion(run, ses);
    await fredSay(all ? ses.thanksYes : ses.thanksFix, run);
    finish();
  }
  /* ---------------- piccoli aiuti per le domande di Al Fly e Ally Fly ---------------- */
  async function askChoice(run, text, options, extra) {
    if (text) await fredSay(text, run);
    const ans = await askText(Object.assign({ options: options }, extra || {}));
    guard(run); clearComposer();
    if (ans.kind === "skip") { addMsg("user", "Domanda saltata", "msg-skip"); return null; }
    addMsg("user", ans.text);
    return ans.text;
  }
  async function askOpen(run, text, extra) { return askChoice(run, text, null, extra); }
  async function pickOnMap(run, text, proc, ids, multiple, noneLabel) {
    if (text) await fredSay(text, run);
    const nodes = await pickSteps({ selectableIds: ids, doneLabel: "Fatto", noneLabel: noneLabel || null }, proc, multiple);
    guard(run); clearComposer();
    addMsg("user", nodes.length ? nodes.map((n) => "“" + n.label + "”").join(", ") : (noneLabel || "Nessuna"));
    return nodes;
  }
  const labelsOf = (proc, ids) => ids.map((id) => (proc.nodes.find((n) => n.id === id) || {}).label).filter(Boolean);

  /* ---------------- Al Fly: 6 domande sulla mappa concordata; le risposte cambiano la grafica ---------------- */
  // n.freq = alta|media|bassa (forma), n.durata = poco|abbastanza|molto (misura), n.attenzione (warning),
  // n.rischio = procedurale|economico|reputazionale (sfumatura di rosso), n.attesa (clessidra), n.inefficienza (fulmine)
  const RISK_ORDER = ["procedurale", "economico", "reputazionale"];
  // "3 al giorno" → volte a settimana → alta (2+ al giorno), media (1 al giorno o 2–6 a settimana), bassa (meno)
  function freqLevel(txt) {
    const m = String(txt || "").match(/(\d+)\s*(.*)/); if (!m) return null;
    const n = parseInt(m[1], 10), u = m[2].toLowerCase();
    const perWeek = u.indexOf("giorno") >= 0 ? n * 7 : u.indexOf("settimana") >= 0 ? n : u.indexOf("mese") >= 0 ? n / 4.33 : null;
    if (perWeek == null) return null;
    return perWeek >= 14 ? "alta" : perWeek >= 2 ? "media" : "bassa";
  }
  async function runAlAnalisi(run, ses) {
    const groups = ses.tappe;
    const i = alflyIndex();
    let proc;
    if (i === 0 || !state.memory.alflyProc || !state.memory.alflyProc.concordata) {
      scene();
      for (const line of ses.greeting) await fredSay(line, run);
      proc = await concordataMap(run, ses.thinkingAggregate);
      if (!proc) {
        await fredSay(ses.waitConcordata, run);
        state.done = true; ui.badge.hidden = true; ui.teaser.hidden = true;
        actions([{ label: "Torna all'equipaggio", primary: true, onClick: goHome }]);
        return;
      }
      proc.alAnalisi = true;           // all'inizio tutti i riquadri hanno la stessa forma e misura
      state.memory.alflyProc = proc; delete state.memory.alMie; state.memory.alflyTappa = 0;
      saveProgress();
      await fredSay(fill(ses.introConcordata, {}), run);
      diagramCard({ proc: proc });
      saveAnswer("mappa_concordata_usata", JSON.stringify({ nodes: proc.nodes.map((x) => ({ label: x.label, ruolo: proc.lanes[x.lane] })) }));
      await fredSay(ses.askEdit, run);
      const edit = await new Promise((resolve) => actions([{ label: "Sì", primary: true, onClick: () => resolve(true) },
                                                           { label: "No", onClick: () => resolve(false) }]));
      guard(run); clearComposer(); addMsg("user", edit ? "Sì" : "No");
      if (edit) {
        const res = await editMap(run, proc, { memKey: "alflyProc" });
        if (res.changed) {
          proc = res.proc; proc.alAnalisi = true; proc.concordata = true; state.memory.alflyProc = proc; saveProgress();
          saveAnswer("mappa_concordata_modificata", JSON.stringify({ nodes: proc.nodes.map((x) => ({ label: x.label, ruolo: proc.lanes[x.lane] })) }));
        }
      }
      await fredSay(ses.askStart || "Ti va di iniziare?", run);
      await new Promise((resolve) => actions([{ label: "Va bene, iniziamo", primary: true, onClick: resolve },
                                              { label: "Più tardi", onClick: minimize }]));
      guard(run); clearComposer();
    } else {
      proc = FredDiagram.autoLayout(clone(state.memory.alflyProc)); proc.alAnalisi = true;
      const ga = ses.greetingAgain || [];
      if (ga.length) await fredSay(ga[(i - 1) % ga.length], run);
    }
    // le attività della persona: le domande riguardano solo quelle
    if (!state.memory.alMie || !state.memory.alMie.length) {
      const mine = await pickOnMap(run, ses.mie, proc, undefined, true, null);
      state.memory.alMie = (mine.length ? mine : proc.nodes).map((n) => n.id);
      saveAnswer("al_mie_attivita", mine.map((n) => n.label).join("\n"));
      saveProgress();
    }
    const mie = state.memory.alMie.filter((id) => proc.nodes.some((n) => n.id === id));
    const node = (id) => proc.nodes.find((n) => n.id === id);
    const Q = ses.q, step = groups[i][0];
    const save = (id, value, label) => saveAnswer(id, value, label || "");
    const sinoSelect = async (q, key) => {
      const a = await askChoice(run, q.text, ["Sì", "No"], { noText: true }); save(key, a || "");
      if (a !== "Sì") return [];
      const sel = await pickOnMap(run, q.select, proc, mie, true, null);
      save(key + "-attivita", sel.map((n) => n.label).join("\n"), sel.map((n) => n.label).join(", "));
      return sel;
    };

    if (step === "frequenza") {
      const freq = await pickOnMap(run, Q.frequenza.select, proc, mie, true, null);
      save("frequenza-attivita", freq.map((n) => n.label).join("\n"), freq.map((n) => n.label).join(", "));
      for (const s of freq) {
        const n = node(s.id);
        await fredSay(fill(Q.frequenza.quante, { passaggio: n.label }), run);
        const a = await askFrequency({ units: Q.frequenza.unita });
        guard(run); clearComposer(); addMsg("user", a);
        n.freq = freqLevel(a);
        save("frequenza", a, n.label);
      }
    } else if (step === "tempo") {
      await fredSay(Q.tempo.text, run);
      const molto = [];
      for (const id of mie) {
        const n = node(id);
        const a = await askChoice(run, fill(Q.tempo.each, { passaggio: n.label }), Q.tempo.options, { noText: true });
        const v = String(a || "").toLowerCase();
        n.durata = ["poco", "abbastanza", "molto"].indexOf(v) >= 0 ? v : null;
        save("tempo", a || "", n.label);
        if (n.durata === "molto") molto.push(n);
      }
      for (const n of molto) save("tempo-motivo", (await askOpen(run, fill(Q.tempo.motiva, { passaggio: n.label }))) || "", n.label);
    } else if (step === "attenzione") {
      const sel = await sinoSelect(Q.attenzione, "attenzione");
      sel.forEach((s) => { node(s.id).attenzione = true; });
      if (sel.length) save("attenzione-motivo", (await askOpen(run, Q.attenzione.motiva)) || "", sel.map((n) => n.label).join(", "));
    } else if (step === "rischi") {
      const sel = await sinoSelect(Q.rischi, "rischi");
      for (const s of sel) {
        await fredSay(fill(Q.rischi.tipo, { passaggio: s.label }), run);
        const m = await askMulti({ options: Q.rischi.tipi, placeholder: "Altro (facoltativo)…", doneLabel: "Fatto" });
        guard(run); clearComposer();
        const txt = m.options.concat(m.other ? [m.other] : []).join(", ");
        addMsg("user", txt || "—");
        const lv = m.options.map((o) => o.toLowerCase()).filter((o) => RISK_ORDER.indexOf(o) >= 0)
          .sort((a, b) => RISK_ORDER.indexOf(b) - RISK_ORDER.indexOf(a))[0];
        node(s.id).rischio = lv || "procedurale";                      // più tipi insieme: vale il più forte
        save("rischi-tipo", txt, s.label);
      }
    } else if (step === "attese") {
      const sel = await sinoSelect(Q.attese, "attese");
      sel.forEach((s) => { node(s.id).attesa = true; });
      if (sel.length) save("attese-specifica", (await askOpen(run, Q.attese.specifica)) || "", sel.map((n) => n.label).join(", "));
    } else if (step === "inefficienze") {
      const sel = await sinoSelect(Q.inefficienze, "inefficienze");
      sel.forEach((s) => { node(s.id).inefficienza = true; });
      if (sel.length) save("inefficienze-motivo", (await askOpen(run, Q.inefficienze.motiva)) || "", sel.map((n) => n.label).join(", "));
    }
    state.memory.alflyProc = proc;
    state.memory.alflyTappa = i + 1;
    state.memory.alflyGiorno = todayKey();
    saveProgress();
    const last = i + 1 >= groups.length;
    if (last) {
      saveAnswer("mappa_al_fly", JSON.stringify({ nodes: proc.nodes.map((n) => ({ label: n.label, ruolo: proc.lanes[n.lane],
        frequenza: n.freq || "", tempo: n.durata || "", attenzione: !!n.attenzione, rischio: n.rischio || "", attese: !!n.attesa, inefficienze: !!n.inefficienza })) }));
      await fredSay(ses.closingLast, run);
      diagramCard({ proc: proc });
      finish(); return;
    }
    await fredSay(ses.mapUpdated, run);
    diagramCard({ proc: proc });
    const gate = ses.unaAlGiorno && !PROVA;
    await fredSay(gate ? ses.closingDay : ses.closing, run);
    state.done = true; ui.badge.hidden = true; ui.teaser.hidden = true;
    const btns = [{ label: "Torna all'equipaggio", primary: true, onClick: goHome }];
    if (!gate) btns.push({ label: "Un'altra domanda adesso", onClick: () => startFromHome("alfly") });
    actions(btns);
  }

  /* ---------------- Ally Fly: tre blocchi sulle attività critiche emerse con Al Fly ---------------- */
  function allyCount() { const s = FLOW.sessions.ally; return (s && s.blocchi) ? s.blocchi.length : 1; }
  function allyIndex() { return Math.min(state.memory.allyBlocco || 0, allyCount() - 1); }
  function allyWaits() {
    const s = FLOW.sessions.ally;
    return !!(s && s.unBloccoAlGiorno) && !PROVA && (state.memory.allyBlocco || 0) > 0 && state.memory.allyGiorno === todayKey();
  }
  function criticalIds(proc) {
    const mie = state.memory.alMie || proc.nodes.map((n) => n.id);
    return proc.nodes.filter((n) => mie.indexOf(n.id) >= 0 &&
      (n.durata === "molto" || n.attenzione || n.rischio || n.attesa || n.inefficienza)).map((n) => n.id);
  }
  async function runAllyBlocchi(run, ses) {
    const i = allyIndex();
    const b = ses.blocchi[i];
    const base = state.memory.alflyProc;
    if (!base) { await fredSay("Ally Fly parte dalla mappa di Al Fly: prima completa le domande di Al Fly.", run); finish(); return; }
    const proc = FredDiagram.autoLayout(clone(base)); proc.alAnalisi = true;
    state.memory.allyProc = proc;
    if (!state.memory.allyCritiche) state.memory.allyCritiche = criticalIds(proc);
    const crit = () => state.memory.allyCritiche.filter((id) => proc.nodes.some((n) => n.id === id));
    state.allyStep = labelsOf(proc, crit()).join(", ");
    if (i === 0) for (const line of ses.greeting) await fredSay(line, run);
    else await fredSay(ses.greetingAgain[(i - 1) % ses.greetingAgain.length], run);
    await fredSay(crit().length ? fill(ses.elenco, { elenco: labelsOf(proc, crit()).map((l) => "«" + l + "»").join(", ") }) : ses.nessuna, run);
    diagramCard({ proc: proc, selectedIds: crit() });
    const save = (id, v) => saveAnswer(id, v == null ? "" : v, labelsOf(proc, crit()).join(", "));
    for (const q of b.domande) {
      if (q.type === "conferma") {
        if (!crit().length) continue;
        const a = await askChoice(run, q.text, q.options); save(q.id, a);
        if (a === "No") save(q.id + "-correzione", await askOpen(run, q.seNo));
      } else if (q.type === "sinoMappa") {
        const a = await askChoice(run, q.text, q.options); save(q.id, a);
        if (a === "Sì") {
          const sel = await pickOnMap(run, q.select, proc, undefined, true, null);
          save(q.id + "-attivita", sel.map((n) => n.label).join("\n"));
          if (q.aggiunge) sel.forEach((n) => { if (state.memory.allyCritiche.indexOf(n.id) < 0) state.memory.allyCritiche.push(n.id); });
          if (q.poi) save(q.id + "-perche", await askOpen(run, q.poi));
        }
      } else if (q.type === "sinoTesto") {
        const a = await askChoice(run, q.text, q.options); save(q.id, a);
        if (a === "Sì" && q.seSi) save(q.id + "-dettaglio", await askOpen(run, q.seSi));
        if (a === "No" && q.seNo) save(q.id + "-dettaglio", await askOpen(run, q.seNo));
      } else if (q.type === "perCriticita") {
        if (!crit().length) continue;
        await fredSay(q.text, run);
        const out = [];
        for (const id of crit()) {
          const l = labelsOf(proc, [id])[0];
          const a = await askChoice(run, "«" + l + "»", q.options);
          out.push({ attivita: l, risposta: a });
        }
        save(q.id, JSON.stringify(out));
      } else if (q.type === "lista" || q.type === "errori") {
        await fredSay(q.text, run);
        const items = await askSteps({ hint: q.hint, placeholder: "1…", doneLabel: "Fatto", min: 1 });
        guard(run); clearComposer();
        addMsg("user", items.map((s, k) => (k + 1) + ". " + s).join("\n"), "msg-list");
        if (q.type === "lista") { save(q.id, items.join("\n")); continue; }
        // errori: per ognuno la gravità, poi Ally li riordina dal più grave
        const rated = [];
        for (const e of items) rated.push({ errore: e, gravita: await askChoice(run, fill(q.gravita, { errore: e }), q.livelli) });
        const rank = (g) => { const k = q.livelli.indexOf(g); return k < 0 ? -1 : k; };
        rated.sort((x, y) => rank(y.gravita) - rank(x.gravita));
        await fredSay(q.ordinati + "\n" + rated.map((r, k) => (k + 1) + ". " + r.errore + " (" + (r.gravita || "—") + ")").join("\n"), run);
        if (rated.length) await fredSay(fill(q.piuGrave, { errore: rated[0].errore }), run);
        save(q.id, JSON.stringify(rated));
      } else if (q.type === "multi") {
        await fredSay(q.text, run);
        const m = await askMulti({ options: q.options, placeholder: q.placeholder, doneLabel: "Fatto" });
        guard(run); clearComposer();
        const txt = m.options.concat(m.other ? ["Altro: " + m.other] : []).join(", ");
        addMsg("user", txt); save(q.id, txt);
      } else if (q.type === "stima") {
        const a = await askChoice(run, q.text, q.options, { placeholder: q.placeholder }); save(q.id, a);
        if (q.poi) save(q.id + "-eccezioni", await askOpen(run, q.poi));
      } else if (q.type === "choice") {
        save(q.id, await askChoice(run, q.text, q.options));
      } else {
        save(q.id, await askOpen(run, q.text, { placeholder: q.placeholder }));
      }
    }
    state.memory.allyBlocco = i + 1;
    state.memory.allyGiorno = todayKey();
    state.allyStep = null;
    saveProgress();
    if (i + 1 >= ses.blocchi.length) { state.doneSteps.ally = true; await fredSay(ses.closingLast, run); finish(); return; }
    const gate = ses.unBloccoAlGiorno && !PROVA;
    await fredSay(gate ? ses.closingDay : "Grazie! Blocco finito.", run);
    state.done = true; ui.badge.hidden = true; ui.teaser.hidden = true;
    const btns = [{ label: "Torna all'equipaggio", primary: true, onClick: goHome }];
    if (!gate) btns.push({ label: "Prossimo blocco adesso", onClick: () => startFromHome("ally") });
    actions(btns);
  }

  /* ---------------- Fred finito: la propria mappa, poi quella concordata ---------------- */
  async function runVediMappe(run, ses) {
    for (const line of ses.greeting) await fredSay(line, run);
    const own = state.memory.approvedProc || state.memory.proc;
    if (own) {
      await fredSay(ses.ownLine, run);
      const p = FredDiagram.autoLayout(clone(own)); p.nodes.forEach((n) => { delete n.isNew; });
      diagramCard({ proc: p });
      saveActiveY();
      for (const yy of ysList()) {
        const y = yy.approvedProcY || yy.procY;
        if (!y) continue;
        await fredSay(fill(ses.ownYLine, { y: yy.label }), run);
        const py = FredDiagram.autoLayout(clone(y)); py.nodes.forEach((n) => { delete n.isNew; });
        diagramCard({ proc: py });
      }
    }
    const c = await concordataMap(run, ses.thinking);
    if (c) { await fredSay(ses.concLine, run); diagramCard({ proc: c }); }
    else await fredSay(ses.concNone, run);
    state.done = true; ui.badge.hidden = true; ui.teaser.hidden = true;
    actions([{ label: "Torna all'equipaggio", primary: true, onClick: goHome }]);
  }

  /* ---------------- Fred, tappa 5: la mappa concordata dall'ufficio ---------------- */
  async function runConcordata(run, ses) {
    for (const line of ses.greeting) await fredSay(line, run);
    await fredSay(ses.askWho, run);
    const who = await new Promise((resolve) => actions([{ label: ses.whoYes, primary: true, onClick: () => resolve(true) },
                                                        { label: ses.whoNo, onClick: () => resolve(false) }]));
    guard(run); clearComposer(); addMsg("user", who ? ses.whoYes : ses.whoNo);
    saveAnswer("concordata-chi", who ? "scrive la mappa concordata" : "non la scrive");
    if (!who) { await fredSay(ses.closingNo, run); finish(); return; }
    // si scrive da zero, un passaggio alla volta, come nella tappa 1
    await fredSay(fill(ses.steps.text, {}), run);
    const steps = await askSteps(ses.steps);
    guard(run); clearComposer();
    addMsg("user", steps.map((s, i) => (i + 1) + ". " + s).join("\n"), "msg-list");
    saveAnswer(ses.steps.id, steps.join("\n"));
    let proc = procFromSteps(steps, GENERICA ? "Mappa concordata" : "Mappa concordata – " + (PILOT.attivita || ""));
    await fredSay(ses.roles.text, run);
    const chosen = await askRoles(ses.roles, proc);
    guard(run); clearComposer();
    const lanes = [];
    proc.nodes.forEach((n, k) => {
      const r = chosen[k] === (ses.roles.noneLabel || "Non saprei") ? "Non indicato" : chosen[k];
      let li = lanes.indexOf(r); if (li < 0) { lanes.push(r); li = lanes.length - 1; }
      n.lane = li;
    });
    proc.lanes = lanes;
    proc = FredDiagram.autoLayout(proc);
    state.memory.procC = proc; saveProgress();
    addMsg("user", proc.nodes.map((n) => "“" + n.label + "”: " + lanes[n.lane]).join("\n"), "msg-list");
    saveAnswer(ses.roles.id, JSON.stringify(proc.nodes.map((n) => ({ passaggio: n.label, ruolo: lanes[n.lane] }))));
    // conferma, con la possibilità di correggere
    for (let round = 0; round < (ses.maxRounds || 5); round++) {
      await fredSay(ses.approveText, run);
      diagramCard({ proc: proc });
      const ok = await new Promise((resolve) => actions([{ label: ses.approveLabel, primary: true, onClick: () => resolve(true) },
                                                         { label: ses.notYetLabel, onClick: () => resolve(false) }]));
      guard(run); clearComposer(); addMsg("user", ok ? ses.approveLabel : ses.notYetLabel);
      if (ok) break;
      const res = await editMap(run, proc, { askSelect: ses.askSelect, memKey: "procC" });
      if (res.changed) proc = res.proc;
    }
    proc = clone(proc); proc.nodes.forEach((n) => { delete n.isNew; if (n.status === "verify") n.status = "confirmed"; });
    state.memory.procC = proc; saveProgress();
    saveSchema("schema_concordato", proc);
    await fredSay(ses.closing, run);
    finish();
  }

  /* ---------------- Ally Fly: un passaggio, quattro blocchi di domande ---------------- */
  async function runAlly(run, ses) {
    for (const line of ses.greeting) await fredSay(line, run);
    // la mappa: quella della persona; se non l'ha ancora fatta con Fred, quella che unisce le mappe dei colleghi
    let proc = state.memory.approvedProc || state.memory.proc || null;
    if (!proc) proc = await concordataMap(run, ses.thinkingAggregate);
    let label = "";
    if (proc) {
      proc = FredDiagram.autoLayout(clone(proc));
      state.memory.allyProc = proc;
      await fredSay(ses.askStep, run);
      const node = await new Promise((resolve) => {
        const card = diagramCard({ proc: proc, selectedIds: [], onSelect: (n) => { card._freeze([n.id]); resolve(n); } });
      });
      guard(run); clearComposer();
      label = node.label;
      addMsg("user", "“" + label + "”");
    } else {
      // nessuna mappa ancora disponibile: la persona scrive il passaggio
      await fredSay(ses.askStepText, run);
      const ans = await askText({ placeholder: "Scrivi qui…" });
      guard(run); clearComposer();
      label = ans.text; addMsg("user", label);
    }
    state.allyStep = label;
    saveAnswer("ally_passaggio", label, label);
    saveProgress();
    await fredSay(fill(ses.stepLine, { passaggio: label }), run);
    const ctx = { ses: ses, proc: proc, node: null };
    const org = ses.organizzative || [];
    for (const b of ses.blocchi) {
      if (b.id !== "A" && b.id !== "D" && ctx.soloOrganizzativo) continue;   // problema organizzativo: si passa al blocco D
      for (const q of b.questions) await askQuestion(run, q, ctx);
      if (b.id === "A") {
        // solo attese, carico di lavoro o materiali (e niente "Altro"): si passa al blocco D
        const a = state.answers["A1"] || "";
        const picked = (ses.blocchi[0].questions[0].options || []).filter((o) => a.indexOf(o) >= 0);
        let rest = a; picked.forEach((o) => { rest = rest.split(o).join(""); });   // resta solo l'eventuale "Altro"
        ctx.soloOrganizzativo = picked.length > 0 && !rest.replace(/[,\s]/g, "") && picked.every((o) => org.indexOf(o) >= 0);
        saveAnswer("ally_natura", ctx.soloOrganizzativo ? "organizzativo (si passa al blocco D)" : "da approfondire (blocchi B, C, D)");
      }
    }
    await fredSay(ses.closing, run);
    state.done = true;
    state.doneSteps.ally = (state.doneSteps.ally || 0) + 1;
    state.allyStep = null;
    saveProgress();
    ui.badge.hidden = true; ui.teaser.hidden = true;
    actions([{ label: ses.againLabel || "Guarda un altro passaggio", primary: true, onClick: () => startFromHome("ally") },
             { label: "Torna all'equipaggio", onClick: goHome }]);
  }
  async function runModifica(run, ses) {
    for (const line of ses.greeting) await fredSay(line, run);
    const maps = personMaps();
    let m = maps[0];
    if (maps.length > 1) {
      await fredSay(ses.askWhich, run);
      const opts = maps.map((x, i) => i === 0 ? fill(ses.whichX, {}) : fill(ses.whichY, { y: x.label }));
      const k = await choose(opts); guard(run); clearComposer(); addMsg("user", opts[k]);
      m = maps[k];
    }
    if (m.yIndex != null) activateY(m.yIndex);
    diagramCard({ proc: m.proc, bpmn: true });
    const res = await editMap(run, m.proc, { askSelect: ses.askSelect, memKey: m.key === "procY" ? "procY" : undefined });
    if (res.changed) {
      // se la mappa era già confermata, la versione nuova prende il suo posto
      if (m.key === "procY" && state.memory.approvedProcY) { state.memory.approvedProcY = res.proc; saveSchema("schema_confermato_attivita", res.proc); }
      if (m.key === "proc" && state.memory.approvedProc) { state.memory.approvedProc = res.proc; saveSchema("schema_confermato", res.proc); }
      saveProgress();
    }
    await fredSay(res.changed ? ses.closing : ses.closingNone, run);
    finish();
  }
  async function runVerifica(run, ses) {
    const maps = personMaps();
    const edited = state.memory.lastChange && state.memory.lastChange.edits;
    const greeting = (edited && ses.greetingIfChange) ? ses.greetingIfChange : ses.greeting;

    if (ses.approval) {
      for (const line of greeting) await fredSay(line, run);
      diagramCard({ proc: maps[0].proc, bpmn: true });
      await runApproval(run, ses);
      return;
    }
    const yesLabel = ses.confirmLabel || "Sì, è così", noLabel = ses.rejectLabel || "Non proprio";
    let allOk = true;
    for (let i = 0; i < maps.length; i++) {
      const m = maps[i];
      if (i === 0) for (const line of greeting.slice(0, -1)) await fredSay(line, run);
      else await fredSay(fill(ses.nextMapLine || "Ora la mappa di «{y}».", { y: m.label }), run);
      diagramCard({ proc: m.proc, bpmn: true });
      await fredSay(greeting[greeting.length - 1], run);
      const ok = await new Promise((resolve) => actions([
        { label: yesLabel, primary: true, onClick: () => resolve(true) },
        { label: noLabel, onClick: () => resolve(false) }
      ]));
      guard(run);
      clearComposer();
      addMsg("user", ok ? yesLabel : noLabel);
      const vid = m.key === "procY" ? "verifica_attivita" : "verifica";
      if (m.yIndex != null) activateY(m.yIndex);
      state.inY = m.key === "procY";
      if (ok) {
        saveAnswer(vid, "confermato");
        if (ses.yesQuestion) await askQuestion(run, Object.assign({}, ses.yesQuestion, { id: ses.yesQuestion.id + (m.key === "procY" ? "-attivita" : "") }),
                                                { ses: ses, proc: m.proc, node: null });
      } else {
        allOk = false;
        saveAnswer(vid, "da correggere");
        await editMap(run, m.proc, { askSelect: ses.askSelect, askHow: ses.askHow, memKey: m.key === "procY" ? "procY" : undefined });
      }
      state.inY = false;
    }
    await finalQuestion(run, ses);
    await fredSay(allOk ? ses.thanksYes : ses.thanksFix, run);
    finish();
  }

  /* ---------------- area dello schema (schermo diviso) ----------------
     Visibile solo nella modalità con AI e su schermi larghi.
     Due viste dello stesso processo: schema semplice di Fred ed editor BPMN. */
  const ws = { proc: null, version: 0, view: "bpmn", editorOk: false, editorLoaded: false };
  const wideMQ = window.matchMedia("(min-width: 900px)");

  function isWide() { return state.mode === "libero" && wideMQ.matches; }

  function applyLayout() {
    const wide = isWide();
    ui.popup.classList.toggle("wide", wide);
    ui.canvasCol.hidden = !wide;
    if (wide) {
      if (!ws.editorOk) {
        ws.editorOk = FredCanvas.init(ui.canvasBpmn);
        if (!ws.editorOk) { ws.view = "simple"; ui.viewBpmn.disabled = true; }
      }
      refreshCanvas();
    }
  }
  if (wideMQ.addEventListener) wideMQ.addEventListener("change", applyLayout);
  else if (wideMQ.addListener) wideMQ.addListener(applyLayout);

  function resetCanvas() {
    ws.proc = null;
    ws.version = 0;
    ws.editorLoaded = false;
    ui.canvasTitle.textContent = "Schema del processo";
    ui.canvasVersion.textContent = "";
    ui.canvasNote.hidden = true;
    ui.canvasSimple.innerHTML = "";
    [ui.exportSvg, ui.exportCopy, ui.exportBpmn].forEach((b) => { b.disabled = true; });
    refreshCanvas();
  }

  function renderSimple() {
    ui.canvasSimple.innerHTML = "";
    if (!ws.proc) return;
    ui.canvasSimple.appendChild(FredDiagram.render(ws.proc, { size: "full" }));
    ui.canvasSimple.appendChild(FredDiagram.legend(ws.proc));
  }

  function refreshCanvas() {
    const has = !!ws.proc;
    ui.canvasEmpty.hidden = has;
    ui.canvasSimple.hidden = !has || ws.view !== "simple";
    // l'editor non va mai nascosto con display:none, altrimenti bpmn-js
    // calcola dimensioni nulle e il diagramma diventa invisibile
    ui.canvasBpmn.classList.toggle("is-off", !has || ws.view !== "bpmn");
    ui.viewSimple.setAttribute("aria-pressed", String(ws.view === "simple"));
    ui.viewBpmn.setAttribute("aria-pressed", String(ws.view === "bpmn"));
    if (has && ws.view === "bpmn") requestAnimationFrame(() => FredCanvas.fit());
  }

  async function showVersion(proc, version) {
    ws.proc = proc;
    ws.version = version;
    refreshCanvas(); // prima rendo visibile l'area, poi carico il diagramma
    ui.canvasTitle.textContent = proc.title;
    ui.canvasVersion.textContent = "Versione " + version;
    ui.canvasNote.hidden = true;
    [ui.exportSvg, ui.exportCopy, ui.exportBpmn].forEach((b) => { b.disabled = false; });
    renderSimple();
    if (ws.editorOk) ws.editorLoaded = await FredCanvas.load(proc);
    refreshCanvas();
  }

  // Le modifiche fatte a mano nell'editor aggiornano anche lo schema semplice
  function syncFromEditor() {
    if (!ws.editorOk || !FredCanvas.isDirty()) return false;
    const p = FredCanvas.toProcess();
    if (!p || !p.nodes.length) return false;
    ws.proc = FredDiagram.autoLayout(p);
    renderSimple();
    return true;
  }

  FredCanvas.onChange(() => {
    ui.canvasNote.textContent = FLOW.sessions.libero.editedNote;
    ui.canvasNote.hidden = false;
  });

  function setView(v) {
    if (v === "simple") syncFromEditor();
    ws.view = v === "bpmn" && ws.editorOk ? "bpmn" : "simple";
    refreshCanvas();
  }
  ui.viewSimple.addEventListener("click", () => setView("simple"));
  ui.viewBpmn.addEventListener("click", () => setView("bpmn"));

  async function currentXML() {
    if (ws.editorOk && ws.editorLoaded) {
      try { return await FredCanvas.exportXML(); } catch (e) { FredLog.error(e); }
    }
    return ws.proc ? FredBPMN.toXML(ws.proc) : "";
  }

  async function currentSVG() {
    if (ws.editorOk && ws.editorLoaded) {
      try { return await FredCanvas.exportSVG(); } catch (e) { FredLog.error(e); }
    }
    if (!ws.proc) return "";
    const svg = FredDiagram.render(ws.proc, { size: "full" });
    svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    return new XMLSerializer().serializeToString(svg);
  }

  ui.exportBpmn.addEventListener("click", async () => {
    if (!ws.proc) return;
    downloadText(await currentXML(), FredBPMN.fileName(ws.proc), "application/xml");
  });
  ui.exportCopy.addEventListener("click", async () => {
    if (!ws.proc) return;
    copyText(await currentXML(), ui.exportCopy);
  });
  ui.exportSvg.addEventListener("click", async () => {
    if (!ws.proc) return;
    const svg = await currentSVG();
    if (svg) downloadText(svg, FredBPMN.fileName(ws.proc).replace(/\.bpmn$/, ".svg"), "image/svg+xml");
  });

  /* ---------------- modalità libera: descrivi → schema → correggi ----------------
     È il ciclo iterativo: l'utente descrive un processo a parole, il modello
     produce il JSON, il codice disegna lo schema (e il BPMN), l'utente corregge
     a parole e si genera una nuova versione, finché non va bene. */
  async function runLibero(run) {
    const ses = FLOW.sessions.libero;
    let proc = null;
    let version = 0;
    const history = [];
    for (const line of ses.greeting) await fredSay(line, run);

    while (true) {
      const ans = await askText({
        placeholder: proc ? ses.refinePlaceholder : ses.firstPlaceholder,
        skipLabel: proc ? ses.finishLabel : null
      });
      guard(run);
      clearComposer();

      // modifiche fatte a mano nell'editor: diventano lo schema attuale
      let edited = false;
      if (isWide() && syncFromEditor()) { proc = ws.proc; edited = true; }

      if (ans.kind === "skip") {
        addMsg("user", ses.finishLabel, "msg-skip");
        saveAnswer("processo-libero", proc);
        await fredSay(ses.closing, run);
        finish();
        return;
      }
      addMsg("user", ans.text);
      history.push(ans.text);

      const wait = thinking(proc ? ses.thinkingUpdate : ses.thinkingFirst);
      let result;
      try {
        result = await FredLLM.update(proc, history, ans.text, edited);
      } catch (err) {
        wait.remove();
        guard(run);
        FredLog.error("[Fred] errore del modello", err);
        history.pop();
        if (err.kind === "lungo") addMsg("fred", ses.errorTooLong, "msg-error");
        else if (err.kind === "formato") addMsg("fred", ses.errorFormat, "msg-error");
        else offerDemo(ses);
        continue; // l'utente può riprovare o riformulare
      }
      wait.remove();
      guard(run);
      if (edited) FredCanvas.markClean();

      const sig = (p) => JSON.stringify([p.title, p.lanes,
        p.nodes.map((n) => [n.id, n.type, n.lane, n.label, n.status]),
        p.edges.map((e) => [e.from, e.to, e.label || ""])]);
      const changed = !proc || sig(result.process) !== sig(proc);
      if (changed) {
        proc = markNew(proc, FredDiagram.autoLayout(result.process));
        version++;
        saveAnswer("processo-v" + version, proc);
        await showVersion(proc, version);
        guard(run);
        // prima lo schema, poi il commento di Fred (che può contenere una domanda)
        if (isWide()) addNote("Versione " + version + " pronta nello schema a destra.");
        else diagramCard({ proc: proc, version: version, bpmn: true });
      } else if (edited) {
        await showVersion(proc, version);
        guard(run);
      }
      addMsg("fred", result.reply);
    }
  }

  function addNote(text) {
    ui.log.appendChild(el("div", "log-note", text));
    scrollDown();
  }

  // Modello non raggiungibile: si può passare alla modalità dimostrativa
  function offerDemo(ses) {
    const box = el("div", "msg msg-fred msg-error");
    box.appendChild(document.createTextNode(ses.errorNetwork));
    if (FredLLM.CONFIG.provider !== "demo") {
      const b = el("button", "btn btn-ghost btn-sm demo-switch", ses.demoButton);
      b.type = "button";
      b.addEventListener("click", () => {
        FredLLM.setProvider("demo");
        b.disabled = true;
        addMsg("fred", ses.demoOn);
        const ta = ui.composer.querySelector("textarea");
        if (ta) ta.focus({ preventScroll: true });
      });
      box.appendChild(b);
    }
    ui.log.appendChild(box);
    scrollDown();
  }

  /* ---------------- cellulare: pagina iniziale con l'equipaggio ---------------- */
  const phoneMQ = window.matchMedia("(max-width: 760px)");
  const isPhone = () => true;          // il pilota mostra sempre la versione per cellulare
  const homeEl = document.getElementById("home");
  // percorso sul cellulare: le tappe di Fred, poi Al Fly
  const PHONE_PATH = ["mercoledi", "venerdi", "mercoledi2", "venerdi2", "concordata", "alfly", "ally"];

  const FRED_STEPS = ["mercoledi", "venerdi", "mercoledi2", "venerdi2", "concordata"];
  // la tappa 5 (mappa concordata) si apre dal giorno dopo la tappa 4
  function concWaits() {
    const s = FLOW.sessions.concordata;
    return !!(s && s.giornoSeparato) && !PROVA && !!state.doneSteps.venerdi2 && !state.doneSteps.concordata &&
      state.memory.tappa4Giorno === todayKey();
  }
  function alflyCount() { const s = FLOW.sessions.alfly; return (s && s.tappe) ? s.tappe.length : 1; }
  // una domanda di Al Fly al giorno; con ?prova nell'indirizzo il limite non vale (per provare tutto subito)
  // modalità prova: ?prova nell'indirizzo (o prova: true in config.js) → tutte le tappe si aprono subito, una dopo l'altra
  const PROVA = /[?&]prova\b/.test(location.search) || PILOT.prova === true || TEST;
  function fredWaits() {
    const s = FLOW.sessions.mercoledi;
    const next = nextFredStep();
    return !!(s && s.unaTappaAlGiorno) && !PROVA && !!next && FRED_STEPS.some((m) => state.doneSteps[m]) &&
      state.memory.fredGiorno === todayKey();
  }
  function todayKey() { const d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }
  function alflyWaits() {
    const s = FLOW.sessions.alfly;
    return !!(s && s.unaAlGiorno) && !PROVA && (state.memory.alflyTappa || 0) > 0 && state.memory.alflyGiorno === todayKey();
  }
  function alflyIndex() { return Math.min(state.memory.alflyTappa || 0, alflyCount() - 1); }
  const nextFredStep = () => FRED_STEPS.find((m) => !state.doneSteps[m]) || null;
  function renderHome() {
    const fredCard = homeEl.querySelector('[data-start="mercoledi"]');
    const alCard = homeEl.querySelector('[data-start="alfly"]');
    const next = nextFredStep();
    const doneCount = FRED_STEPS.filter((m) => state.doneSteps[m]).length;
    const nF = FRED_STEPS.length;
    const fWait = (next === "concordata" && concWaits()) || fredWaits();
    fredCard.querySelector(".crew-meta").textContent = !next ? "Completato ✓ · tocca per vedere le mappe"
      : fWait ? "Prossima tappa domani (tappa " + (doneCount + 1) + " di " + nF + ")"
      : doneCount ? "Riprendi: tappa " + (doneCount + 1) + " di " + nF : nF + " tappe";
    fredCard.disabled = !!next && fWait;
    const alOpen = !!(FLOW.sessions.alfly && FLOW.sessions.alfly.apertoSubito) || PROVA;
    const alReady = (alOpen || !!state.memory.approvedProc) && !state.doneSteps.alfly;
    const alWait = alReady && alflyWaits();
    const noConc = alReady && !alflyIndex() && state.concordataOk === false && !state.memory.procC;
    alCard.disabled = !alReady || alWait || noConc;
    const alT = alflyIndex(), alN = alflyCount();
    alCard.querySelector(".crew-meta").textContent = state.doneSteps.alfly ? "Completato ✓"
      : !alReady ? "Disponibile dopo aver confermato la mappa con Fred"
      : noConc ? "Si apre quando c'è la mappa concordata dell'ufficio"
      : alWait ? "Prossima domanda domani (tappa " + (alT + 1) + " di " + alN + ")"
      : alT ? "Riprendi: tappa " + (alT + 1) + " di " + alN
      : alN + " tappe brevi, sulla mappa concordata";
    checkConcordata();
    const allyCard = homeEl.querySelector('[data-start="ally"]');
    if (allyCard) {
      const aReady = !!state.doneSteps.alfly && state.doneSteps.ally !== true;
      const aWait = aReady && allyWaits();
      allyCard.disabled = !aReady || aWait;
      const aN = allyCount(), aI = allyIndex();
      allyCard.querySelector(".crew-meta").textContent = state.doneSteps.ally === true ? "Completato ✓"
        : !state.doneSteps.alfly ? "Si apre dopo Al Fly"
        : aWait ? "Prossimo blocco domani (blocco " + (aI + 1) + " di " + aN + ")"
        : aI ? "Riprendi: blocco " + (aI + 1) + " di " + aN : aN + " blocchi, uno al giorno";
    }
    document.getElementById("homeCode").textContent = profile ? "Il tuo codice di test: " + profile.codice : "";
    const editBtn = document.getElementById("homeEditMap"); if (editBtn) editBtn.hidden = !state.memory.proc;
  }

  /* Pulizia dei progressi di prova delle versioni vecchie: sul telefono possono essere rimaste
     mappe di esempio (la "richiesta di materiale al magazzino") o tappe fatte senza una mappa propria.
     In quel caso Fred riparte dalla tappa 1; le risposte già arrivate nel foglio non si toccano. */
  function isExampleMap(p) {
    if (!p || !Array.isArray(p.nodes)) return false;
    const sig = (q) => q.nodes.map((n) => String(n.label || "").trim().toLowerCase()).sort().join("|");
    const examples = [FLOW.process, FLOW.process2, PILOT.mappa].filter((q) => q && Array.isArray(q.nodes));
    const s = sig(p);
    // uguale all'esempio, oppure ne contiene ancora la maggior parte dei passaggi
    return examples.some((q) => {
      if (sig(q) === s) return true;
      const ex = new Set(q.nodes.map((n) => String(n.label || "").trim().toLowerCase()));
      const hit = p.nodes.filter((n) => ex.has(String(n.label || "").trim().toLowerCase())).length;
      return p.nodes.length > 0 && hit / p.nodes.length >= 0.5;
    });
  }
  function cleanOldExampleMaps() {
    if (PILOT.mappaDaRacconto === false) return;
    const m = state.memory || {};
    const stale = (state.doneSteps.mercoledi && !m.proc) || isExampleMap(m.proc) || isExampleMap(m.approvedProc);
    if (stale) {
      ["mercoledi", "venerdi", "mercoledi2", "venerdi2", "concordata"].forEach((k) => { delete state.doneSteps[k]; });
      ["proc", "procY", "approvedProc", "approvedProcY", "focus", "ys", "lastChange", "tappa4Giorno"].forEach((k) => { delete m[k]; });
    }
    ["alflyProc", "allyProc", "procC"].forEach((k) => { if (isExampleMap(m[k])) delete m[k]; });
    state.memory = m;
    saveProgress();
  }
  // modalità prova: un avviso in cima alla pagina dell'equipaggio
  if (PROVA) {
    const note = document.createElement("p");
    note.className = "home-prova";
    note.textContent = TEST ? "Versione di prova: tutte le tappe si aprono subito e le risposte non vengono salvate."
                            : "Modalità prova: tutte le tappe si aprono subito, una dopo l'altra.";
    const head = homeEl.querySelector(".home-head");
    if (head && head.parentNode) head.parentNode.insertBefore(note, head.nextSibling);
  }
  // "Ricomincia da zero": cancella i progressi su questo telefono e dà un nuovo codice di test
  (function () {
    const code = document.getElementById("homeCode");
    if (!code || !code.parentNode) return;
    const b = document.createElement("button");
    b.type = "button"; b.className = "link-btn home-reset"; b.textContent = "Ricomincia da zero su questo telefono";
    let armed = false;
    b.addEventListener("click", () => {
      if (!armed) { armed = true; b.textContent = "Sicuro? Tocca di nuovo: le tue mappe su questo telefono si cancellano (quelle già nel foglio restano)"; return; }
      try { localStorage.removeItem(STORE); localStorage.removeItem(DRAFT); localStorage.removeItem(HIST); } catch (e) { /* niente */ }
      location.reload();
    });
    code.parentNode.insertBefore(b, code.nextSibling);
  })();

  // controlla (al massimo una volta al minuto) se nel foglio c'è già la mappa concordata
  let concCheckedAt = 0;
  function checkConcordata() {
    if (!endpointOk()) { if (state.concordataOk == null && !state.memory.procC) state.concordataOk = false; return; }
    if (Date.now() - concCheckedAt < 60000) return;
    concCheckedAt = Date.now();
    fetchConcordata().then((c) => {
      const ok = !!c;
      if (state.concordataOk !== ok) { state.concordataOk = ok; if (!homeEl.hidden) renderHome(); }
    });
  }
  function goHome() {
    if (state.started && !state.done) saveProgress();
    renderHome();
    ui.popup.hidden = true;
    homeEl.hidden = false;
    const first = homeEl.querySelector(".crew-card");
    if (first) first.focus({ preventScroll: true });
  }
  function startFromHome(mode) {
    const d = (load(DRAFT, {}) || {})[mode];
    if (d && d.mode === mode && d.snap && Array.isArray(d.rec) && d.sig === memSig()) {
      // bozza della stessa tappa: si rimette la conversazione com'era e si riprende dalla domanda lasciata
      state.snap = clone(d.snap);
      state.memory = clone(d.snap.memory); state.doneSteps = clone(d.snap.doneSteps);
      state.restoring = true;
      reset(mode);
      homeEl.hidden = true;
      state.recPause = 0; state.rec = [];
      state.replayQ = d.rec.slice(); state.replaying = d.rec.length > 0;
      state.partial = null; state.resumePartial = d.partial || null;
      open();
      state.restoring = false;
      return;
    }
    state.partial = null; state.resumePartial = null;
    reset(mode);
    homeEl.hidden = true;
    open();
  }
  homeEl.querySelectorAll("[data-start]").forEach((b) => b.addEventListener("click", () => {
    if (b.disabled) return;
    startFromHome(b.dataset.start === "mercoledi" ? (nextFredStep() || "mappe") : b.dataset.start);
  }));
  // il pulsante "Modifica la tua mappa": se l'index.html è di una versione precedente, lo crea qui
  (function () {
    let b = document.getElementById("homeEditMap");
    if (!b) {
      b = document.createElement("button"); b.type = "button"; b.id = "homeEditMap"; b.hidden = true;
      b.className = "btn btn-ghost home-edit"; b.textContent = "✏️ Modifica la tua mappa";
      const code = document.getElementById("homeCode");
      if (code && code.parentNode) code.parentNode.insertBefore(b, code); else homeEl.appendChild(b);
    }
    b.addEventListener("click", () => startFromHome("modifica"));
  })();
  homeEl.querySelectorAll("[data-crew]").forEach((img) => {
    img.src = { alfly: ASSETS.alflyAvatar, ally: ASSETS.allyAvatar, rose: ASSETS.roseAvatar }[img.dataset.crew] || ASSETS.avatar;
  });
  /* ---------------- Rose Deiventi: problemi emersi e progetti per risolverli ----------------
     I dati arrivano dalla scheda "Progetti" del foglio Google (tramite lo script).
     Se non arrivano (nessuna rete, script non aggiornato, scheda vuota) si usa l'ultima
     versione vista su questo telefono; se non c'è nemmeno quella, un esempio. */
  const roseEl = document.getElementById("rose");
  const ROSE_CACHE = "alvolo-progetti", ROSE_VIEW = "alvolo-rose-vista";
  const ROSE_ESEMPIO = [
    { problema: "I documenti di un acquisto sono sparsi tra mail, cartelle condivise e gestionale", progetto: "Un'unica interfaccia per trovare tutti i documenti di un acquisto",
      completamento: 55, prossimo_passo: "Prova con un primo gruppo di buyer", aggiornato_il: "", segnalazioni: 9 },
    { problema: "Il controllo delle firme digitali su offerte e contratti si fa a mano, documento per documento", progetto: "Modello che riconosce le firme digitali nei documenti",
      completamento: 35, stato: "In addestramento", prossimo_passo: "Addestramento del modello su un archivio di documenti di esempio", aggiornato_il: "", segnalazioni: 6 },
    { problema: "Le richieste d'acquisto arrivano senza alcune informazioni e vanno completate più volte", progetto: "Modulo di richiesta con le informazioni necessarie già indicate",
      completamento: 20, prossimo_passo: "Raccolta dei campi necessari con chi fa le richieste", aggiornato_il: "", segnalazioni: 7 },
    { problema: "Non si vede a che punto è l'approvazione di un ordine", progetto: "Stato dell'approvazione visibile a chi ha fatto la richiesta",
      completamento: 100, stato: "Completato", prossimo_passo: "", aggiornato_il: "", segnalazioni: 5 },
    { problema: "Gli stessi dati del fornitore vengono ricopiati in più sistemi", progetto: "Anagrafica fornitori in un unico punto",
      completamento: 0, prossimo_passo: "Mappatura dei sistemi in cui compaiono i dati dei fornitori", aggiornato_il: "", segnalazioni: 4 }
  ];

  const rose = { list: null, source: "", filter: "tutti", view: "barre" };
  try { rose.view = localStorage.getItem(ROSE_VIEW) === "cerchi" ? "cerchi" : "barre"; } catch (e) { /* niente memoria */ }

  function pctOf(p) {
    const n = parseFloat(String(p.completamento == null ? "" : p.completamento).replace(",", ".").replace("%", ""));
    return isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0;
  }
  function stateOf(p) {
    const pct = pctOf(p);
    const kind = pct >= 100 ? "done" : pct <= 0 ? "idle" : "run";
    const label = String(p.stato || "").trim() || { done: "Completato", idle: "Da avviare", run: "In corso" }[kind];
    return { pct: pct, kind: kind, label: label, icon: { done: "✓", idle: "○", run: "→" }[kind] };
  }
  function ringSvg(pct) {
    const r = 30, c = 2 * Math.PI * r;
    return '<svg viewBox="0 0 72 72" aria-hidden="true"><circle class="trk" cx="36" cy="36" r="' + r + '" fill="none" stroke-width="7"/>' +
      '<circle class="val" cx="36" cy="36" r="' + r + '" fill="none" stroke-width="7" stroke-linecap="round" stroke-dasharray="' + c.toFixed(2) +
      '" stroke-dashoffset="' + c.toFixed(2) + '" data-off="' + (c * (1 - pct / 100)).toFixed(2) + '"/></svg>';
  }
  function renderRose() {
    const list = rose.list || [];
    const st = list.map(stateOf);
    const done = st.filter((s) => s.kind === "done").length;
    const avg = list.length ? Math.round(st.reduce((a, s) => a + s.pct, 0) / list.length) : 0;
    document.getElementById("roseStats").innerHTML =
      '<div class="stat"><b>' + list.length + '</b><span>progetti</span></div>' +
      '<div class="stat"><b>' + done + '</b><span>completati</span></div>' +
      '<div class="stat"><b>' + avg + '%</b><span>avanzamento medio</span></div>';
    const src = document.getElementById("roseSource");
    src.textContent = rose.source;
    src.classList.toggle("is-example", rose.isExample);
    roseEl.querySelectorAll("#roseFilter button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.f === rose.filter)));
    roseEl.querySelectorAll("#roseView button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === rose.view)));

    const box = document.getElementById("roseList");
    box.innerHTML = "";
    const shown = list.map((p, i) => ({ p: p, s: st[i] })).filter((x) =>
      rose.filter === "tutti" || (rose.filter === "fatti" ? x.s.kind === "done" : x.s.kind !== "done"));
    if (!shown.length) {
      box.appendChild(el("div", "rose-empty", list.length ? "Nessun progetto in questo gruppo." : "Non ci sono ancora progetti da mostrare."));
      return;
    }
    shown.forEach(({ p, s }) => {
      const card = el("article", "proj is-" + s.kind);
      card.setAttribute("aria-label", (p.progetto || "Progetto") + ": " + s.pct + "% completato, " + s.label);
      const top = el("div", "proj-top");
      const txt = el("div", "proj-text");
      txt.appendChild(el("span", "proj-kicker", "Problema emerso"));
      txt.appendChild(el("p", "proj-problem", p.problema || ""));
      txt.appendChild(el("h2", "proj-title", p.progetto || ""));
      if (rose.view === "cerchi") {
        const ring = el("div", "ring");
        ring.innerHTML = ringSvg(s.pct);
        ring.appendChild(el("span", "pct", s.pct + "%"));
        top.appendChild(txt); top.appendChild(ring);
        card.appendChild(top);
      } else {
        top.appendChild(txt);
        card.appendChild(top);
        const row = el("div", "proj-bar");
        const bar = el("div", "bar"); const fill = el("i"); fill.style.width = "0%"; fill.dataset.w = s.pct + "%";
        bar.appendChild(fill); row.appendChild(bar); row.appendChild(el("span", "pct", s.pct + "%"));
        card.appendChild(row);
      }
      const meta = el("div", "proj-meta");
      meta.appendChild(el("span", "badge-st", s.icon + " " + s.label));
      const n = parseInt(p.segnalazioni, 10);
      if (n > 0) meta.appendChild(el("span", null, "Segnalato da " + n + (n === 1 ? " collega" : " colleghi")));
      if (p.aggiornato_il) meta.appendChild(el("span", null, "Aggiornato il " + p.aggiornato_il));
      card.appendChild(meta);
      if (p.prossimo_passo && s.kind !== "done") {
        const nx = el("p", "proj-next"); nx.appendChild(el("b", null, "Prossimo passo: ")); nx.appendChild(document.createTextNode(p.prossimo_passo));
        card.appendChild(nx);
      }
      card.appendChild(voteBox(p));
      box.appendChild(card);
    });
    // le barre e i cerchi si riempiono dopo il disegno
    requestAnimationFrame(() => requestAnimationFrame(() => {
      box.querySelectorAll(".bar i").forEach((f) => { f.style.width = f.dataset.w; });
      box.querySelectorAll(".ring .val").forEach((c) => { c.setAttribute("stroke-dashoffset", c.dataset.off); });
    }));
  }
  /* valutazione di ogni progetto: mi piace / non mi piace + commento, salvati nel foglio */
  const ROSE_VOTI = "alvolo-rose-voti";
  function sendVote(p, v) {
    if (!profile) return;
    const q = load(QUEUE, []);
    q.push({ data_ora: new Date().toISOString(), codice: profile.codice, divisione: profile.divisione, ruolo: profile.ruolo,
             personaggio: "Rose Deiventi", tappa: "Cruscotto", domanda_id: "valutazione_progetto", domanda: p.progetto || "",
             risposta: JSON.stringify({ progetto: p.progetto || "", voto: v.voto || "", commento: v.commento || "" }), passaggi: "" });
    store(QUEUE, q); flush();
  }
  function voteBox(p) {
    const key = p.progetto || p.problema || "";
    const all = load(ROSE_VOTI, {});
    const mine = all[key] || { voto: "", commento: "" };
    const wrap = el("div", "vote");
    wrap.appendChild(el("span", "vote-title", "La tua valutazione"));
    const row = el("div", "vote-row");
    const mk = (v, icon, label, base) => {
      const b = el("button", "vote-btn");
      b.type = "button"; b.setAttribute("aria-pressed", String(mine.voto === v));
      b.setAttribute("aria-label", label);
      b.appendChild(el("span", "vote-ico", icon));
      b.appendChild(el("span", "vote-n", String((base || 0) + (mine.voto === v ? 1 : 0))));
      b.addEventListener("click", () => {
        mine.voto = mine.voto === v ? "" : v;          // un secondo tocco toglie il voto
        const a = load(ROSE_VOTI, {}); a[key] = mine; store(ROSE_VOTI, a);
        sendVote(p, mine);
        wrap.replaceWith(voteBox(p));
      });
      return b;
    };
    row.appendChild(mk("su", "👍", "Mi piace", rose.isExample ? 0 : p.mi_piace));
    row.appendChild(mk("giu", "👎", "Non mi piace", rose.isExample ? 0 : p.non_mi_piace));
    wrap.appendChild(row);
    const ta = el("textarea", "vote-text");
    ta.rows = 2; ta.placeholder = "Scrivi cosa ne pensi (facoltativo)"; ta.value = mine.commento || "";
    ta.setAttribute("aria-label", "Commento su " + key);
    const send = el("button", "btn btn-ghost btn-sm", mine.commento ? "Aggiorna il commento" : "Invia il commento");
    send.type = "button"; send.disabled = true;
    const note = el("span", "vote-note", mine.commento ? "Commento inviato." : "");
    ta.addEventListener("input", () => { send.disabled = !ta.value.trim() || ta.value.trim() === (mine.commento || ""); });
    send.addEventListener("click", () => {
      mine.commento = ta.value.trim();
      const a = load(ROSE_VOTI, {}); a[key] = mine; store(ROSE_VOTI, a);
      sendVote(p, mine);
      send.disabled = true; send.textContent = "Aggiorna il commento"; note.textContent = "Grazie, commento inviato.";
    });
    wrap.appendChild(ta);
    const foot = el("div", "vote-foot"); foot.appendChild(send); foot.appendChild(note);
    wrap.appendChild(foot);
    return wrap;
  }
  function setRoseList(list, source, isExample) {
    rose.list = list; rose.source = source; rose.isExample = !!isExample;
    if (!roseEl.hidden) renderRose();
    updateRoseMeta();
  }
  function updateRoseMeta() {
    const meta = document.getElementById("roseMeta");
    if (!meta || !rose.list || rose.isExample) return;
    const open = rose.list.filter((p) => pctOf(p) < 100).length;
    meta.textContent = rose.list.length + " progetti, " + open + " in corso";
  }
  function loadRoseCache() {
    const cached = load(ROSE_CACHE, null);
    if (cached && Array.isArray(cached.progetti) && cached.progetti.length) {
      setRoseList(cached.progetti, "Ultimo aggiornamento ricevuto il " + cached.ricevuto + ". Sto controllando se ci sono novità…", false);
    } else {
      setRoseList(ROSE_ESEMPIO, "Esempio: i progetti veri compariranno qui quando il gruppo di progetto compila la scheda “Progetti” del foglio.", true);
    }
  }
  async function fetchRose() {
    if (!endpointOk()) { loadRoseCache(); return; }
    try {
      const res = await fetch(PILOT.endpoint + "?progetti=1&codice=" + encodeURIComponent(profile ? profile.codice : ""), { method: "GET", cache: "no-store" });
      const data = await res.json();
      if (!data || !data.ok || !Array.isArray(data.progetti)) throw new Error("risposta senza progetti");
      const list = data.progetti.filter((p) => p && (p.progetto || p.problema));
      if (!list.length) {
        setRoseList(ROSE_ESEMPIO, "Esempio: la scheda “Progetti” del foglio è ancora vuota.", true);
        return;
      }
      const ricevuto = new Date().toLocaleString("it-IT", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
      store(ROSE_CACHE, { progetti: list, ricevuto: ricevuto });
      setRoseList(list, "Dati del gruppo di progetto, aggiornati al " + ricevuto + ".", false);
    } catch (err) {
      const cached = load(ROSE_CACHE, null);
      if (cached && Array.isArray(cached.progetti) && cached.progetti.length) {
        setRoseList(cached.progetti, "Senza connessione: ultimo aggiornamento ricevuto il " + cached.ricevuto + ".", false);
      } else {
        setRoseList(ROSE_ESEMPIO, "Esempio: per ora non riesco a leggere i progetti dal foglio.", true);
      }
    }
  }
  function openRose() {
    homeEl.hidden = true;
    ui.popup.hidden = true;
    roseEl.hidden = false;
    document.getElementById("roseAvatar").src = ASSETS.roseAvatar;
    loadRoseCache();
    renderRose();
    fetchRose();
    window.scrollTo(0, 0);
    document.getElementById("roseBack").focus({ preventScroll: true });
    if (profile) {                // per il pilota: chi apre il cruscotto e quando
      const q = load(QUEUE, []);
      q.push({ data_ora: new Date().toISOString(), codice: profile.codice, divisione: profile.divisione, ruolo: profile.ruolo,
               personaggio: "Rose Deiventi", tappa: "Cruscotto", domanda_id: "cruscotto_aperto", domanda: "", risposta: "aperto", passaggi: "" });
      store(QUEUE, q); flush();
    }
  }
  function closeRose() { roseEl.hidden = true; goHome(); }
  // la prima volta Rose si presenta; con «Vediamo!» si apre il cruscotto
  const roseIntroEl = document.getElementById("roseIntro");
  function openRoseIntro() {
    if (profile && profile.roseIntro) { openRose(); return; }
    homeEl.hidden = true;
    ui.popup.hidden = true;
    roseIntroEl.hidden = false;
    document.getElementById("roseIntroAvatar").src = ASSETS.roseAvatar;
    window.scrollTo(0, 0);
    document.getElementById("roseIntroGo").focus({ preventScroll: true });
  }
  document.getElementById("roseIntroGo").addEventListener("click", () => {
    if (profile) { profile.roseIntro = true; saveProgress(); }
    roseIntroEl.hidden = true;
    openRose();
  });
  document.getElementById("roseIntroBack").addEventListener("click", () => { roseIntroEl.hidden = true; goHome(); });
  homeEl.querySelector("[data-rose]").addEventListener("click", openRoseIntro);
  document.getElementById("roseBack").addEventListener("click", closeRose);
  roseEl.querySelectorAll("#roseFilter button").forEach((b) => b.addEventListener("click", () => { rose.filter = b.dataset.f; renderRose(); }));
  roseEl.querySelectorAll("#roseView button").forEach((b) => b.addEventListener("click", () => {
    rose.view = b.dataset.v; try { localStorage.setItem(ROSE_VIEW, rose.view); } catch (e) { /* niente memoria */ }
    renderRose();
  }));
  roseEl.addEventListener("keydown", (e) => { if (e.key === "Escape") closeRose(); });

  (function () {
    const head = ui.minimize && ui.minimize.parentNode;
    if (!head) return;
    backBtn = document.createElement("button");
    backBtn.type = "button"; backBtn.className = "back-btn"; backBtn.hidden = true;
    backBtn.textContent = "‹ Indietro"; backBtn.setAttribute("aria-label", "Torna alla domanda precedente");
    backBtn.addEventListener("click", goBack);
    head.insertBefore(backBtn, ui.minimize);
  })();

  /* ---------------- ingresso: privacy, divisione, ruolo → codice ---------------- */
  const welcomeEl = document.getElementById("welcome");
  const disclaimerEl = document.getElementById("disclaimer");
  const guidaEl = document.getElementById("guida");
  const guidaVid = document.getElementById("guidaVideo");
  const guidaPlay = document.getElementById("guidaPlay");
  /* video guida: si guarda tutto, alla velocità normale, senza andare avanti */
  let guidaMax = 0, guidaStarted = false, guidaSaltata = false;
  function showGuida() {
    guidaEl.hidden = false; disclaimerEl.hidden = true; homeEl.hidden = true;
  }
  function guidaDone() {
    try { guidaVid.pause(); } catch (e) { /* niente */ }
    guidaEl.hidden = true;
    disclaimerEl.hidden = false;
  }
  function guidaFail() {
    guidaPlay.hidden = true;
    guidaVid.parentNode.style.display = "none";
    document.querySelector(".guida-progress").style.display = "none";
    document.getElementById("guidaErr").hidden = false;
    document.getElementById("guidaGo").hidden = false;
  }
  function setupGuida() {
    const v = guidaVid;
    v.controls = false;
    v.addEventListener("contextmenu", (e) => e.preventDefault());
    v.addEventListener("ratechange", () => { if (v.playbackRate !== 1) v.playbackRate = 1; if (v.defaultPlaybackRate !== 1) v.defaultPlaybackRate = 1; });
    const bar = document.getElementById("guidaBar");
    v.addEventListener("timeupdate", () => {
      if (!v.seeking) guidaMax = Math.max(guidaMax, v.currentTime);
      if (v.duration) bar.style.width = Math.min(100, guidaMax / v.duration * 100) + "%";
    });
    v.addEventListener("seeking", () => { if (v.currentTime > guidaMax + 0.5) v.currentTime = guidaMax; });
    v.addEventListener("pause", () => { if (!v.ended && guidaStarted) { guidaPlay.textContent = "▶ Riprendi il video"; guidaPlay.hidden = false; } });
    v.addEventListener("playing", () => { guidaPlay.hidden = true; });
    v.addEventListener("ended", () => {
      // finito davvero solo se è arrivato in fondo senza salti
      if (v.duration && guidaMax < v.duration - 2) { v.currentTime = guidaMax; v.play().catch(() => {}); return; }
      profile.videoGuida = true;
      saveProgress();
      guidaDone();
    });
    v.addEventListener("error", guidaFail);
    if (v.error) guidaFail();   // errore arrivato prima che lo script fosse pronto
    guidaPlay.addEventListener("click", () => {
      if (v.error) { guidaFail(); return; }
      guidaStarted = true;
      v.playbackRate = 1;
      const p = v.play();
      if (p && p.catch) p.catch((e) => { if (!e || e.name !== "NotAllowedError") guidaFail(); });
    });
    // se il video non si carica si prosegue; il video verrà riproposto al prossimo accesso
    document.getElementById("guidaGo").addEventListener("click", () => { guidaSaltata = true; guidaDone(); });
  }
  function setupWelcome() {
    document.getElementById("privacyText").textContent = PILOT.notaPrivacy || "";
    const cw = document.getElementById("configWarning");
    cw.hidden = endpointOk() || TEST;
    if (TEST) {
      const n = document.createElement("p"); n.className = "home-prova";
      n.textContent = "Versione di prova: le tue risposte non vengono salvate da nessuna parte. Provala con calma!";
      cw.parentNode.insertBefore(n, cw);
    }
    document.getElementById("welcomeGo").addEventListener("click", () => {
      // codice di test: prefisso + 3 cifre casuali + suffisso (es. T123TT); divisione e ruolo arriveranno da Workday
      const n = String(Math.floor(Math.random() * 1000)).padStart(3, "0");
      profile = { codice: (PILOT.codicePrefisso || "T") + n + (PILOT.codiceSuffisso || "TT"), divisione: "", ruolo: "", videoGuida: false };
      saveProgress();
      welcomeEl.hidden = true;
      showGuida();
    });
    setupGuida();
    // terza schermata: avviso sui dati; "Ho capito" porta all'equipaggio
    document.getElementById("disclaimerGo").addEventListener("click", () => {
      profile.avvisoDati = true;
      saveProgress();
      disclaimerEl.hidden = true;
      goHome();
    });
  }
  function applyPhoneLayout() {
    document.body.classList.add("phone", "pilot");
    if (!profile) { welcomeEl.hidden = false; guidaEl.hidden = true; disclaimerEl.hidden = true; homeEl.hidden = true; return; }
    welcomeEl.hidden = true;
    // il video guida è solo per i nuovi utenti (profili creati da ora in poi: videoGuida === false)
    if (profile.videoGuida === false && !guidaSaltata) {
      // il video è in corso o non è stato visto: non ricominciare per un cambio di layout
      if (guidaEl.hidden && disclaimerEl.hidden) showGuida();
      if (!guidaEl.hidden || !disclaimerEl.hidden) { homeEl.hidden = true; return; }
    }
    guidaEl.hidden = true;
    if (!profile.avvisoDati) { disclaimerEl.hidden = false; homeEl.hidden = true; return; }
    disclaimerEl.hidden = true;
    if (ui.popup.hidden) { renderHome(); homeEl.hidden = false; }
  }
  if (phoneMQ.addEventListener) phoneMQ.addEventListener("change", applyPhoneLayout);
  else if (phoneMQ.addListener) phoneMQ.addListener(applyPhoneLayout);

  function finish() {
    state.done = true;
    updateBack();
    state.doneSteps[state.mode] = true;
    renderTour();
    ui.badge.hidden = true;
    ui.teaser.hidden = true;
    if (isPhone()) {
      // sul cellulare non c'è la barra della presentazione: la tappa successiva si apre da qui
      saveProgress();
      const i = PHONE_PATH.indexOf(state.mode);
      if (state.mode === "venerdi2") { state.memory.tappa4Giorno = todayKey(); saveProgress(); }
      if (FRED_STEPS.indexOf(state.mode) >= 0) { state.memory.fredGiorno = todayKey(); saveProgress(); }
      let next = i >= 0 && i < PHONE_PATH.length - 1 ? PHONE_PATH[i + 1] : null;
      if (next === "concordata" && concWaits()) next = "alfly";            // l'ultima tappa di Fred arriva domani
      if (next === "alfly" && !state.memory.approvedProc && !(FLOW.sessions.alfly && FLOW.sessions.alfly.apertoSubito) && !PROVA) next = null;
      if (FRED_STEPS.indexOf(next) >= 0 && fredWaits()) next = null;      // la prossima tappa di Fred arriva domani
      if (next === "ally" && !state.doneSteps.alfly) next = null;     // Al Fly parte solo da una mappa confermata
      const step = next && FLOW.tour.find((t) => t.mode === next);
      const buttons = [];
      if (step) buttons.push({ label: "Prossima tappa: " + step.title, primary: true, onClick: () => startFromHome(next) });
      buttons.push({ label: "Torna all'equipaggio", primary: !step, onClick: goHome });
      actions(buttons);
      return;
    }
    actions([{ label: "Chiudi", primary: true, onClick: minimize }]);
  }

  /* ---------------- apertura / chiusura ---------------- */
  function open() {
    ui.launcher.hidden = true;
    ui.popup.hidden = false;
    ui.popup.classList.remove("opening");
    void ui.popup.offsetWidth;
    ui.popup.classList.add("opening");
    applyLayout();
    if (!state.started) {
      state.started = true;
      if (!state.restoring) {
        state.snap = clone({ memory: state.memory, doneSteps: state.doneSteps });
        state.rec = []; state.replayQ = []; state.replaying = false;
        const h = load(HIST, []);
        if (h.length && h[h.length - 1].group !== backGroup(state.mode)) store(HIST, []);
        saveProgress();
      }
      anchorPending = true;
      updateBack();
      const run = state.run;
      const ses = FLOW.sessions[state.mode];
      const flow = ses.type === "verifica" ? (r) => runVerifica(r, ses)
        : ses.type === "esplorazione" ? (r) => runEsplorazione(r, ses)
        : ses.type === "analisi" ? (r) => runAlAnalisi(r, ses)
        : ses.type === "allyBlocchi" ? (r) => runAllyBlocchi(r, ses)
        : ses.type === "libero" ? runLibero
        : ses.type === "modifica" ? (r) => runModifica(r, ses)
        : ses.type === "ally" ? (r) => runAlly(r, ses)
        : ses.type === "concordata" ? (r) => runConcordata(r, ses)
        : ses.type === "vediMappe" ? (r) => runVediMappe(r, ses)
        : (r) => runDomande(r, ses);
      flow(run).catch((err) => {
        if (err && err.message === "demo interrotta") return; // demo riavviata: tutto normale
        // Errore vero: lo mostriamo invece di lasciare la conversazione ferma
        FredLog.error("[Fred] errore nella conversazione", err);
        state.busy = false;
        ui.log.querySelectorAll(".typing").forEach((t) => t.remove());
        addMsg("fred", "Qualcosa è andato storto e la conversazione si è fermata. Puoi ricominciare da capo.", "msg-error");
        actions([{ label: "Ricomincia", primary: true, onClick: () => { const m = state.mode; reset(m); open(); } }]);
      });
    } else {
      const f = ui.composer.querySelector("textarea, button");
      if (f) f.focus({ preventScroll: true });
    }
  }

  function minimize() {
    if (isPhone()) { goHome(); return; }
    ui.popup.hidden = true;
    ui.launcher.hidden = false;
    ui.launcherBtn.focus({ preventScroll: true });
  }

  // Personaggio della tappa: Fred Quenza oppure Al Fly
  function currentCharacter() {
    const ses = FLOW.sessions[state.mode] || {};
    return (ses.character && ses.character.id) || "fred";
  }
  function applyCharacter(ses) {
    const id = ses.character && ses.character.id;
    const src = { alfly: ASSETS.alflyAvatar, ally: ASSETS.allyAvatar }[id] || ASSETS.avatar;
    document.querySelectorAll('[data-asset="avatar"]').forEach((img) => { img.src = src; });
    ui.charName.textContent = id ? ses.character.name : FLOW.character.name;
  }

  function reset(mode) {
    state.run++;
    state.mode = mode;
    state.started = false;
    state.done = false;
    state.answers = {};
    const ses = FLOW.sessions[mode];
    if (ses.tappe) ses.dayLabel = "Tappa " + (alflyIndex() + 1) + " di " + ses.tappe.length;
    if (ses.blocchi) ses.dayLabel = "Blocco " + (allyIndex() + 1) + " di " + ses.blocchi.length;
    applyCharacter(ses);
    ui.log.innerHTML = "";
    clearComposer();
    ui.dayLabel.textContent = ses.dayLabel;
    ui.teaser.textContent = ses.teaser;
    ui.teaser.hidden = false;
    ui.badge.hidden = false;
    ui.popup.hidden = true;
    ui.launcher.hidden = false;
    closeModal();
    resetCanvas();
    applyLayout();
    renderTour();
  }

  /* ---------------- barra della presentazione (percorso a tappe) ----------------
     Solo per la demo: permette di mostrare in sequenza più interazioni.
     Le tappe successive ricordano le risposte delle precedenti. */
  const tourEl = document.getElementById("tourSteps");
  const tourNext = document.getElementById("tourNext");
  const tourRestart = document.getElementById("tourRestart");

  function tourIndex() { return FLOW.tour.findIndex((t) => t.mode === state.mode); }

  function renderTour() {
    if (!tourEl) return;
    const cur = tourIndex();
    tourEl.querySelectorAll("[data-demo]").forEach((b, i) => {
      b.classList.toggle("is-current", i === cur);
      b.classList.toggle("is-done", !!state.doneSteps[b.dataset.demo]);
      if (i === cur) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
    });
    const last = cur >= FLOW.tour.length - 1;
    tourNext.disabled = last;
    tourNext.classList.toggle("is-ready", !!state.done && !last);
  }

  function buildTour() {
    if (!tourEl) return;
    FLOW.tour.forEach((t, i) => {
      const b = el("button", "tour-step");
      b.type = "button";
      b.dataset.demo = t.mode;
      const n = el("span", "tour-num", String(i + 1));
      const txt = el("span", "tour-txt");
      txt.appendChild(el("span", "tour-day", t.day));
      txt.appendChild(el("span", "tour-title", t.title));
      b.appendChild(n);
      b.appendChild(txt);
      tourEl.appendChild(b);
    });
    tourNext.addEventListener("click", () => {
      const i = tourIndex();
      if (i < FLOW.tour.length - 1) reset(FLOW.tour[i + 1].mode);
    });
    tourRestart.addEventListener("click", () => {
      state.memory = {};
      state.doneSteps = {};
      FredLLM.setProvider(FredLLM.CONFIG.defaultProvider || "anthropic");
      reset(FLOW.tour[0].mode);
    });
  }

  /* ---------------- avvio ---------------- */
  document.querySelectorAll('[data-asset="avatar"]').forEach((img) => { img.src = ASSETS.avatar; });
  ui.charName.textContent = FLOW.character.name;
  ui.privacy.textContent = FLOW.privacyNote;
  ui.launcherBtn.addEventListener("click", open);
  ui.minimize.addEventListener("click", minimize);
  buildTour();
  document.querySelectorAll("[data-demo]").forEach((b) => b.addEventListener("click", () => reset(b.dataset.demo)));
  // progressi salvati sul telefono: chi riapre la pagina riprende da dove era
  const saved = load(STORE, {});
  if (saved.doneSteps) state.doneSteps = saved.doneSteps;
  if (saved.memory) state.memory = saved.memory;
  cleanOldExampleMaps();
  if (state.doneSteps.mercoledi) mergeYsForGood();   // chi aveva già le mappe degli approfondimenti separate
  reset(nextFredStep() || "venerdi2");
  setupWelcome();
  applyPhoneLayout();
  window.AL_VOLO_AVVIATO = true;   // il controllo di avvio in index.html sa che è tutto partito
  flush();
})();
