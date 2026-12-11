(function () {
  var KEY = "mt_cart";
  var C = window.MT_CATALOG || {};
  var S = window.MT_SHIP || { modes: {}, margin: 0, def: 350, pkg: 120 };
  var MODE_KEY = "mt_ship_mode";
  function getMode() { var m; try { m = localStorage.getItem(MODE_KEY); } catch (e) {} return S.modes[m] ? m : (S.modes.relais ? "relais" : Object.keys(S.modes)[0]); }
  function setMode(m) { try { localStorage.setItem(MODE_KEY, m); } catch (e) {} }
  function shipPrice(mode, g) {
    var md = S.modes[mode]; if (!md) return 0;
    var cost = md.grid[md.grid.length - 1][1];
    for (var i = 0; i < md.grid.length; i++) if (g <= md.grid[i][0]) { cost = md.grid[i][1]; break; }
    return Math.round((cost + S.margin) * 100) / 100;
  }
  var PR = window.MT_PROMOS || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function load() { try { var c = JSON.parse(localStorage.getItem(KEY) || "{}"); return c && typeof c === "object" ? c : {}; } catch (e) { return {}; } }
  function save(c) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {} render(); }
  function eur(x) { var s = x.toFixed(2).replace(".", ","); return (s.slice(-3) === ",00" ? s.slice(0, -3) : s) + " €"; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (m) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m]; }); }
  function lines(c) { return Object.keys(c).filter(function (k) { return C[k] && c[k] > 0; }).map(function (k) { return { slug: k, qty: c[k], p: C[k] }; }); }
  // Offres lot : n articles du même groupe (mélange libre) pour un prix fixe
  function promos(c) {
    var out = [];
    Object.keys(PR).forEach(function (k) {
      var pr = PR[k], units = [];
      lines(c).forEach(function (l) { if (l.p.promo === k) for (var i = 0; i < l.qty; i++) units.push(l.p.price); });
      units.sort(function (a, b) { return b - a; });
      var lots = Math.floor(units.length / pr.n), full = 0;
      for (var i = 0; i < lots * pr.n; i++) full += units[i];
      out.push({ key: k, label: pr.label, n: pr.n, count: units.length, lots: lots, off: Math.round((full - lots * pr.price) * 100) / 100, missing: units.length % pr.n ? pr.n - units.length % pr.n : 0, price: pr.price });
    });
    return out;
  }
  function totals(c) {
    var gross = lines(c).reduce(function (s, l) { return s + l.p.price * l.qty; }, 0);
    var off = promos(c).reduce(function (s, x) { return s + x.off; }, 0);
    var sub = Math.round((gross - off) * 100) / 100;
    var onlyTest = lines(c).length > 0 && lines(c).every(function (l) { return l.p.test; });
    var grams = lines(c).reduce(function (s, l) { return s + (l.p.w || S.def) * l.qty; }, 0) + S.pkg;
    var mode = getMode(), free = sub === 0 || onlyTest;
    var ship = free ? 0 : shipPrice(mode, grams);
    return { gross: gross, off: off, sub: sub, ship: ship, total: Math.round((sub + ship) * 100) / 100, grams: grams, mode: mode, free: free };
  }
  function toast(msg) {
    var t = $("[data-toast]"); if (!t) return;
    t.innerHTML = msg; t.classList.add("show");
    clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove("show"); }, 3400);
  }

  // ---------- Choix du Point Relais (widget officiel Mondial Relay, chargé seulement si besoin)
  var relayState = 0; // 0 rien, 1 chargement, 2 prêt, 3 échec
  function loadScript(src) { return new Promise(function (ok, ko) { var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = ko; document.head.appendChild(s); }); }
  function relayFallback() {
    relayState = 3;
    var inp = $("[data-relay-input]"); if (inp) { inp.readOnly = false; inp.placeholder = "Nom et adresse du Point Relais"; }
    var fb = $("[data-relay-fallback]"); if (fb) fb.hidden = false;
  }
  function relayWidget() {
    if (relayState || !$("[data-relay-widget]")) return;
    relayState = 1;
    var css = document.createElement("link"); css.rel = "stylesheet"; css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"; document.head.appendChild(css);
    var timer = setTimeout(function () { if (relayState === 1) relayFallback(); }, 12000);
    (window.jQuery ? Promise.resolve() : loadScript("https://ajax.googleapis.com/ajax/libs/jquery/2.2.4/jquery.min.js"))
      .then(function () { return window.L ? null : loadScript("https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"); })
      .then(function () { return loadScript("https://widget.mondialrelay.com/parcelshop-picker/jquery.plugin.mondialrelay.parcelshoppicker.min.js"); })
      .then(function () {
        var jq = window.jQuery;
        if (!jq || !jq.fn.MR_ParcelShopPicker) throw new Error("widget");
        var cp = $("[data-checkout] [name=code_postal]");
        jq("#Zone_Widget").MR_ParcelShopPicker({
          Target: "#Target_Widget", Brand: S.brand || "BDTEST  ", Country: "FR",
          PostCode: (cp && cp.value) || "", ColLivMod: "24R", NbResults: "7",
          Responsive: true, ShowResultsOnMap: true,
          OnParcelShopSelected: function (d) {
            var txt = [d.Nom, [d.Adresse1, d.Adresse2].filter(Boolean).join(" "), (d.CP || "") + " " + (d.Ville || "")].map(function (x) { return String(x || "").trim(); }).filter(Boolean).join(" — ") + (d.ID ? " (relais n° " + d.ID + ")" : "");
            var inp = $("[data-relay-input]"); if (inp) inp.value = txt;
          }
        });
        clearTimeout(timer); relayState = 2;
      })
      .catch(function () { clearTimeout(timer); relayFallback(); });
  }

  function render() {
    var c = load(), ls = lines(c), t = totals(c);
    var n = ls.reduce(function (s, l) { return s + l.qty; }, 0);
    $$("[data-cart-count]").forEach(function (el) {
      if (el.textContent !== String(n)) { el.textContent = n; el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump"); }
    });
    var fc = $("[data-float-cart]");
    if (fc) {
      var onCart = location.pathname.indexOf("/panier") === 0;
      fc.hidden = n === 0 || onCart || !!$("[data-sticky].show");
      $("[data-fc-n]").textContent = n; $("[data-fc-t]").textContent = eur(t.total);
    }
    var box = $("[data-cart-lines]");
    if (!box) return;
    box.innerHTML = ls.map(function (l) {
      var im = l.p.img ? '<img src="' + l.p.img + '" alt="">' : '<div class="ph">◆</div>';
      return '<div class="line">' + im +
        '<div><a href="/produit/' + l.slug + '/">' + esc(l.p.name) + '</a><br><span class="muted small">' + eur(l.p.price) + '</span> · <button class="rm" data-rm="' + l.slug + '">Retirer</button></div>' +
        '<label class="qty"><button type="button" data-dec="' + l.slug + '" aria-label="Moins">−</button><input type="number" value="' + l.qty + '" min="1" max="50" data-set="' + l.slug + '" aria-label="Quantité"><button type="button" data-inc="' + l.slug + '" aria-label="Plus">+</button></label>' +
        '<strong>' + eur(l.p.price * l.qty) + '</strong></div>';
    }).join("");
    var empty = ls.length === 0;
    $("[data-cart-empty]").hidden = !empty;
    $("[data-cart-summary]").style.display = empty ? "none" : "";
    $("[data-subtotal]").textContent = eur(t.gross);
    var pdt = $("[data-promo-dt]"), pdd = $("[data-promo]");
    if (pdt) { pdt.hidden = pdd.hidden = !t.off; pdd.textContent = "− " + eur(t.off); }
    var hint = $("[data-promo-hint]");
    if (hint) {
      hint.innerHTML = promos(c).filter(function (x) { return x.count > 0; }).map(function (x) {
        return x.missing
          ? '<p class="promo-hint">🔥 Ajoutez encore <b>' + x.missing + ' article' + (x.missing > 1 ? "s" : "") + '</b> pour profiter de « ' + esc(x.label) + ' » (' + x.n + ' pour ' + eur(x.price) + '). <a href="/categorie/offres/">Choisir →</a></p>'
          : '<p class="promo-hint ok">✓ ' + esc(x.label) + ' appliquée : ' + x.lots + ' lot' + (x.lots > 1 ? "s" : "") + ', vous économisez ' + eur(x.off) + '.</p>';
      }).join("");
    }
    $("[data-shipping]").textContent = t.ship === 0 ? "Offerte" : eur(t.ship);
    $$("[data-ship-price]").forEach(function (el) { el.textContent = t.free ? "Offerte" : eur(shipPrice(el.getAttribute("data-ship-price"), t.grams)); });
    $$("input[name=ship_mode]").forEach(function (r) { r.checked = r.value === t.mode; });
    var sw = $("[data-ship-weight]"); if (sw) sw.textContent = "Poids estimé du colis : " + (t.grams / 1000).toFixed(2).replace(".", ",") + " kg (emballage compris)";
    var rb = $("[data-relay-box]"); if (rb) { rb.hidden = t.mode !== "relais"; if (t.mode === "relais") relayWidget(); }
    $("[data-total]").textContent = eur(t.total);
    // suggestions pour compléter un lot « 3 pots = 40 € »
    var bump = $("[data-bump]"), pot = promos(c).filter(function (x) { return x.key === "pot3" && x.missing; })[0];
    if (!empty && pot) {
      var picks = Object.keys(C).filter(function (k) { return !c[k] && C[k].promo === "pot3"; }).slice(0, 3);
      $("[data-bump-items]").innerHTML = picks.map(function (k) {
        return '<div class="bump-item">' + (C[k].img ? '<img src="' + C[k].img + '" alt="">' : "") + '<span><a href="/produit/' + k + '/">' + esc(C[k].name) + '</a></span><b>' + eur(C[k].price) + '</b><button class="btn btn-sm" data-add="' + k + '">+ Ajouter</button></div>';
      }).join("");
      bump.hidden = !picks.length;
    } else bump.hidden = true;
  }

  document.addEventListener("click", function (ev) {
    var b = ev.target.closest("button"); if (!b) return;
    var c = load(), d = b.dataset;
    if (d.add) {
      var q = 1;
      if (d.withQty !== undefined) { var inp = $("[data-qty]"); q = Math.max(1, parseInt(inp && inp.value, 10) || 1); }
      c[d.add] = (c[d.add] || 0) + q; save(c);
      var txt = b.textContent; b.classList.add("added"); b.textContent = "✓ Ajouté";
      setTimeout(function () { b.classList.remove("added"); b.textContent = txt; }, 1400);
      var pm = promos(load()).filter(function (x) { return x.count > 0 && x.missing; })[0];
      toast("Ajouté au panier ✓ " + (pm ? "· encore " + pm.missing + " pour « " + esc(pm.label) + " »" : "") + ' <a href="/panier/">Panier →</a>');
    } else if (d.inc) { c[d.inc] = (c[d.inc] || 0) + 1; save(c); }
    else if (d.dec) { c[d.dec] = Math.max(1, (c[d.dec] || 1) - 1); save(c); }
    else if (d.rm) { delete c[d.rm]; save(c); }
    else if (d.qplus !== undefined || d.qminus !== undefined) {
      var i = $("[data-qty]"), v = parseInt(i.value, 10) || 1;
      i.value = Math.min(20, Math.max(1, v + (d.qplus !== undefined ? 1 : -1)));
    } else if (d.filter) {
      var wrap = b.closest("[data-tabs]");
      $$(".tab", wrap).forEach(function (x) { x.classList.toggle("active", x === b); });
      var grid = wrap.nextElementSibling;
      $$(".card", grid).forEach(function (card) {
        card.classList.toggle("hide", d.filter !== "all" && card.dataset.cat !== d.filter);
        card.classList.add("in");
      });
    }
  });
  document.addEventListener("change", function (ev) {
    if (ev.target.name === "ship_mode") { setMode(ev.target.value); render(); return; }
    var s = ev.target.dataset && ev.target.dataset.set;
    if (s) { var c = load(); c[s] = Math.max(1, parseInt(ev.target.value, 10) || 1); save(c); }
  });

  // ---------- Quiz
  var quiz = $("[data-quiz]");
  if (quiz) {
    var ans = [], steps = $$(".q-step", quiz), bar = $("[data-q-bar]", quiz);
    var R = {
      offrir: { l: "condiment-saveur-truffe-ete-poudre-100g", m: "coffret-gourmand-autour-de-la-truffe", s: "creme-de-truffe-ete" },
      pates: { l: "huile-olive-vierge-extra-truffe-blanche", m: "sauce-champignons-truffe-ete", s: "creme-de-truffe-ete" },
      apero: { l: "coffret-gourmand-autour-de-la-truffe", m: "sauce-noire-truffe-ete", s: "saucisson-truffe" },
      quotidien: { l: "condiment-saveur-truffe-ete-poudre-100g", m: "huile-olive-vierge-extra-truffe-noire", s: "condiment-saveur-truffe-noire" },
      fromage: { l: "coffret-gourmand-autour-de-la-truffe", m: "miel-acacia-saveur-truffe-ete", s: "miel-acacia-saveur-truffe-ete" }
    };
    var WHY = {
      pates: "Pour des pâtes à la truffe dignes d'un restaurant, en 10 minutes.",
      apero: "Pour un apéritif qui impressionne vos invités, sans rien cuisiner.",
      quotidien: "Pour mettre de la truffe dans vos plats de tous les jours, en un geste.",
      fromage: "L'accord sucré-salé qui sublime chèvre, brebis et fromages affinés."
    };
    function go(i) {
      steps.forEach(function (s, k) { s.classList.toggle("active", k === i); });
      bar.style.width = (i / 3 * 100) + "%";
    }
    quiz.addEventListener("click", function (ev) {
      var b = ev.target.closest("button"); if (!b) return;
      if (b.hasAttribute("data-q-restart")) { ans = []; go(0); return; }
      if (!b.dataset.a) return;
      ans.push(b.dataset.a);
      if (ans.length < 3) { go(ans.length); return; }
      var who = ans[0], want = ans[1], bud = ans[2];
      var slug = (who === "offrir" && bud !== "s") ? R.offrir[bud] : (who === "offrir" && want === "fromage") ? "miel-acacia-saveur-truffe-ete" : (who === "offrir" ? R.offrir.s : R[want][bud]);
      var p = C[slug];
      var why = who === "offrir" ? "Un cadeau gourmand qui fait toujours son effet. " + (WHY[want] || "") : WHY[want];
      $("[data-q-result]", quiz).innerHTML = '<p class="eyebrow">Notre recommandation pour vous</p><div class="q-reco">' +
        (p.img ? '<img src="' + p.img.replace("width=200", "width=400") + '" alt="">' : '<div class="img-ph">◆</div>') +
        '<div><h4>' + esc(p.name) + '</h4><p>' + esc(why) + '</p><span class="price">' + eur(p.price) + '</span>' +
        '<button class="btn btn-gold" data-add="' + slug + '">Ajouter au panier</button> <a class="link" href="/produit/' + slug + '/">Voir le détail →</a></div></div>';
      go(3); bar.style.width = "100%";
    });
  }

  // ---------- Compte à rebours Noël
  var top = $("[data-noel]");
  if (top) {
    var end = new Date(top.dataset.noel + "T23:59:59");
    var cd = $("[data-countdown]"), msg = $("[data-noel-msg]"), def = $("[data-default-msg]"), pill = $("[data-noel-pill]");
    var tick = function () {
      var ms = end - new Date();
      if (ms <= 0) { msg.hidden = true; def.hidden = false; if (pill) pill.style.display = "none"; return; }
      var d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1e3) % 60;
      cd.textContent = "encore " + d + " j " + String(h).padStart(2, "0") + " h " + String(m).padStart(2, "0") + " min " + String(s).padStart(2, "0") + " s";
    };
    tick(); setInterval(tick, 1000);
  }

  // ---------- Apparition au scroll
  var rev = $$(".reveal");
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add("in"); io.unobserve(x.target); } }); }, { rootMargin: "0px 0px -8% 0px" });
    rev.forEach(function (el) { io.observe(el); });
  } else rev.forEach(function (el) { el.classList.add("in"); });

  // ---------- Barre d'achat collante (fiche produit)
  var sticky = $("[data-sticky]"), buy = $("[data-buy]");
  if (sticky && buy && "IntersectionObserver" in window) {
    new IntersectionObserver(function (es) { sticky.classList.toggle("show", !es[0].isIntersecting && es[0].boundingClientRect.top < 0); render(); }).observe(buy);
  }

  // ---------- Commande : 1) récap par e-mail (Netlify Forms) 2) paiement Stripe
  var form = $("[data-checkout]");
  if (form) form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var c = load(), ls = lines(c), t = totals(c);
    if (!ls.length) return;
    var relay = t.mode === "relais" ? String(form.elements.relais.value || "").trim() : "";
    if (t.mode === "relais" && !relay) {
      toast("Choisissez votre Point Relais avant de payer.");
      var rb = $("[data-relay-box]"); if (rb) rb.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    form.elements.livraison.value = (S.modes[t.mode] || {}).label || t.mode;
    form.elements.commande.value = ls.map(function (l) { return l.qty + " × " + l.p.name + " (" + eur(l.p.price * l.qty) + ")"; }).join("\n") +
      (t.off ? "\nRemise offres : −" + eur(t.off) : "") + "\nLivraison (" + form.elements.livraison.value + ") : " + (t.ship ? eur(t.ship) : "offerte") + (relay ? "\nPoint Relais : " + relay : "");
    form.elements.total.value = eur(t.total);
    var btn = $("[data-pay]", form); btn.disabled = true; btn.textContent = "Redirection vers le paiement…";
    var fd = new FormData(form);
    var customer = { name: fd.get("nom"), email: fd.get("email"), phone: fd.get("telephone"), message: fd.get("message") || "" };
    fetch("/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fd).toString() })
      .catch(function () {})
      .then(function () {
        return fetch("/.netlify/functions/checkout", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: ls.map(function (l) { return { slug: l.slug, qty: l.qty }; }), customer: customer, delivery: t.mode, relay: relay })
        }).then(function (r) { return r.json(); }).catch(function () { return {}; });
      })
      .then(function (res) {
        if (res && res.url) { window.location.href = res.url; return; }
        if (res && res.error) { btn.disabled = false; btn.textContent = "Payer ma commande"; toast(esc(res.error)); return; }
        try { localStorage.removeItem(KEY); } catch (e) {}
        window.location.href = "/merci/?mode=manuel";
      });
  });

  if (location.pathname.indexOf("/merci") === 0 && $("[data-merci-paid]")) {
    var manual = /mode=manuel/.test(location.search);
    $("[data-merci-paid]").hidden = manual;
    $("[data-merci-manual]").hidden = !manual;
    if (/session_id=/.test(location.search)) { try { localStorage.removeItem(KEY); } catch (e) {} }
  }

  render();
})();

(function () {
  var K = "mt_cookie", bar = document.querySelector("[data-cookie]");
  function get() { try { var v = JSON.parse(localStorage.getItem(K) || "null"); return v && v.t > Date.now() - 1000 * 60 * 60 * 24 * 182 ? v : null; } catch (e) { return null; } }
  if (bar && !get()) bar.hidden = false;
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-cookie-ok],[data-cookie-reset]"); if (!b) return;
    if (b.hasAttribute("data-cookie-reset")) { try { localStorage.removeItem(K); } catch (e) {} if (bar) bar.hidden = false; return; }
    try { localStorage.setItem(K, JSON.stringify({ choice: b.getAttribute("data-cookie-ok"), t: Date.now() })); } catch (e) {}
    if (bar) bar.hidden = true;
  });
})();
