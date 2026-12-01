/* GIVE FIRST — site behavior.
   No network calls with personal data, no console logging, nothing stored
   unless the visitor explicitly chooses "Save draft on this device". */
(function () {
  "use strict";

  /* ---------- Program data (fictional examples) ---------- */
  var MIN_HOURS = 40;
  var MAX_HOURS = 10000;
  var SHOPS = [
    { id: "old-navy", name: "Old Navy", hours: 40, discount: "55%–70% OFF", details: "Selected clothing and accessories" },
    { id: "target",   name: "Target",   hours: 45, discount: "25%–45% OFF", details: "Selected home goods, clothing, and seasonal items" },
    { id: "nike",     name: "Nike",     hours: 50, discount: "40%–60% OFF", details: "Selected footwear, activewear, and accessories" },
    { id: "amazon",   name: "Amazon",   hours: 55, discount: "20%–40% OFF", details: "Selected tech accessories, home products, and everyday essentials" },
    { id: "best-buy", name: "Best Buy", hours: 60, discount: "30%–50% OFF", details: "Selected headphones, speakers, and computer accessories" }
  ];
  var DRAFT_KEY = "giveFirstDraft.v1";

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmtHours(n) {
    var r = Math.round(n * 100) / 100;
    return r.toLocaleString("en-US", { maximumFractionDigits: 2 });
  }
  function plural(n, one, many) { return n === 1 ? one : many; }
  function hrs(n) { return fmtHours(n) + " " + plural(n, "hour", "hours"); }
  function listJoin(arr) {
    if (arr.length <= 1) return arr.join("");
    if (arr.length === 2) return arr[0] + " and " + arr[1];
    return arr.slice(0, -1).join(", ") + ", and " + arr[arr.length - 1];
  }

  /* Parse an hours string. Returns {ok, value} or {ok:false, msg}. */
  function parseHours(raw, opts) {
    opts = opts || {};
    var s = String(raw).trim();
    if (s === "") return { ok: false, empty: true, msg: opts.label ? "Enter " + opts.label + "." : "Enter a number of hours." };
    if (/^-/.test(s)) return { ok: false, msg: "Hours can't be negative." };
    if (!/^\d+(\.\d+)?$|^\.\d+$/.test(s)) return { ok: false, msg: "Enter hours as a number, for example 42 or 47.5." };
    var v = parseFloat(s);
    if (!isFinite(v)) return { ok: false, msg: "Enter hours as a number, for example 42 or 47.5." };
    if (opts.positive && v <= 0) return { ok: false, msg: "Hours must be more than 0." };
    if (v > MAX_HOURS) return { ok: false, msg: "That's more than " + MAX_HOURS.toLocaleString("en-US") + " hours. Check the number and try again." };
    return { ok: true, value: v };
  }

  function eligible(hours) { return SHOPS.filter(function (s) { return hours >= MIN_HOURS && hours >= s.hours; }); }

  /* ---------- Mobile navigation ---------- */
  var navToggle = $(".nav-toggle");
  var nav = $("#site-nav");
  function setNav(open, returnFocus) {
    navToggle.setAttribute("aria-expanded", String(open));
    nav.classList.toggle("is-open", open);
    $(".nav-toggle-label", navToggle).textContent = open ? "Close" : "Menu";
    if (!open && returnFocus) navToggle.focus();
  }
  navToggle.addEventListener("click", function () {
    var open = navToggle.getAttribute("aria-expanded") !== "true";
    setNav(open);
    if (open) { var first = $("a", nav); if (first) first.focus(); }
  });
  nav.addEventListener("click", function (e) { if (e.target.closest("a")) setNav(false); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && nav.classList.contains("is-open")) setNav(false, true);
  });
  document.addEventListener("click", function (e) {
    if (nav.classList.contains("is-open") && !e.target.closest(".site-header")) setNav(false);
  });
  window.matchMedia("(min-width: 1024px)").addEventListener("change", function (mq) { if (mq.matches) setNav(false); });

  /* ---------- Shop selection (shared state) ---------- */
  var selected = new Set();

  function renderDeals() {
    $("#deal-grid").innerHTML = SHOPS.map(function (s) {
      return '<li class="deal" data-shop="' + s.id + '">' +
        '<label class="deal-label" for="deal-' + s.id + '">' +
          '<span class="deal-name">' + esc(s.name) + '</span>' +
          '<span class="deal-hours"><b>' + s.hours + '</b><span>service hours<br>required</span></span>' +
          '<span class="deal-off">' + esc(s.discount) + '</span>' +
          '<span class="deal-details">' + esc(s.details) + '</span>' +
          '<span class="deal-select"><input class="box" type="checkbox" id="deal-' + s.id + '" data-shop="' + s.id + '"' +
            ' aria-describedby="deal-' + s.id + '-desc"><span class="deal-select-text">Request access</span></span>' +
          '<span class="visually-hidden" id="deal-' + s.id + '-desc">' + s.hours + ' hours required, ' + esc(s.discount) + ', ' + esc(s.details) + '</span>' +
        '</label></li>';
    }).join("");

    $("#shop-picks").innerHTML = SHOPS.map(function (s) {
      return '<li class="shop-pick" data-shop="' + s.id + '">' +
        '<label for="pick-' + s.id + '">' +
          '<input class="box" type="checkbox" id="pick-' + s.id + '" name="shops" value="' + s.id + '" data-shop="' + s.id + '" aria-describedby="pick-' + s.id + '-meta pick-' + s.id + '-status">' +
          '<span class="shop-pick-name">' + esc(s.name) + '</span>' +
          '<span class="shop-pick-meta" id="pick-' + s.id + '-meta">' + esc(s.discount) + ' · ' + esc(s.details) + '</span>' +
          '<span class="shop-pick-req">' + s.hours + '<small>hours required</small></span>' +
        '</label>' +
        '<span class="shop-pick-status" id="pick-' + s.id + '-status"></span>' +
      '</li>';
    }).join("");

    document.addEventListener("change", function (e) {
      var t = e.target;
      if (t.matches && t.matches("input[data-shop]")) {
        if (t.checked) selected.add(t.dataset.shop); else selected.delete(t.dataset.shop);
        syncSelection();
        if (t.id.indexOf("pick-") === 0) clearError("shops");
      }
    });
  }

  function syncSelection() {
    $$("input[data-shop]").forEach(function (cb) { cb.checked = selected.has(cb.dataset.shop); });
    $$(".deal").forEach(function (li) {
      var on = selected.has(li.dataset.shop);
      li.classList.toggle("is-selected", on);
      $(".deal-select-text", li).textContent = on ? "Selected" : "Request access";
    });
    var chosen = SHOPS.filter(function (s) { return selected.has(s.id); });
    var bar = $("#selection-bar");
    var text = $("#selection-text");
    bar.classList.toggle("has-selection", chosen.length > 0);
    if (!chosen.length) {
      text.textContent = "No shops selected yet.";
    } else {
      var maxReq = Math.max.apply(null, chosen.map(function (s) { return s.hours; }));
      text.innerHTML = "<strong>" + chosen.length + " " + plural(chosen.length, "shop", "shops") + " selected:</strong> " +
        esc(listJoin(chosen.map(function (s) { return s.name; }))) +
        ". You would need at least <strong>" + maxReq + " verified hours</strong> to qualify for " + plural(chosen.length, "it", "all of them") + ".";
    }
    updateTally();
  }

  /* ---------- Hours calculator ---------- */
  var calcInput = $("#calc-hours");
  var calcError = $("#calc-error");

  function renderCalc(hours) {
    var summary = $("#calc-summary");
    var list = $("#calc-list");
    if (hours === null) {
      summary.textContent = "Enter your hours to see an estimate.";
      list.innerHTML = rowsHtml(null);
      return;
    }
    var ok = eligible(hours);
    if (!ok.length) {
      var need = MIN_HOURS - hours;
      summary.innerHTML = "With <strong>" + hrs(hours) + "</strong>, no shops meet the threshold yet. You need <strong>" + hrs(need) + "</strong> more to reach the 40-hour minimum.";
    } else if (ok.length === SHOPS.length) {
      summary.innerHTML = "With <strong>" + hrs(hours) + "</strong>, all five shops meet the threshold, pending verification.";
    } else {
      summary.innerHTML = "With <strong>" + hrs(hours) + "</strong>, " + ok.length + " of 5 shops " + plural(ok.length, "meets", "meet") + " the threshold: " +
        esc(listJoin(ok.map(function (s) { return s.name; }))) + ". Pending verification.";
    }
    list.innerHTML = rowsHtml(hours);
  }
  function rowsHtml(hours) {
    return SHOPS.map(function (s) {
      var meets = hours !== null && hours >= s.hours;
      var status = hours === null ? "Locked" : meets ? "Meets requirement" : "Locked · " + fmtHours(s.hours - hours) + " more " + plural(s.hours - hours, "hour", "hours");
      return '<li class="calc-row ' + (meets ? "meets" : "locked") + '">' +
        '<span class="calc-shop">' + esc(s.name) + '</span>' +
        '<span class="calc-req">' + s.hours + ' hours required · ' + esc(s.discount) + '</span>' +
        '<span class="calc-status">' + status + '</span></li>';
    }).join("");
  }
  function runCalc(showEmptyError) {
    var res = parseHours(calcInput.value);
    if (res.ok) {
      calcError.hidden = true; calcError.textContent = "";
      calcInput.removeAttribute("aria-invalid");
      renderCalc(res.value);
    } else {
      if (res.empty && !showEmptyError) {
        calcError.hidden = true; calcInput.removeAttribute("aria-invalid");
      } else {
        calcError.textContent = res.msg; calcError.hidden = false;
        calcInput.setAttribute("aria-invalid", "true");
      }
      renderCalc(null);
      if (!res.empty || showEmptyError) $("#calc-summary").textContent = "Enter a valid number of hours to see an estimate.";
    }
  }
  var calcTimer;
  calcInput.addEventListener("input", function () {
    clearTimeout(calcTimer);
    calcTimer = setTimeout(function () { runCalc(false); }, 250);
  });
  $("#calc-form").addEventListener("submit", function (e) { e.preventDefault(); clearTimeout(calcTimer); runCalc(true); });
  $("#calc-use-total").addEventListener("click", function () {
    calcInput.value = fmtHours(totalHours()).replace(/,/g, "");
    runCalc(true);
    calcInput.focus();
  });

  /* ---------- Service entries ---------- */
  var entriesEl = $("#entries");
  var uid = 0;
  var ENTRY_FIELDS = ["org", "activity", "start", "end", "hours", "duties", "impact", "vname", "vrole", "vcontact"];

  function entryHtml(id) {
    var p = "e" + id + "-";
    function field(key, label, input, hint, extraCls) {
      var describedBy = (hint ? p + key + "-hint " : "") + p + key + "-error";
      return '<div class="field ' + (extraCls || "") + '">' +
        '<label class="label" for="' + p + key + '">' + label + '</label>' +
        input.replace("%ATTRS%", 'id="' + p + key + '" name="' + p + key + '" data-key="' + key + '" aria-describedby="' + describedBy + '"') +
        (hint ? '<p class="hint" id="' + p + key + '-hint">' + hint + '</p>' : "") +
        '<p class="field-error" id="' + p + key + '-error" hidden></p></div>';
    }
    var today = new Date();
    var max = today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") + "-" + String(today.getDate()).padStart(2, "0");
    return '' +
      '<div class="entry-head">' +
        '<h4 class="entry-title"><span class="entry-label" id="' + p + 'title">Service Entry 1</span><span class="entry-hours-chip" hidden></span></h4>' +
        '<button type="button" class="entry-remove">Remove entry</button>' +
      '</div>' +
      '<div class="entry-body">' +
        '<div class="entry-row entry-row-2">' +
          field("org", "Organization or community initiative", '<input class="input" type="text" %ATTRS%>', "For example, Eastside Food Pantry") +
          field("activity", "Service activity", '<input class="input" type="text" %ATTRS%>', "For example, Saturday sorting shift") +
        '</div>' +
        '<div class="entry-row entry-row-3">' +
          field("start", "Service date", '<input class="input" type="date" max="' + max + '" %ATTRS%>') +
          field("end", 'End date <span class="optional">Optional</span>', '<input class="input" type="date" max="' + max + '" %ATTRS%>', "Only for a date range") +
          field("hours", "Hours completed", '<input class="input" type="text" inputmode="decimal" autocomplete="off" %ATTRS%>', "For example, 6 or 2.5") +
        '</div>' +
        field("duties", "Description of responsibilities", '<textarea class="textarea" rows="3" %ATTRS%></textarea>', "What did you do during this service?") +
        field("impact", "How the work helped the community", '<textarea class="textarea" rows="3" %ATTRS%></textarea>', "Who benefited, and how?") +
        '<fieldset class="verifier">' +
          '<legend class="verifier-legend">Verifier for Service Entry 1</legend>' +
          '<p>Someone who supervised this activity or can confirm these hours.</p>' +
          '<div class="entry-row">' +
            field("vname", "Verifier name", '<input class="input" type="text" autocomplete="off" %ATTRS%>') +
            field("vrole", "Verifier role", '<input class="input" type="text" autocomplete="off" %ATTRS%>', "For example, volunteer coordinator or teacher") +
            field("vcontact", "Verifier email or phone number", '<input class="input" type="text" autocomplete="off" %ATTRS%>', null, "field-full") +
          '</div>' +
        '</fieldset>' +
      '</div>';
  }

  function addEntry(values, focus) {
    uid += 1;
    var fs = document.createElement("fieldset");
    fs.className = "entry";
    fs.setAttribute("aria-labelledby", "e" + uid + "-title");
    fs.dataset.uid = String(uid);
    fs.innerHTML = entryHtml(uid);
    entriesEl.appendChild(fs);
    if (values) {
      ENTRY_FIELDS.forEach(function (k) { var el = $('[data-key="' + k + '"]', fs); if (el && values[k] != null) el.value = values[k]; });
    }
    renumber();
    if (focus) {
      $('[data-key="org"]', fs).focus();
      announce("Service Entry " + entryList().length + " added.");
    }
    return fs;
  }
  function entryList() { return $$(".entry", entriesEl); }

  function renumber() {
    var list = entryList();
    list.forEach(function (fs, i) {
      var n = i + 1;
      $(".entry-label", fs).textContent = "Service Entry " + n;
      $(".verifier-legend", fs).textContent = "Verifier for Service Entry " + n;
      var rm = $(".entry-remove", fs);
      rm.setAttribute("aria-label", "Remove Service Entry " + n);
      rm.hidden = list.length === 1;
    });
    updateTally();
  }

  entriesEl.addEventListener("click", function (e) {
    var btn = e.target.closest(".entry-remove");
    if (!btn) return;
    var fs = btn.closest(".entry");
    var list = entryList();
    var idx = list.indexOf(fs);
    var hasContent = ENTRY_FIELDS.some(function (k) { var el = $('[data-key="' + k + '"]', fs); return el && el.value.trim() !== ""; });
    var n = idx + 1;
    if (hasContent && !window.confirm("Remove Service Entry " + n + "? The information in this entry will be cleared.")) return;
    fs.remove();
    renumber();
    var remaining = entryList();
    var target = remaining[Math.min(idx, remaining.length - 1)];
    var nextFocus = idx < remaining.length ? $(".entry-remove", target) : $("#add-entry");
    if (nextFocus && nextFocus.hidden) nextFocus = $("#add-entry");
    nextFocus.focus();
    announce("Service Entry " + n + " removed. " + remaining.length + " " + plural(remaining.length, "entry", "entries") + " remaining. Total hours: " + fmtHours(totalHours()) + ".");
  });

  entriesEl.addEventListener("input", function (e) {
    var t = e.target;
    if (t.dataset && t.dataset.key === "hours") updateTally();
    if (t.getAttribute("aria-invalid") === "true") validateField(t);
  });
  entriesEl.addEventListener("change", function (e) {
    var t = e.target;
    if (t.dataset && (t.dataset.key === "hours" || t.dataset.key === "start" || t.dataset.key === "end")) validateField(t);
  });

  $("#add-entry").addEventListener("click", function () { addEntry(null, true); });

  function announce(msg) {
    var s = $("#entries-status");
    s.textContent = "";
    setTimeout(function () { s.textContent = msg; }, 50);
  }

  function totalHours() {
    return entryList().reduce(function (sum, fs) {
      var r = parseHours($('[data-key="hours"]', fs).value, { positive: true });
      return sum + (r.ok ? r.value : 0);
    }, 0);
  }

  /* ---------- Tally / shop status ---------- */
  function updateTally() {
    var total = totalHours();
    var list = entryList();
    $("#tally-hours").textContent = fmtHours(total);
    $("#tally-entries").textContent = list.length + " service " + plural(list.length, "entry", "entries");
    $("#tally-meter-fill").style.width = Math.min(100, (total / 60) * 100) + "%";
    $("#tally-min").textContent = total >= MIN_HOURS
      ? "Entered total meets the 40-hour minimum. Verification still required."
      : fmtHours(MIN_HOURS - total) + " more " + plural(MIN_HOURS - total, "hour", "hours") + " to reach the 40-hour minimum.";

    list.forEach(function (fs) {
      var chip = $(".entry-hours-chip", fs);
      var r = parseHours($('[data-key="hours"]', fs).value, { positive: true });
      chip.hidden = !r.ok;
      chip.textContent = r.ok ? hrs(r.value) : "";
    });

    var chosen = SHOPS.filter(function (s) { return selected.has(s.id); });
    $("#tally-shops").innerHTML = chosen.length ? chosen.map(function (s) {
      var short = total < s.hours;
      return '<li class="' + (short ? "short" : "") + '"><span>' + esc(s.name) + '</span><span>' +
        (short ? fmtHours(s.hours - total) + " more needed" : s.hours + " hrs · met") + "</span></li>";
    }).join("") : '<li class="muted">None yet</li>';

    SHOPS.forEach(function (s) {
      var el = $("#pick-" + s.id + "-status");
      if (!el) return;
      var short = total < s.hours;
      el.className = "shop-pick-status " + (short ? "short" : "ok");
      el.textContent = short
        ? "Your entered total is " + fmtHours(s.hours - total) + " " + plural(s.hours - total, "hour", "hours") + " short of this requirement."
        : "Your entered total meets this requirement, pending verification.";
    });

    $("#calc-use-total").hidden = total <= 0;
  }

  /* ---------- Validation ---------- */
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  function isPhone(v) { var d = v.replace(/\D/g, ""); return /^[+\d\s().\-x]+$/i.test(v) && d.length >= 7 && d.length <= 15; }

  function entryNumberOf(el) { var fs = el.closest(".entry"); return fs ? entryList().indexOf(fs) + 1 : 0; }

  function fieldMessage(el) {
    var v = el.value.trim();
    var key = el.dataset.key || el.id;
    switch (key) {
      case "p-name": return v ? "" : "Enter your full name.";
      case "p-email": return !v ? "Enter your email address." : EMAIL_RE.test(v) ? "" : "Enter an email address like name@example.com.";
      case "org": return v ? "" : "Enter the organization or community initiative.";
      case "activity": return v ? "" : "Enter the service activity.";
      case "start": {
        if (!v) return "Enter the service date.";
        if (el.validity && el.validity.badInput) return "Enter a valid date.";
        if (el.max && v > el.max) return "The service date can't be in the future.";
        return "";
      }
      case "end": {
        if (!v) return "";
        if (el.max && v > el.max) return "The end date can't be in the future.";
        var start = $('[data-key="start"]', el.closest(".entry")).value;
        if (start && v < start) return "The end date must be on or after the start date.";
        return "";
      }
      case "hours": { var r = parseHours(v, { positive: true, label: "the hours completed" }); return r.ok ? "" : r.msg; }
      case "duties": return v ? "" : "Describe your responsibilities.";
      case "impact": return v ? "" : "Describe how the work helped the community.";
      case "vname": return v ? "" : "Enter the verifier's name.";
      case "vrole": return v ? "" : "Enter the verifier's role.";
      case "vcontact": return !v ? "Enter the verifier's email or phone number." : (EMAIL_RE.test(v) || isPhone(v)) ? "" : "Enter a valid email address or a phone number with at least 7 digits.";
      default: return "";
    }
  }

  function setError(el, msg) {
    var err = document.getElementById(el.id + "-error");
    if (msg) { el.setAttribute("aria-invalid", "true"); if (err) { err.textContent = msg; err.hidden = false; } }
    else { el.removeAttribute("aria-invalid"); if (err) { err.textContent = ""; err.hidden = true; } }
  }
  function validateField(el) { var m = fieldMessage(el); setError(el, m); return m; }
  function clearError(name) {
    if (name === "shops") { var e = $("#shops-error"); e.hidden = true; e.textContent = ""; }
  }

  $("#p-name").addEventListener("input", function () { if (this.getAttribute("aria-invalid")) validateField(this); });
  $("#p-email").addEventListener("input", function () { if (this.getAttribute("aria-invalid")) validateField(this); });
  ["c-accurate", "c-consent"].forEach(function (id) {
    $("#" + id).addEventListener("change", function () { if (this.checked) { this.removeAttribute("aria-invalid"); var e = $("#" + id + "-error"); e.hidden = true; } });
  });
  // Error messages for the checkboxes are linked for screen readers.
  $("#c-accurate").setAttribute("aria-describedby", "c-accurate-error");
  $("#c-consent").setAttribute("aria-describedby", "c-consent-error");

  function validateAll() {
    var errors = [];
    function check(el, prefix) {
      var m = validateField(el);
      if (m) errors.push({ id: el.id, msg: (prefix ? prefix + ": " : "") + m });
    }
    check($("#p-name")); check($("#p-email"));
    entryList().forEach(function (fs, i) {
      ENTRY_FIELDS.forEach(function (k) { check($('[data-key="' + k + '"]', fs), "Service Entry " + (i + 1)); });
    });
    [["c-accurate", "Confirm that your application is accurate."], ["c-consent", "Confirm that your verifiers know their contact information is being shared."]].forEach(function (pair) {
      var el = $("#" + pair[0]); var err = $("#" + pair[0] + "-error");
      if (!el.checked) { el.setAttribute("aria-invalid", "true"); err.textContent = pair[1]; err.hidden = false; errors.push({ id: pair[0], msg: pair[1] }); }
      else { el.removeAttribute("aria-invalid"); err.hidden = true; }
    });
    var shopErr = $("#shops-error");
    if (!selected.size) {
      shopErr.textContent = "Choose at least one shop to request access to."; shopErr.hidden = false;
      errors.push({ id: "pick-" + SHOPS[0].id, msg: "Choose at least one shop." });
    } else { shopErr.hidden = true; }
    return errors;
  }

  function showErrorSummary(errors) {
    var box = $("#error-summary");
    if (!errors.length) { box.hidden = true; return; }
    $("#error-list").innerHTML = errors.map(function (e) {
      return '<li><a href="#' + e.id + '" data-target="' + e.id + '">' + esc(e.msg) + "</a></li>";
    }).join("");
    box.hidden = false;
    box.focus();
  }
  $("#error-list").addEventListener("click", function (e) {
    var a = e.target.closest("a[data-target]");
    if (!a) return;
    e.preventDefault();
    var el = document.getElementById(a.dataset.target);
    if (el) { el.scrollIntoView({ block: "center", behavior: reduceMotion() ? "auto" : "smooth" }); el.focus({ preventScroll: true }); }
  });
  function reduceMotion() { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; }

  /* ---------- Collect / review / export ---------- */
  function collect() {
    return {
      name: $("#p-name").value.trim(),
      email: $("#p-email").value.trim(),
      group: $("#p-group").value.trim(),
      entries: entryList().map(function (fs) {
        var o = {}; ENTRY_FIELDS.forEach(function (k) { o[k] = $('[data-key="' + k + '"]', fs).value.trim(); }); return o;
      }),
      accurate: $("#c-accurate").checked,
      consent: $("#c-consent").checked,
      shops: SHOPS.filter(function (s) { return selected.has(s.id); }).map(function (s) { return s.id; })
    };
  }
  function fmtDate(iso) {
    if (!iso) return "";
    var p = iso.split("-");
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  }
  function dateRange(e) { return e.end && e.end !== e.start ? fmtDate(e.start) + " – " + fmtDate(e.end) : fmtDate(e.start); }

  function renderReview(data) {
    var total = totalHours();
    var dl = function (rows) {
      return '<dl class="review-dl">' + rows.map(function (r) { return "<dt>" + esc(r[0]) + "</dt><dd>" + esc(r[1] || "—") + "</dd>"; }).join("") + "</dl>";
    };
    var shops = SHOPS.filter(function (s) { return data.shops.indexOf(s.id) !== -1; });
    var html = "";
    html += '<div class="review-section"><h4>Participant</h4>' + dl([["Full name", data.name], ["Email address", data.email], ["School or community group", data.group || "Not provided"]]) + "</div>";
    html += '<div class="review-section"><h4>Service entries</h4>';
    data.entries.forEach(function (e, i) {
      html += '<div class="review-entry"><h5>Service Entry ' + (i + 1) + " · " + esc(hrs(parseFloat(e.hours))) + "</h5>" + dl([
        ["Organization or initiative", e.org], ["Service activity", e.activity], ["Date", dateRange(e)], ["Hours completed", fmtHours(parseFloat(e.hours))],
        ["Responsibilities", e.duties], ["Community benefit", e.impact],
        ["Verifier", e.vname + ", " + e.vrole], ["Verifier contact", e.vcontact]
      ]) + "</div>";
    });
    html += '<p class="review-total">Total hours entered: ' + fmtHours(total) + "</p>";
    html += '<p class="hint">Self-reported. Hours count only after each verifier confirms them.</p></div>';
    html += '<div class="review-section"><h4>Shop selections</h4>' + dl(shops.map(function (s) {
      var status = total >= s.hours ? "Entered total meets requirement, pending verification" : "Entered total is " + fmtHours(s.hours - total) + " hours short";
      return [s.name, s.hours + " hours required · " + s.discount + " · " + status];
    })) + "</div>";
    html += '<div class="review-section"><h4>Confirmations</h4>' + dl([
      ["Accuracy", "Participant confirms the information is accurate and complete."],
      ["Verifier consent", "Participant confirms each verifier knows their contact information is being shared."]
    ]) + "</div>";
    $("#review-body").innerHTML = html;
  }

  function toText(data) {
    var total = totalHours();
    var L = [];
    var line = "----------------------------------------";
    L.push("GIVE FIRST — SERVICE APPLICATION");
    L.push("Give time. Unlock Black Friday.");
    L.push("");
    L.push("STATUS: NOT SUBMITTED. Built locally on " + new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) + ".");
    L.push("Hours are self-reported until verified. Nothing has been sent to verifiers.");
    L.push("School project concept: retailers and offers are fictional examples.");
    L.push(""); L.push(line); L.push("PARTICIPANT"); L.push(line);
    L.push("Full name: " + data.name);
    L.push("Email address: " + data.email);
    L.push("School or community group: " + (data.group || "Not provided"));
    data.entries.forEach(function (e, i) {
      L.push(""); L.push(line); L.push("SERVICE ENTRY " + (i + 1)); L.push(line);
      L.push("Organization or community initiative: " + e.org);
      L.push("Service activity: " + e.activity);
      L.push("Service date: " + dateRange(e));
      L.push("Hours completed: " + fmtHours(parseFloat(e.hours)));
      L.push("Description of responsibilities: " + e.duties);
      L.push("How the work helped the community: " + e.impact);
      L.push("Verifier name: " + e.vname);
      L.push("Verifier role: " + e.vrole);
      L.push("Verifier email or phone: " + e.vcontact);
    });
    L.push(""); L.push(line);
    L.push("TOTAL HOURS ENTERED: " + fmtHours(total));
    L.push(line); L.push(""); L.push("SHOP SELECTIONS");
    SHOPS.filter(function (s) { return data.shops.indexOf(s.id) !== -1; }).forEach(function (s) {
      L.push("- " + s.name + " — " + s.hours + " hours required — " + s.discount + " — " +
        (total >= s.hours ? "entered total meets requirement (pending verification)" : "entered total is " + fmtHours(s.hours - total) + " hours short"));
    });
    L.push(""); L.push("CONFIRMATIONS");
    L.push("[x] The information in this application is accurate and complete to the best of my knowledge.");
    L.push("[x] Each verifier listed knows their contact information is being shared to verify my service.");
    return L.join("\r\n");
  }

  var lastReviewed = null;
  $("#apply-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var errors = validateAll();
    showErrorSummary(errors);
    if (errors.length) { $("#review").hidden = true; return; }
    lastReviewed = collect();
    renderReview(lastReviewed);
    var review = $("#review");
    review.hidden = false;
    review.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" });
    review.focus({ preventScroll: true });
  });
  // Any edit after reviewing hides the (now stale) review.
  $("#apply-form").addEventListener("input", function () { if (!$("#review").hidden) { $("#review").hidden = true; } });
  $("#apply-form").addEventListener("change", function () { if (!$("#review").hidden) { $("#review").hidden = true; } });

  $("#print-app").addEventListener("click", function () {
    document.body.classList.add("print-review");
    window.print();
  });
  window.addEventListener("afterprint", function () { document.body.classList.remove("print-review"); });

  $("#download-app").addEventListener("click", function () {
    if (!lastReviewed) return;
    var blob = new Blob(["﻿" + toText(lastReviewed)], { type: "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = "give-first-application.txt";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  });
  $("#edit-app").addEventListener("click", function () {
    $("#review").hidden = true;
    $("#p-name").focus();
  });

  /* ---------- Clear ---------- */
  function resetForm() {
    $("#apply-form").reset();
    entriesEl.innerHTML = "";
    selected.clear();
    addEntry();
    syncSelection();
    $$("[aria-invalid]", $("#apply-form")).forEach(function (el) { el.removeAttribute("aria-invalid"); });
    $$(".field-error", $("#apply-form")).forEach(function (el) { el.hidden = true; });
    $("#error-summary").hidden = true;
    $("#review").hidden = true;
  }
  $("#clear-form").addEventListener("click", function () {
    if (!window.confirm("Clear everything in this application? A draft saved on this device is not affected.")) return;
    resetForm();
    $("#save-status").textContent = "Form cleared.";
    $("#p-name").focus();
  });

  /* ---------- Explicit draft save ---------- */
  function storage() { try { var t = "__gf"; localStorage.setItem(t, t); localStorage.removeItem(t); return localStorage; } catch (e) { return null; } }
  var store = storage();

  $("#save-draft").addEventListener("click", function () {
    var status = $("#save-status");
    if (!store) { status.textContent = "This browser doesn't allow saving on this device. Download or print instead."; return; }
    var data = collect();
    data.savedAt = new Date().toISOString();
    try {
      store.setItem(DRAFT_KEY, JSON.stringify(data));
      status.innerHTML = "Draft saved on this device only (" + new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) + "). It has not been submitted. " +
        '<button type="button" class="link-btn" id="delete-draft">Delete saved draft</button>';
    } catch (e) { status.textContent = "The draft couldn't be saved. Download or print instead."; }
  });
  document.addEventListener("click", function (e) {
    if (e.target && e.target.id === "delete-draft") {
      if (store) store.removeItem(DRAFT_KEY);
      $("#save-status").textContent = "Saved draft deleted from this device.";
      $("#save-draft").focus();
    }
  });

  function applyDraft(d) {
    resetForm();
    $("#p-name").value = d.name || "";
    $("#p-email").value = d.email || "";
    $("#p-group").value = d.group || "";
    entriesEl.innerHTML = "";
    (d.entries && d.entries.length ? d.entries : [null]).forEach(function (en) { addEntry(en); });
    $("#c-accurate").checked = !!d.accurate;
    $("#c-consent").checked = !!d.consent;
    (d.shops || []).forEach(function (id) { if (SHOPS.some(function (s) { return s.id === id; })) selected.add(id); });
    syncSelection();
  }

  function checkDraft() {
    if (!store) return;
    var raw = store.getItem(DRAFT_KEY);
    if (!raw) return;
    var d;
    try { d = JSON.parse(raw); } catch (e) { return; }
    var when = d.savedAt ? new Date(d.savedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "earlier";
    $("#draft-notice-text").textContent = "You have a draft application saved on this device from " + when + ". It has not been submitted.";
    var notice = $("#draft-notice");
    notice.hidden = false;
    $("#draft-restore").onclick = function () {
      applyDraft(d); notice.hidden = true;
      $("#save-status").innerHTML = 'Draft restored. <button type="button" class="link-btn" id="delete-draft">Delete saved draft</button>';
      $("#p-name").focus();
    };
    $("#draft-dismiss").onclick = function () { notice.hidden = true; };
  }

  /* ---------- Word application download (only if the file is present) ---------- */
  function checkDocx() {
    var wrap = $("#docx-download");
    var a = $("a", wrap);
    if (location.protocol === "file:") return; // can't confirm the file exists; keep hidden rather than risk a broken link
    fetch(a.getAttribute("href"), { method: "HEAD", cache: "no-store" }).then(function (r) {
      if (r.ok) wrap.hidden = false;
    }).catch(function () {});
  }

  /* ---------- Init ---------- */
  renderDeals();
  addEntry();
  syncSelection();
  renderCalc(null);
  checkDraft();
  checkDocx();
})();
