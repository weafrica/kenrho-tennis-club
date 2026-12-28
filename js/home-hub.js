// KenRho Park home hub: player card, banners, tiles and widgets. Nothing here changes any data.
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var h = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  if (!$("hub")) return;

  // ---- season progress (the season is the calendar year)
  var now = new Date(), y = now.getFullYear(), pct = Math.round((now - new Date(y, 0, 1)) / (new Date(y + 1, 0, 1) - new Date(y, 0, 1)) * 100);
  $("hw-season-t").textContent = "Season " + y; $("hw-season-p").textContent = pct + "%";
  setTimeout(function () { $("hw-xp").style.width = pct + "%"; }, 200);

  // ---- are the courts open (South African time, 6am to 6pm every day)
  try {
    var parts = new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", hour: "numeric", hour12: false, weekday: "short" }).formatToParts(now), hr = (+parts.filter(function (p) { return p.type === "hour"; })[0].value) % 24, wd = parts.filter(function (p) { return p.type === "weekday"; })[0].value, open = hr >= 6 && hr < 18, weekend = /^(Sat|Sun)/.test(wd);
    $("hw-open").className = "hw-open" + (open ? "" : " closed");
    $("hw-open-big").textContent = open ? "Courts open" : "Courts closed";
    $("hw-open-sub").textContent = open ? "Open until 6pm today" : (hr < 6 ? "Opens at 6am" : "Opens again at 6am");
    $("hw-social").textContent = weekend ? "Social tennis today from 7:30am, all levels welcome." : "Social tennis every Saturday and Sunday from 7:30am.";
  } catch (e) {}

  // ---- banners: dots, swiping, gentle auto-advance
  var track = $("hb-track"), dots = $("hb-dots"), timer = null, idx = 0;
  var slides = function () { return Array.prototype.filter.call(track.children, function (el) { return el.offsetParent !== null; }); };
  var buildDots = function () {
    var s = slides(); dots.innerHTML = s.map(function (_, i) { return '<button type="button" aria-label="Banner ' + (i + 1) + '"' + (i === idx ? ' class="on"' : "") + ' data-i="' + i + '"></button>'; }).join("");
    dots.style.display = s.length > 1 ? "" : "none";
  };
  var go = function (i) { var s = slides(); if (!s.length) return; idx = (i + s.length) % s.length; track.scrollTo({ left: s[idx].offsetLeft - track.offsetLeft, behavior: "smooth" }); mark(); };
  var mark = function () { Array.prototype.forEach.call(dots.children, function (d, i) { d.className = i === idx ? "on" : ""; }); };
  dots.addEventListener("click", function (e) { var b = e.target.closest("button[data-i]"); if (b) { go(+b.dataset.i); restart(); } });
  track.addEventListener("scroll", function () { var s = slides(), w = track.clientWidth || 1; var i = Math.round(track.scrollLeft / (s[0] ? s[0].offsetWidth + 12 : w)); if (i !== idx && i >= 0 && i < s.length) { idx = i; mark(); } }, { passive: true });
  var restart = function () { clearInterval(timer); if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return; timer = setInterval(function () { go(idx + 1); }, 6000); };
  ["touchstart", "mouseenter", "focusin"].forEach(function (ev) { track.addEventListener(ev, function () { clearInterval(timer); }, { passive: true }); });
  ["touchend", "mouseleave", "focusout"].forEach(function (ev) { track.addEventListener(ev, restart, { passive: true }); });
  buildDots(); restart(); setTimeout(buildDots, 900); setTimeout(buildDots, 2500);

  // ---- who is here: player card, Me tab, membership tile
  if (window.KR && window.KR.currentProfile) window.KR.currentProfile().then(function (r) {
    var p = r && r.profile; if (!r || !r.session) return;
    var name = (p && (p.full_name || p.email)) || (r.session.user && r.session.user.email) || "Player", first = String(name).split(/[ @]/)[0];
    var status = p && p.status === "approved" ? "member" : p && p.status === "rejected" ? "guest" : "wait";
    $("hp-initial").textContent = first.charAt(0).toUpperCase(); $("hp-hello").textContent = "Welcome back"; $("hp-name").textContent = first;
    $("hp-chip").className = "hp-chip " + (status === "member" ? "" : status); $("hp-chip").textContent = status === "member" ? "★ Member" : status === "wait" ? "Awaiting approval" : "Guest";
    var b = $("hp-btn"); b.textContent = "My dashboard"; b.href = "dashboard.html";
    var me = $("tab-me"); if (me) me.href = "dashboard.html";
    var tm = $("tile-member"); if (tm && status === "member") { tm.href = "dashboard.html"; tm.querySelector("b").textContent = "My club"; tm.querySelector("small").textContent = "Membership & payments"; }
    if (r.session.user && r.session.user.user_metadata && r.session.user.user_metadata.avatar_url) { var im = document.createElement("img"); im.alt = ""; im.src = r.session.user.user_metadata.avatar_url; im.onload = function () { $("hp-avatar").innerHTML = ""; $("hp-avatar").appendChild(im); }; }
    setTimeout(buildDots, 300);
  }).catch(function () {});

  if (!window.sb) return;
  // ---- the league banner (only its picture is shown, never its details)
  window.sb.rpc("site_leagues").select("id,name,image_url,players_only,approval,status,created_at").eq("approval", "approved").in("status", ["open", "in_progress"]).not("image_url", "is", null).order("created_at", { ascending: false }).limit(1).then(function (r) {
    var l = r && r.data && r.data[0]; if (!l) return; var el = $("hb-leagues");
    el.className = "hb-slide hb-leagues hasimg"; el.href = "leagues.html";
    el.innerHTML = '<img src="' + h(l.image_url) + '" alt="' + (l.players_only ? "Tournament" : h(l.name)) + '" loading="lazy">';
    buildDots();
  }).catch(function () {});

  // ---- coming up: the next public events and fundraisers
  var today = new Date().toISOString().slice(0, 10);
  Promise.all([
    window.sb.from("club_events").select("title,starts_at").eq("is_public", true).gte("starts_at", new Date().toISOString()).order("starts_at").limit(3),
    window.sb.from("fundraisers").select("title,event_date").eq("is_active", true).eq("status", "active").gte("event_date", today).order("event_date").limit(3)
  ]).then(function (r) {
    var rows = (r[0].data || []).map(function (e) { return { t: e.title, d: new Date(e.starts_at), time: true }; }).concat((r[1].data || []).map(function (f) { return { t: f.title, d: new Date(f.event_date + "T09:00:00"), time: false }; }));
    rows.sort(function (a, b) { return a.d - b.d; }); rows = rows.slice(0, 3);
    $("hw-events").innerHTML = rows.length ? rows.map(function (e) { return '<li><div class="dt">' + e.d.getDate() + "<small>" + e.d.toLocaleDateString("en-ZA", { month: "short" }) + '</small></div><div class="tt">' + h(e.t) + "<small>" + e.d.toLocaleDateString("en-ZA", { weekday: "long" }) + (e.time ? " · " + e.d.toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" }) : "") + "</small></div></li>"; }).join("") : '<li><div class="tt">Nothing planned yet<small>Check the calendar for matches and social tennis</small></div></li>';
  }).catch(function () { $("hw-events").innerHTML = '<li><div class="tt">Open the calendar to see what is on</div></li>'; });
})();
