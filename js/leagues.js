// Leagues & tournaments — tennis scoring. Fun leagues: anyone signed in can start one. Official leagues: approved by the executive / an admin.
// Scores are games and sets (no football points). Players enter their own scores, the opponent confirms or disputes, the league admin can correct anything.
// Features adapted from the weafrica league builder: open entry with a closing date, automatic fixtures (round robin / double / knockout),
// player-entered results with opponent confirmation and auto-confirm after a deadline, disputes, walkover claims, admin correction, score photo proof.
(function () {
  "use strict";
  var sb = window.sb, $ = function (id) { return document.getElementById(id); };
  var h = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var toast = function (m, t) { if (window.KR && window.KR.toast) window.KR.toast(m, t); else alert(m); };
  var FORMATS = { single_round_robin: "Round robin (everyone plays everyone once)", double_round_robin: "Double round robin (home and away)", knockout: "Knockout (lose and you're out)", swiss: "Swiss (set number of rounds, paired by results)" };
  var SCORING = { fixed_games: "A set number of games (e.g. 13 games)", one_set: "One set (first to 6, tiebreak at 6–6)", pro_set: "Pro set (first to 8 or 9 games)", best_of_3: "Best of 3 sets" };
  var ME = { id: null, name: "", exec: false, admin: false }, TAB = "tour";
  var fmtD = function (d) { return d ? new Date(d).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" }) : ""; };
  var fmtDT = function (d) { return d ? new Date(d).toLocaleString("en-ZA", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""; };
  var isTennisSet = function (L) { return L.match_format !== "fixed_games"; };
  var scoringLine = function (L) { return L.match_format === "fixed_games" ? L.games_per_match + " games per match" + (L.games_per_match % 2 === 0 ? ", tiebreak to " + L.tiebreak_to + " if level" : "") : L.match_format === "one_set" ? "One set to " + L.games_to_win + ", tiebreak to " + L.tiebreak_to + " at " + L.games_to_win + "–" + L.games_to_win : L.match_format === "pro_set" ? "Pro set to " + L.games_to_win + " games, tiebreak to " + L.tiebreak_to + " at " + L.games_to_win + "–" + L.games_to_win : (decOf(L) === "none" ? "Two sets to " : "Best of 3 sets to ") + L.games_to_win + " games, tiebreak to " + L.tiebreak_to + (decOf(L) === "tiebreak" ? ", one set all: a tiebreak to " + L.tiebreak_to + " decides" : decOf(L) === "super_tiebreak" ? ", one set all: a super tiebreak to 10 decides" : decOf(L) === "none" ? ", one set all: decided on total games (a draw if level)" : ""); };

  // ------------------------------------------------------------ the tennis score rules (same as the database)
  function decOf(L) { return L.match_format !== "best_of_3" ? "third_set" : L.set_decider && L.set_decider !== "third_set" ? L.set_decider : L.final_set_match_tiebreak ? "super_tiebreak" : "third_set"; }
  function isTbDec(L) { var d = decOf(L); return L.match_format === "best_of_3" && (d === "tiebreak" || d === "super_tiebreak"); }
  function mtTo(L) { return decOf(L) === "super_tiebreak" ? 10 : L.tiebreak_to; }
  // ---- league images: shrink a photo in the browser, then store it in the public "league-images" folder (one sub-folder per league)
  function shrinkImage(file, maxSide) {
    return new Promise(function (res, rej) {
      if (!file || !/^image\//.test(file.type)) return rej(new Error("Please choose a picture (JPG, PNG or WebP)."));
      if (file.size > 20 * 1024 * 1024) return rej(new Error("That picture is too big. Choose one under 20 MB."));
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var sc = Math.min(1, maxSide / Math.max(img.width, img.height)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(img.width * sc)); c.height = Math.max(1, Math.round(img.height * sc));
        var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? res(b) : rej(new Error("Could not prepare that picture.")); }, "image/jpeg", 0.86);
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error("The browser could not read that picture.")); };
      img.src = url;
    });
  }
  function leagueImagePath(url) { var k = String(url || "").indexOf("/league-images/"); return k < 0 ? null : decodeURIComponent(String(url).slice(k + 15).split("?")[0]); }
  async function uploadLeagueImage(leagueId, file) {
    var blob = await shrinkImage(file, 1400), path = leagueId + "/banner-" + Date.now() + ".jpg";
    var up = await sb.storage.from("league-images").upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
    if (up.error) throw new Error(/row-level security|policy|not allowed|permission/i.test(up.error.message) ? "You do not have permission to change this league's picture." : up.error.message);
    return sb.storage.from("league-images").getPublicUrl(path).data.publicUrl;
  }
  function rankText(L, tennis) { if (L.rank_by === "ratio") return "Ranked by win ratio (matches won ÷ matches played), then matches won, head-to-head and game difference."; return "Ranked by points (" + (L.points_win || 0) + " for a win" + (L.points_loss ? ", " + L.points_loss + " for a loss" : "") + "), then head-to-head, game difference" + (tennis ? " and set difference" : "") + "."; }
  function tbOk(a, b, to) { var hi = Math.max(a, b), lo = Math.min(a, b); return a >= 0 && b >= 0 && hi >= to && ((hi === to && lo <= to - 2) || (hi > to && hi - lo === 2)); }
  function validate(L, sets) {
    if (!sets.length) return "Enter the score.";
    if (L.match_format === "fixed_games") {
      var s = sets[0], a = s.a, b = s.b; if (a == null || b == null || isNaN(a) || isNaN(b)) return "Enter both scores.";
      if (a + b !== L.games_per_match) return "This league plays " + L.games_per_match + " games, so the two scores must add up to " + L.games_per_match + ".";
      if (a === b && !tbOk(s.tba || 0, s.tbb || 0, L.tiebreak_to)) return "The games are level, so a tiebreak decides it: first to " + L.tiebreak_to + " points, winning by 2.";
      return null;
    }
    var G = L.games_to_win, need = L.match_format === "best_of_3" ? 2 : 1, maxs = L.match_format === "best_of_3" ? (decOf(L) === "none" ? 2 : 3) : 1, wa = 0, wb = 0;
    for (var i = 0; i < sets.length; i++) {
      var t = sets[i], n = i + 1; if (wa >= need || wb >= need) return "The match was already decided before set " + n + "."; if (n > maxs) return "Too many sets for this format.";
      if (t.a == null || t.b == null || isNaN(t.a) || isNaN(t.b)) return "Enter both scores for set " + n + ".";
      if (t.mt) { if (!(isTbDec(L) && n === 3 && wa === 1 && wb === 1)) return "A deciding tiebreak is only played when the match is one set all."; if (!tbOk(t.a, t.b, mtTo(L))) return "The deciding tiebreak is first to " + mtTo(L) + " points, winning by 2."; if (t.a > t.b) wa++; else wb++; continue; }
      if (isTbDec(L) && n === 3 && wa === 1 && wb === 1) return "This league decides a match that is one set all with a " + (decOf(L) === "super_tiebreak" ? "super tiebreak (first to 10)" : "tiebreak (first to " + L.tiebreak_to + ")") + ", not a third set.";
      var hi = Math.max(t.a, t.b), lo = Math.min(t.a, t.b);
      if ((hi === G && hi - lo >= 2) || (hi === G + 1 && lo === G - 1)) { /* ok */ }
      else if (hi === G + 1 && lo === G) { var w = t.a > t.b ? t.tba || 0 : t.tbb || 0, l2 = t.a > t.b ? t.tbb || 0 : t.tba || 0; if (!tbOk(w, l2, L.tiebreak_to)) return "Set " + n + " went to a tiebreak: first to " + L.tiebreak_to + " points, winning by 2. Enter the tiebreak points."; }
      else return "Set " + n + " is not a valid score (for example " + G + "–4, " + (G + 1) + "–" + (G - 1) + " or " + (G + 1) + "–" + G + " with a tiebreak).";
      if (t.a > t.b) wa++; else wb++;
    }
    if (wa < need && wb < need && !(decOf(L) === "none" && sets.length === 2 && wa === 1 && wb === 1)) return "The match is not finished: someone must win " + need + " set" + (need > 1 ? "s" : "") + ".";
    return null;
  }
  function isDev() { return (ME.email || "").toLowerCase() === "saulestoo@gmail.com"; }
  function scoresHidden(L) { return !!L.hide_scores && !isDev(); }
  function scoreText(L, m) {
    if (m.no_score) return m.a_games === m.b_games ? "Draw" : "Result only";
    if (scoresHidden(L)) return m.status === "walkover" ? "Walkover" : "Played";
    var S = m.sets || []; if (!S.length) return m.a_games != null ? m.a_games + "–" + m.b_games : "v";
    return S.map(function (s) { if (s.mt) return "[" + s.a + "–" + s.b + "]"; var tb = (s.a === s.b && (s.tba || s.tbb)) ? " (tb " + s.tba + "–" + s.tbb + ")" : ""; if (L.match_format !== "fixed_games" && Math.abs(s.a - s.b) === 1 && Math.max(s.a, s.b) === L.games_to_win + 1 && Math.min(s.a, s.b) === L.games_to_win) tb = (s.tba != null || s.tbb != null) ? "(" + Math.min(s.tba || 0, s.tbb || 0) + ")" : ""; return s.a + "–" + s.b + tb; }).join("  ");
  }

  // ------------------------------------------------------------ standings: games or sets, then tie-breaks. No football points.
  function matchWinner(L, m) { if (!m.b_id) return "a"; if (isTennisSet(L) && m.a_sets !== m.b_sets) return m.a_sets > m.b_sets ? "a" : "b"; var a = m.a_games, b = m.b_games; return a > b ? "a" : b > a ? "b" : null; }
  function standings(L, parts, matches) {
    var S = {}; parts.forEach(function (p) { S[p.id] = { p: p, wd: !!p.withdrawn, by: 0, pl: 0, w: 0, d: 0, l: 0, sw: 0, sl: 0, gw: 0, gl: 0 }; });
    var done = matches.filter(function (m) { return m.b_id && (m.status === "confirmed" || m.status === "walkover") && m.a_games != null; });
    done.forEach(function (m) {
      var A = S[m.a_id], B = S[m.b_id]; if (!A || !B) return; A.pl++; B.pl++; if (!m.no_score) { A.gw += m.a_games; A.gl += m.b_games; B.gw += m.b_games; B.gl += m.a_games; A.sw += m.a_sets; A.sl += m.b_sets; B.sw += m.b_sets; B.sl += m.a_sets; }
      var w = matchWinner(L, m); if (w === "a") { A.w++; B.l++; } else if (w === "b") { B.w++; A.l++; } else { A.d++; B.d++; }
    });
    if (L.format === "swiss") matches.forEach(function (m) { if (m.b_id || m.status !== "confirmed") return; var A = S[m.a_id]; if (!A) return; A.by++; A.pl++; A.w++; A.gw += m.a_games || 0; A.gl += m.b_games || 0; A.sw += m.a_sets || 0; A.sl += m.b_sets || 0; });
    var rows = Object.keys(S).map(function (k) { return S[k]; }), bySets = L.rank_by === "sets" && isTennisSet(L);
    var byPts = L.rank_by === "points"; rows.forEach(function (r) { r.pts = r.w * (L.points_win || 0) + r.d * (L.points_draw || 0) + r.l * (L.points_loss || 0); }); var byRatio = L.rank_by === "ratio"; rows.forEach(function (r) { r.ratio = r.pl ? r.w / r.pl : 0; }); var T = L._tie; var primary = function (r) { if (T && !byRatio && !byPts) return -(T[r.p.id] || {}).main_rank || 0; return byRatio ? Math.round(r.ratio * 1e6) + r.w : byPts ? r.pts : bySets ? r.sw : r.gw; };
    rows.sort(function (a, b) { return primary(b) - primary(a); });
    var out = [], i = 0;
    while (i < rows.length) {
      var j = i; while (j < rows.length && primary(rows[j]) === primary(rows[i])) j++;
      var grp = rows.slice(i, j);
      if (grp.length > 1) {
        var ids = grp.map(function (r) { return r.p.id; }), H = {}; ids.forEach(function (x) { H[x] = 0; });
        done.forEach(function (m) { if (H[m.a_id] == null || H[m.b_id] == null) return; var w = matchWinner(L, m); if (w === "a") H[m.a_id]++; else if (w === "b") H[m.b_id]++; });
        grp.sort(function (a, b) { if (T) { var td = ((T[a.p.id] || {}).tie_rank || 0) - ((T[b.p.id] || {}).tie_rank || 0), hd = H[b.p.id] - H[a.p.id]; return bySets ? td || hd : hd || td; } return bySets ? ((b.sw - b.sl) - (a.sw - a.sl)) || ((b.gw - b.gl) - (a.gw - a.gl)) || (b.gw - a.gw) || (H[b.p.id] - H[a.p.id]) : (H[b.p.id] - H[a.p.id]) || ((b.gw - b.gl) - (a.gw - a.gl)) || ((b.sw - b.sl) - (a.sw - a.sl)); });
      }
      out = out.concat(grp); i = j;
    }
    return out.filter(function (r) { return !r.wd; }).concat(out.filter(function (r) { return r.wd; }));
  }

  // When scores are masked the database sends only who won, plus this tie-break order.
  async function tieOrder(L) {
    var seen = (await sb.rpc("site_participants", { p_leagues: [L.id] })).data || [];
    var mgr = !!ME.id && (L.created_by === ME.id || ME.exec || ME.admin || ME.tm || isDev());
    var player = !!ME.id && seen.some(function (p) { return p.user_id === ME.id; });
    if (!scoresHidden(L) && !(L.players_only_details && !mgr && !player)) return;
    var r = await sb.rpc("site_tie_order", { p_league: L.id }), T = {};
    (r.data || []).forEach(function (x) { T[x.participant_id] = x; }); L._tie = T;
  }

  // ------------------------------------------------------------ start / routing
  async function start() {
    var s = await sb.auth.getSession();
    if (s.data.session) { ME.id = s.data.session.user.id; var pr = await sb.from("profiles").select("full_name,email").eq("id", ME.id).single(); ME.name = (pr.data && (pr.data.full_name || pr.data.email)) || ""; ME.email = ((pr.data && pr.data.email) || "").toLowerCase();
      var e = await sb.rpc("is_executive"), a = await sb.rpc("is_site_admin"); ME.exec = e.data === true; ME.admin = a.data === true; var tmr = await sb.rpc("is_tournament_manager"); ME.tm = tmr.data === true; }
    $("new-btn").onclick = function () { location.hash = "new"; };
    window.addEventListener("hashchange", route); route();
  }
  function route() { var hsh = decodeURIComponent(location.hash.replace(/^#/, "")); if (hsh === "new") return viewNew(); if (hsh.indexOf("l/") === 0) return viewLeague(hsh.slice(2)); viewList(); }

  async function viewList() {
    var root = $("lg"); root.innerHTML = '<div class="box">Loading…</div>';
    var r = await sb.rpc("site_leagues");
    if (r.error) { root.innerHTML = '<div class="box">Leagues could not be loaded right now.</div>'; return; }
    var all = r.data || [], ids = all.map(function (l) { return l.id; });
    var pc = ids.length ? (await sb.rpc("site_participants", { p_leagues: ids })).data || [] : [], cnt = {}; pc.forEach(function (x) { cnt[x.league_id] = (cnt[x.league_id] || 0) + 1; });
    var fin = all.filter(function (l) { return l.status === "finished"; }), winners = {};
    if (fin.length) { var fids = fin.map(function (l) { return l.id; }), P = (await sb.rpc("site_participants", { p_leagues: fids })).data || [], M = (await sb.rpc("site_matches", { p_leagues: fids })).data || [];
      await Promise.all(fin.filter(function (l) { return l.hide_scores || l.players_only_details; }).map(tieOrder));
      fin.forEach(function (l) { var st = standings(l, P.filter(function (p) { return p.league_id === l.id; }), M.filter(function (m) { return m.league_id === l.id; })); if (st[0]) winners[l.id] = st[0].p.name; }); }
    var locked = all.filter(function (l) { return l.players_only; }), okLocked = {};
    if (locked.length) {
      if (ME.id) { var got = await Promise.all(locked.map(function (l) { return sb.rpc("league_claim_my_player", { p_league: l.id }); }));
        if (got.some(function (x) { return x.data > 0; })) return viewList(); }
      var lp = (await sb.rpc("site_participants", { p_leagues: locked.map(function (l) { return l.id; }) })).data || [];
      locked.forEach(function (l) { okLocked[l.id] = !!ME.id && (l.created_by === ME.id || ME.exec || ME.admin || ME.tm || ME.email === "saulestoo@gmail.com" || lp.some(function (x) { return x.league_id === l.id && x.user_id === ME.id; })); });
    }
    var vis = all.filter(function (l) { return l.approval === "approved" || l.created_by === ME.id || ME.exec || ME.admin; }), pending = vis.filter(function (l) { return l.approval === "pending"; });
    var card = function (l) {
      if (l.players_only) return '<div class="lc"' + (okLocked[l.id] ? ' data-open="' + l.id + '"' : ' title="Only the players can open this tournament" style="cursor:default"') + ' style="padding:0;overflow:hidden">' + (l.image_url ? '<img src="' + h(l.image_url) + '" alt="' + (okLocked[l.id] ? h(l.name) : "Tournament") + '" style="width:100%;display:block;height:auto">' : '<div style="padding:30px 16px;text-align:center;font-weight:800">🏆 Tournament</div>') + "</div>";
      return '<div class="lc" data-open="' + l.id + '">' + (l.image_url ? '<img src="' + h(l.image_url) + '" alt="" style="width:100%;height:130px;object-fit:cover;object-position:center 40%;border-radius:10px;margin-bottom:8px">' : "") + '<span class="pill ' + (l.kind === "official" ? "p-off" : "p-fun") + '">' + (l.kind === "official" ? "Official" : "Fun") + '</span> <span class="pill ' + (l.approval === "pending" ? "p-pend" : l.status === "in_progress" ? "p-live" : "p-st") + '">' + (l.approval === "pending" ? "Waiting for approval" : l.status === "open" ? "Open to join" : l.status === "in_progress" ? "In progress" : "Finished") + "</span><h3>" + h(l.name) + "</h3>" +
        '<div class="muted small">' + h(FORMATS[l.format].split(" (")[0]) + " · " + (l.participant_type === "pairs" ? "pairs" : "singles") + " · " + (cnt[l.id] || 0) + " entered</div><div class=\"muted small\">" + h(scoringLine(l)) + "</div>" + (winners[l.id] ? '<div style="margin-top:8px;font-weight:800">🏆 ' + h(winners[l.id]) + "</div>" : "") + '<div class="muted small" style="margin-top:6px">' + (l.starts_at ? "Starts " + fmtD(l.starts_at) : "") + (l.venue ? " · " + h(l.venue) : "") + "</div></div>";
    };
    var shown = vis.filter(function (l) { return TAB === "tour" ? l.kind === "official" : l.kind === "fun"; });
    var tmList = ME.exec || ME.admin ? (await sb.rpc("list_tournament_managers")).data || [] : null;
    root.innerHTML = '<div class="tabs3"><button data-t="tour" class="' + (TAB === "tour" ? "on" : "") + '">Official leagues &amp; tournaments</button><button data-t="fun" class="' + (TAB === "fun" ? "on" : "") + '">Fun leagues</button></div>' +
      ((ME.exec || ME.admin) && pending.length ? '<div class="box" style="border-color:#f0d28a;background:#fffdf3"><b>Waiting for your approval (' + pending.length + ')</b>' + pending.map(function (l) { return '<div style="display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap"><span style="flex:1"><b>' + h(l.name) + "</b> · by " + h(l.creator_name || "") + '</span><span class="acts" style="margin:0"><button class="go" data-appr="' + l.id + '">Approve</button><button class="no" data-rej="' + l.id + '">Reject</button><button data-open="' + l.id + '">View</button></span></div>'; }).join("") + "</div>" : "") +
      (shown.length ? '<div class="cards">' + shown.map(card).join("") + "</div>" : '<div class="box"><b>Nothing here yet.</b><div class="muted">' + (TAB === "fun" ? "Be the first — start a fun league for your friends." : "Official leagues are approved by the club executive.") + "</div></div>") +
      (tmList ? '<div class="box"><b>Tournament managers</b><div class="muted small" style="margin-bottom:6px">They can manage every league, like Saul: pairings, results, players, pictures and contacts.</div>' + (tmList.length ? tmList.map(function (t) { return '<div style="display:flex;gap:8px;align-items:center;margin:4px 0;flex-wrap:wrap"><span style="flex:1">' + h(t.full_name || t.email) + ' <span class="muted small">' + h(t.email) + (t.signed_in ? "" : " · has not signed in yet") + '</span></span><button class="no" data-tmrm="' + h(t.email) + '">Remove</button></div>'; }).join("") : '<div class="muted small">Nobody yet.</div>') + '<div class="g2" style="margin-top:6px"><input id="tm-email" type="email" placeholder="Email address"><button class="btn btn-outline" id="tm-add">Add</button></div></div>' : "");
    root.onclick = async function (e) {
      var d = e.target.closest("[data-open],[data-t],[data-appr],[data-rej],[data-tmrm],#tm-add"); if (!d) return; var ds = d.dataset;
      if (d.id === "tm-add") { var tx = await sb.rpc("set_tournament_manager", { p_email: $("tm-email").value, p_on: true }); toast(tx.error ? tx.error.message : tx.data, tx.error ? "error" : "info"); return viewList(); }
      if (ds.tmrm) { if (!confirm("Stop " + ds.tmrm + " managing every league?")) return; var tr = await sb.rpc("set_tournament_manager", { p_email: ds.tmrm, p_on: false }); toast(tr.error ? tr.error.message : tr.data, tr.error ? "error" : "info"); return viewList(); }
      if (ds.t) { TAB = ds.t; return viewList(); } if (ds.open) { location.hash = "l/" + ds.open; return; }
      if (ds.appr || ds.rej) { var x = await sb.rpc("approve_league", { p_league: ds.appr || ds.rej, p_ok: !!ds.appr }); if (x.error) return toast(x.error.message, "error"); toast(ds.appr ? "Approved ✓" : "Rejected."); viewList(); }
    };
  }

  // ------------------------------------------------------------ start a league
  function scoringFields(L) {
    L = L || { match_format: "fixed_games", games_per_match: 13, games_to_win: 6, tiebreak_to: 7, final_set_match_tiebreak: false, rank_by: "games", confirm_hours: 48 };
    return '<label class="l">How are matches scored?</label><select id="s-fmt">' + Object.keys(SCORING).map(function (k) { return '<option value="' + k + '"' + (L.match_format === k ? " selected" : "") + ">" + SCORING[k] + "</option>"; }).join("") + "</select>" +
      '<div class="g2"><div id="s-gpm-w"><label class="l">Games per match</label><input id="s-gpm" type="number" min="1" max="99" value="' + L.games_per_match + '"><div class="muted small">e.g. 13 — first to 7 wins. An odd number means no draws.</div></div><div id="s-gtw-w"><label class="l">Games to win a set</label><select id="s-gtw">' + [4, 5, 6, 7, 8, 9, 10].map(function (n) { return "<option" + (L.games_to_win === n ? " selected" : "") + ">" + n + "</option>"; }).join("") + "</select></div>" +
      '<div><label class="l">Tiebreak is first to</label><select id="s-tb"><option value="7"' + (L.tiebreak_to === 7 ? " selected" : "") + '>7 points (win by 2)</option><option value="10"' + (L.tiebreak_to === 10 ? " selected" : "") + '>10 points (win by 2)</option></select></div>' +
      '<div id="s-rank-w"><label class="l">Rank players by</label><select id="s-rank"><option value="games"' + (L.rank_by === "games" ? " selected" : "") + '>Games won</option><option value="sets"' + (L.rank_by === "sets" ? " selected" : "") + ">Sets won</option><option value=\"points\"" + (L.rank_by === "points" ? " selected" : "") + ">Points (win and loss points below)</option><option value=\"ratio\"" + (L.rank_by === "ratio" ? " selected" : "") + ">Win ratio (won ÷ played)</option></select></div></div>" +
      '<div class="g2"><div><label class="l">Points for a win</label><input id="s-pw" type="number" min="0" max="100" value="' + (L.points_win == null ? 2 : L.points_win) + '"></div><div><label class="l">Points for a loss</label><input id="s-pl" type="number" min="0" max="100" value="' + (L.points_loss || 0) + '"></div></div><div class="muted small">Walkover wins and byes count as wins. Used when you rank by points.</div>' +
      '<div id="s-pd-w" style="display:none"><label class="l">Points for a draw</label><input id="s-pd" type="number" min="0" max="100" value="' + (L.points_draw == null ? 1 : L.points_draw) + '"></div>' +
      '<div id="s-mt-w"><label class="l">If it is one set all, how is the match decided?</label><select id="s-dec">' + [["third_set", "A full deciding third set"], ["tiebreak", "A normal tiebreak (first to the tiebreak points above, win by 2)"], ["super_tiebreak", "A super tiebreak (first to 10, win by 2)"], ["none", "No decider: two sets only, decided on total games, or a draw"]].map(function (o) { return '<option value="' + o[0] + '"' + (decOf(L) === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + '</select></div>' +
      '<label class="l">Hours for the opponent to confirm a score (it then counts automatically)</label><input id="s-ch" type="number" min="1" max="720" value="' + L.confirm_hours + '">' +
      '<p class="muted small" style="margin:6px 0 0">Tiebreaks: the first to the target wins, but must lead by 2 — so it keeps going past 7 (or 10) until someone is two points clear, e.g. 8–6, 9–7.</p>';
  }
  function wireScoring() {
    var f = $("s-fmt"), upd = function () { var v = f.value; $("s-gpm-w").style.display = v === "fixed_games" ? "" : "none"; $("s-gtw-w").style.display = v === "fixed_games" ? "none" : ""; $("s-rank-w").style.display = ""; [].forEach.call($("s-rank").options, function (o) { o.hidden = o.value === "sets" && v === "fixed_games"; }); if (v === "fixed_games" && $("s-rank").value === "sets") $("s-rank").value = "games"; $("s-mt-w").style.display = v === "best_of_3" ? "" : "none"; $("s-pd-w").style.display = v === "best_of_3" && $("s-dec").value === "none" ? "" : "none"; if (v === "pro_set" && +$("s-gtw").value === 6) $("s-gtw").value = 8; if (v !== "pro_set" && +$("s-gtw").value > 7) $("s-gtw").value = 6; }; f.onchange = upd; $("s-dec").onchange = upd; upd();
  }
  var readScoring = function () { return { p_match_format: $("s-fmt").value, p_games_per_match: +$("s-gpm").value || 13, p_games_to_win: +$("s-gtw").value || 6, p_tiebreak_to: +$("s-tb").value, p_final_mt: $("s-fmt").value === "best_of_3" && $("s-dec").value === "super_tiebreak", p_rank_by: $("s-fmt").value === "fixed_games" ? "games" : $("s-rank").value, p_confirm_hours: +$("s-ch").value || 48 }; };

  var readPoints = function () { return { points_win: Math.max(0, Math.min(100, +$("s-pw").value || 0)), points_loss: Math.max(0, Math.min(100, +$("s-pl").value || 0)), rank_by: $("s-rank").value, set_decider: $("s-fmt").value === "best_of_3" ? $("s-dec").value : "third_set", points_draw: Math.max(0, Math.min(100, +$("s-pd").value || 0)) }; };
  function viewNew() {
    var root = $("lg"); if (!ME.id) { root.innerHTML = '<div class="box"><b>Sign in to start a league.</b><p><a class="btn btn-primary" href="auth.html">Sign in</a></p></div>'; return; }
    root.innerHTML = '<div class="box"><div class="acts" style="margin:0 0 8px"><button id="back">← All leagues</button></div><h2 style="margin:0 0 4px">Start a league</h2><p class="muted" style="margin:0 0 6px">Set it up in a minute. Fixtures are created for you, and players enter their own scores.</p>' +
      '<label class="l">League name</label><input id="n-name" placeholder="e.g. Friday Night Doubles" maxlength="120">' +
      '<label class="l">What kind of league?</label><div class="g2"><label class="box" style="margin:0;cursor:pointer"><input type="radio" name="kind" value="fun" checked style="width:auto"> <b>Fun league</b><div class="muted small">Starts straight away. Anyone can run one for friends or a social group.</div></label><label class="box" style="margin:0;cursor:pointer"><input type="radio" name="kind" value="official" style="width:auto"> <b>Official league</b><div class="muted small">Club league. The executive approves it before it goes live.</div></label></div>' +
      '<div class="g2"><div><label class="l">Format</label><select id="n-format">' + Object.keys(FORMATS).map(function (k) { return '<option value="' + k + '">' + FORMATS[k] + "</option>"; }).join("") + '</select></div><div><label class="l">Who plays?</label><select id="n-pt"><option value="singles">Singles (one player each)</option><option value="pairs">Pairs (doubles teams)</option></select></div></div>' +
      '<div id="n-swiss" style="display:none;background:#f6f9ee;border-radius:12px;padding:10px 12px;margin-top:10px"><b>Swiss settings</b><div class="muted small">Every round, players with similar results are paired. Nobody is knocked out. You can change all of this later.</div>' +
      '<div class="g2"><div><label class="l">Number of rounds (blank = decide as you go)</label><input id="n-sw-rounds" type="number" min="1" max="40" placeholder="e.g. 5"></div><div><label class="l">Round 1 pairing</label><select id="n-sw-first"><option value="seed">By seeding (top half v bottom half)</option><option value="random">Random draw</option></select></div></div>' +
      '<label class="l">Pairing from round 2 onwards</label><select id="n-sw-pair"><option value="standings" selected>Strongest v strongest (most wins, then game difference)</option><option value="last_round">Winners of the last round play each other</option><option value="random">Random</option></select>' +
      '<label style="display:flex;gap:8px;align-items:center;margin:8px 0 2px"><input type="checkbox" id="n-sw-rematch" checked style="width:auto"> Avoid pairing the same two players twice</label>' +
      '<label style="display:flex;gap:8px;align-items:center;margin:4px 0"><input type="checkbox" id="n-sw-late" checked style="width:auto"> Allow players to be added after round 1 has started</label></div>' +
      scoringFields() +
      '<div class="g2"><div><label class="l">Entries close (optional)</label><input id="n-close" type="datetime-local"></div><div><label class="l">First round starts</label><input id="n-start" type="datetime-local"></div></div>' +
      '<div class="g2"><div><label class="l">Days per round</label><input id="n-days" type="number" min="1" value="7"></div><div><label class="l">Venue (optional)</label><input id="n-venue" placeholder="KenRho Park Tennis Club"></div></div>' +
      '<label class="l">Banner image (optional)</label><input id="n-img" type="file" accept="image/*">' +
      '<label class="l">About / rules (optional)</label><textarea id="n-rules" rows="3" placeholder="Anything players should know…"></textarea>' +
      '<label class="l">Players or pairs already entered (one per line, optional)</label><textarea id="n-names" rows="4" placeholder="Denise &amp; Saul&#10;Karen &amp; Bob"></textarea>' +
      '<label style="display:flex;gap:8px;align-items:center;margin:10px 0"><input type="checkbox" id="n-open" checked style="width:auto"> Let other members enter themselves until it starts</label>' +
      '<button class="btn btn-primary" id="n-go" style="width:100%">Create league</button></div>';
    wireScoring(); $("back").onclick = function () { location.hash = ""; };
    $("n-format").onchange = function () { $("n-swiss").style.display = this.value === "swiss" ? "" : "none"; $("s-rank").value = this.value === "swiss" ? "points" : "games"; };
    $("n-go").onclick = async function () {
      var name = $("n-name").value.trim(); if (!name) return toast("Give the league a name.", "warn");
      var iso = function (v) { return v ? new Date(v).toISOString() : null; }; this.disabled = true; var kind = root.querySelector('input[name="kind"]:checked').value;
      var args = Object.assign({ p_name: name, p_description: "", p_kind: kind, p_format: $("n-format").value, p_ptype: $("n-pt").value, p_entry_closes: iso($("n-close").value), p_starts: iso($("n-start").value), p_round_hours: Math.max(1, +$("n-days").value || 7) * 24, p_open_reg: $("n-open").checked, p_venue: $("n-venue").value.trim(), p_rules: $("n-rules").value.trim(), p_names: $("n-names").value.split("\n").map(function (x) { return x.trim(); }).filter(Boolean),
        p_swiss_rounds: $("n-format").value === "swiss" ? (+$("n-sw-rounds").value || null) : null, p_swiss_first: $("n-sw-first").value, p_swiss_rematch: $("n-sw-rematch").checked, p_late_entry: $("n-sw-late").checked }, readScoring());
      var r = await sb.rpc("create_league", args); this.disabled = false; if (r.error) return toast(r.error.message, "error");
      var up = readPoints(); if ($("n-format").value === "swiss") up.swiss_pairing = $("n-sw-pair").value; var imgFile = $("n-img") && $("n-img").files[0], imgNote = ""; if (imgFile) { try { up.image_url = await uploadLeagueImage(r.data, imgFile); } catch (e) { imgNote = " The picture could not be added (" + e.message + "). You can add it from the league page."; } }
      await sb.from("leagues").update(up).eq("id", r.data);
      toast((kind === "official" ? "Created — it goes live once the executive approves it." : "League created ✓") + imgNote, imgNote ? "warn" : "info"); location.hash = "l/" + r.data;
    };
  }

  // ------------------------------------------------------------ score entry (players and league admins)
  function scoreModal(L, m, name, mgr, onDone) {
    var old = $("sc-modal"); if (old) old.remove();
    var existing = (m.sets && m.sets.length && !scoresHidden(L)) ? JSON.parse(JSON.stringify(m.sets)) : null, fixed = L.match_format === "fixed_games", maxs = L.match_format === "best_of_3" ? (decOf(L) === "none" ? 2 : 3) : 1;
    var rowsHtml = "", box = document.createElement("div"); box.id = "sc-modal"; box.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:12px";
    var A = h(name[m.a_id] || "A"), B = h(name[m.b_id] || "B");
    var setRow = function (i, s) {
      s = s || {}; var mt = !!s.mt;
      return '<div class="sr" data-i="' + i + '" style="background:#f6f9ee;border-radius:10px;padding:8px;margin:6px 0"><b>' + (fixed ? "Games" : mt ? "Match tiebreak" : "Set " + (i + 1)) + '</b><div style="display:grid;grid-template-columns:1fr auto 1fr;gap:6px;align-items:center;margin-top:4px"><div class="small">' + A + '<input type="number" min="0" data-f="a" value="' + (s.a == null ? "" : s.a) + '"></div><div style="padding-top:16px">–</div><div class="small">' + B + '<input type="number" min="0" data-f="b" value="' + (s.b == null ? "" : s.b) + '"></div></div>' +
        '<div class="tb" style="display:none;margin-top:6px"><div class="small muted">Tiebreak points (first to ' + L.tiebreak_to + ', win by 2)</div><div style="display:grid;grid-template-columns:1fr auto 1fr;gap:6px;align-items:center"><input type="number" min="0" data-f="tba" value="' + (s.tba == null ? "" : s.tba) + '"><div>–</div><input type="number" min="0" data-f="tbb" value="' + (s.tbb == null ? "" : s.tbb) + '"></div></div></div>';
    };
    var init = existing || [{}]; if (!fixed && L.match_format === "best_of_3" && !existing) init = [{}, {}];
    box.innerHTML = '<div style="background:#fff;border-radius:16px;max-width:460px;width:100%;max-height:92vh;overflow:auto;padding:16px;font:15px/1.45 system-ui,sans-serif"><div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:1.05rem">' + A + " v " + B + '</b><button class="btn btn-sm" data-x style="border:0;background:#eef6d9;border-radius:99px;padding:6px 12px;cursor:pointer">✕</button></div><div class="muted small">' + h(scoringLine(L)) + '</div><div id="sc-rows">' + init.map(function (s, i) { return setRow(i, s); }).join("") + '</div>' +
      (!fixed && L.match_format === "best_of_3" && decOf(L) !== "none" ? '<button type="button" class="btn btn-sm" id="sc-add" style="border:0;background:#eef6d9;border-radius:99px;padding:7px 13px;cursor:pointer;margin-top:4px">+ Add a set</button>' : "") +
      '<div id="sc-err" style="color:#b23b2e;font-weight:600;margin-top:8px"></div>' + (mgr ? '<label style="display:flex;gap:8px;align-items:center;margin-top:8px;font-size:.85rem"><input type="checkbox" id="sc-force" style="width:auto"> Save it even if the score breaks the format rules (admin override)</label>' : "") +
      '<label style="display:block;margin-top:10px;font-size:.8rem;color:#5d6b57">Photo of the score sheet (optional)</label><input type="file" id="sc-proof" accept="image/*">' +
      '<button class="btn btn-primary" id="sc-save" style="width:100%;margin-top:12px">' + (mgr ? "Save result" : "Submit score") + '</button><div class="muted small" style="margin-top:6px">' + (mgr ? "As league admin your entry counts straight away." : "Your opponent can confirm or dispute it. It counts automatically after " + L.confirm_hours + " hours.") + "</div></div>";
    document.body.appendChild(box);
    var sty = box.querySelectorAll("input"); sty.forEach(function (i) { i.style.cssText = "width:100%;padding:9px;border:1.5px solid #dfe6d3;border-radius:8px;font:inherit"; }); box.querySelector("#sc-proof").style.cssText = "width:100%";
    var read = function () {
      return [].map.call(box.querySelectorAll(".sr"), function (r, i) { var g = function (f) { var v = r.querySelector('[data-f="' + f + '"]').value; return v === "" ? null : +v; }; var s = { a: g("a"), b: g("b") }; var ta = g("tba"), tb = g("tbb"); if (ta != null) s.tba = ta; if (tb != null) s.tbb = tb; if (isTbDec(L) && i === 2 && r.dataset.mt === "1") s.mt = true; return s; });
    };
    var showTb = function () {
      box.querySelectorAll(".sr").forEach(function (r, i) {
        var a = r.querySelector('[data-f="a"]').value, b = r.querySelector('[data-f="b"]').value, tb = r.querySelector(".tb"), ai = +a, bi = +b, mt = r.dataset.mt === "1";
        var need = a !== "" && b !== "" && !mt && ((fixed && L.games_per_match % 2 === 0 && ai === bi) || (!fixed && Math.max(ai, bi) === L.games_to_win + 1 && Math.min(ai, bi) === L.games_to_win)); tb.style.display = need ? "" : "none";
      });
      if (!fixed && isTbDec(L)) { var rows = box.querySelectorAll(".sr"); if (rows[2]) { rows[2].dataset.mt = "1"; rows[2].querySelector("b").textContent = "Deciding tiebreak (first to " + mtTo(L) + ")"; } }
    };
    box.addEventListener("input", function () { showTb(); $("sc-err").textContent = ""; }); showTb();
    box.addEventListener("click", async function (e) {
      if (e.target === box || (e.target.dataset && e.target.dataset.x !== undefined)) return box.remove();
      if (e.target.id === "sc-add") { var n = box.querySelectorAll(".sr").length; if (n >= maxs) return; $("sc-rows").insertAdjacentHTML("beforeend", setRow(n, {})); box.querySelectorAll("#sc-rows input").forEach(function (i) { i.style.cssText = "width:100%;padding:9px;border:1.5px solid #dfe6d3;border-radius:8px;font:inherit"; }); showTb(); }
      if (e.target.id === "sc-save") {
        var sets = read(), err = validate(L, sets), force = $("sc-force") && $("sc-force").checked; if (err && !force) { $("sc-err").textContent = err; return; }
        e.target.disabled = true; var path = null, f = $("sc-proof").files[0];
        try {
          if (f) { var ext = (f.name.split(".").pop() || "jpg").toLowerCase(); path = m.league_id + "/" + m.id + "-" + Date.now() + "." + ext; var up = await sb.storage.from("league-proofs").upload(path, f); if (up.error) throw up.error; }
          var r = await sb.rpc("report_league_result", { p_match: m.id, p_sets: sets, p_proof: path || "", p_force: !!force }); if (r.error) throw r.error; box.remove(); toast(r.data); onDone();
        } catch (er) { e.target.disabled = false; $("sc-err").textContent = er.message || String(er); }
      }
    });
  }

  // ------------------------------------------------------------ one league
  async function viewLeague(id) {
    var root = $("lg"); root.innerHTML = '<div class="box">Loading…</div>';
    if (ME.id) await sb.rpc("league_claim_my_player", { p_league: id });
    var L = ((await sb.rpc("site_leagues")).data || []).filter(function (l) { return l.id === id; })[0];
    if (!L) { root.innerHTML = '<div class="box"><b>League not found.</b><div class="acts"><button onclick="location.hash=\'\'">← All leagues</button></div></div>'; return; }
    var P = (await sb.rpc("site_participants", { p_leagues: [id] })).data || [], M = (await sb.rpc("site_matches", { p_leagues: [id] })).data || [];
    if (L.hide_scores || L.players_only_details) await tieOrder(L);
    var can = !!ME.id && (L.created_by === ME.id || ME.exec || ME.admin || ME.tm || ME.email === "saulestoo@gmail.com"), name = {}; P.forEach(function (p) { name[p.id] = p.name; });
    var CT = {}, GL = null;
    if (ME.id) { var ctr = await sb.rpc("league_my_contacts", { p_league: id }); (ctr.data || []).forEach(function (c) { CT[c.match_id] = c; }); var glr = await sb.rpc("league_group_link", { p_league: id }); GL = glr.data || null; }
    var waBtn = function (m) {
      var c = CT[m.id]; if (!c || !c.phone) return "";
      var first = function (n) { return String(n || "").split(" ")[0]; }, msg = "Hi " + first(c.opponent_name) + ", it's " + first(ME.name) + " from the " + L.name + ". When can we play our round " + m.round + " match?" + (m.due_at ? " It has to be played by " + new Date(m.due_at).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" }) + "." : "");
      return '<a href="https://wa.me/' + c.phone + "?text=" + encodeURIComponent(msg) + '" target="_blank" rel="noopener" title="Message ' + h(c.opponent_name) + ' on WhatsApp" style="display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:99px;background:#25d366;color:#fff;font-weight:700;text-decoration:none;font-size:.85rem"><svg width="16" height="16" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M20.5 3.5A11.9 11.9 0 0 0 12 0C5.4 0 .1 5.3.1 11.9c0 2.1.6 4.1 1.6 5.9L0 24l6.4-1.7a11.9 11.9 0 0 0 5.6 1.4c6.6 0 11.9-5.3 11.9-11.9 0-3.2-1.2-6.2-3.4-8.3zM12 21.7c-1.8 0-3.5-.5-5-1.4l-.4-.2-3.8 1 1-3.7-.2-.4a9.8 9.8 0 0 1-1.5-5.2C2.1 6.5 6.5 2.1 12 2.1c2.6 0 5.1 1 6.9 2.9a9.7 9.7 0 0 1 2.9 6.9c0 5.4-4.4 9.8-9.8 9.8zm5.4-7.3c-.3-.1-1.8-.9-2-1s-.5-.1-.7.1c-.2.3-.8 1-1 1.2-.2.2-.4.2-.7.1-.3-.1-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.5-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4 0 1.4 1 2.8 1.2 3 .1.2 2 3.1 4.9 4.3.7.3 1.2.5 1.6.6.7.2 1.3.2 1.8.1.5-.1 1.8-.7 2-1.4.2-.7.2-1.3.2-1.4-.1-.1-.3-.2-.6-.3z"/></svg>WhatsApp</a>';
    };
    var st = standings(L, P, M), myIds = P.filter(function (p) { return p.user_id === ME.id; }).map(function (p) { return p.id; }), mine = P.some(function (p) { return p.user_id === ME.id && !p.withdrawn; });
    var isPlayerAny = !!ME.id && P.some(function (p) { return p.user_id === ME.id; }), showDetail = !L.players_only_details || can || isPlayerAny, canReport = L.players_can_report !== false || can;
    if (L.players_only && !(can || isPlayerAny)) {
      root.innerHTML = '<div class="box" style="text-align:center">' + (L.image_url ? '<img src="' + h(L.image_url) + '" alt="" style="max-width:100%;max-height:420px;border-radius:14px;object-fit:contain">' : "") + '<p style="margin:12px 0 4px"><b>This tournament is only for its players.</b></p><p class="muted small" style="margin:0 0 10px">' + (ME.id ? "Your account is not linked to a player in this tournament. Ask an organizer to link you." : "Sign in with the account linked to your player name to open it.") + "</p>" + (ME.id ? "" : '<a class="btn btn-primary" href="auth.html">Sign in</a> ') + '<button id="back-lk" class="btn btn-outline">Back</button></div>';
      if ($("back-lk")) $("back-lk").onclick = function () { location.hash = ""; };
      return;
    }
    var open = L.status === "open" && L.open_registration && L.approval === "approved" && (!L.entry_closes_at || new Date(L.entry_closes_at) > new Date());
    var tennis = isTennisSet(L), bySets = L.rank_by === "sets" && tennis;
    var useD = decOf(L) === "none" || st.some(function (r) { return r.d > 0; });
    var actRows = st.filter(function (r) { return !r.wd; }), byeOf = {}; st.forEach(function (r) { byeOf[r.p.id] = r.by || 0; });
    var minBy = actRows.length ? Math.min.apply(null, actRows.map(function (r) { return r.by || 0; })) : 0;
    var nextBye = actRows.length % 2 === 1 ? actRows.filter(function (r) { return (r.by || 0) === minBy; }).pop() : null;
    var byeOpts = P.filter(function (p) { return !p.withdrawn; }).map(function (p) { var n = byeOf[p.id] || 0; return '<option value="' + p.id + '"' + (nextBye && nextBye.p.id === p.id ? " selected" : "") + ">" + h(p.name) + (n ? " (had " + n + " bye" + (n > 1 ? "s" : "") + ")" : "") + "</option>"; }).join("");
    var usePts = L.rank_by === "points" || (L.points_win || 0) > 0 || (L.points_loss || 0) > 0;
    var doneM = M.filter(function (m) { return m.status === "confirmed" || m.status === "walkover"; }).sort(function (x, y) { return x.round - y.round || new Date(x.confirmed_at || x.updated_at || 0) - new Date(y.confirmed_at || y.updated_at || 0); });
    var resFor = function (m, pid) { if (!m.b_id) return m.a_id === pid ? "W" : null; if (m.a_id !== pid && m.b_id !== pid) return null; var w = matchWinner(L, m); return w === null ? "D" : (w === "a") === (m.a_id === pid) ? "W" : "L"; };
    var formOf = function (pid) { var f = doneM.map(function (m) { return resFor(m, pid); }).filter(Boolean).slice(-5); return f.length ? f.map(function (c) { return '<span style="font-weight:800;color:' + (c === "W" ? "#2a6a1f" : c === "L" ? "#b23b2e" : "#8a6200") + '">' + c + "</span>"; }).join(" ") : '<span class="muted">–</span>'; };
    var histRows = function (pid) {
      var list = doneM.filter(function (m) { return pid === "all" || m.a_id === pid || m.b_id === pid; }).slice().reverse();
      if (!list.length) return '<div class="muted">No matches played yet.</div>';
      return list.map(function (m) {
        var A = h(name[m.a_id] || "?"), B = m.b_id ? h(name[m.b_id] || "?") : "<i>bye</i>", wn = matchWinner(L, m), r = pid === "all" ? null : resFor(m, pid);
        var sc = !m.b_id ? "bye" : m.no_score || scoresHidden(L) || (m.sets && m.sets.length) ? h(scoreText(L, m)) : m.a_games + "–" + m.b_games;
        return '<div class="mt" style="flex-wrap:wrap">' + (r ? '<span class="pill ' + (r === "W" ? "p-fun" : "p-pend") + '">' + (r === "W" ? "Won" : r === "L" ? "Lost" : "Draw") + "</span>" : "") + '<span class="muted small">Round ' + m.round + '</span><div class="t">' + (wn === "a" ? '<b class="w">' + A + "</b>" : A) + '</div><div class="sc" style="min-width:90px">' + sc + (m.status === "walkover" ? ' <span class="pill p-st">W/O</span>' : "") + '</div><div class="t r">' + (wn === "b" ? '<b class="w">' + B + "</b>" : B) + "</div></div>";
      }).join("");
    };
    var html = '<div class="acts" style="margin:0 0 10px"><button id="back">← All leagues</button><button id="share">Share</button><button onclick="window.print()">Print</button></div>';
    if (L.image_url) html += '<div style="text-align:center;margin:0 0 10px"><img src="' + h(L.image_url) + '" alt="' + h(L.name) + '" style="max-width:100%;max-height:430px;border-radius:14px;object-fit:contain"></div>';
    html += '<div class="box"><span class="pill ' + (L.kind === "official" ? "p-off" : "p-fun") + '">' + (L.kind === "official" ? "Official" : "Fun") + '</span> <span class="pill ' + (L.approval === "pending" ? "p-pend" : L.status === "in_progress" ? "p-live" : "p-st") + '">' + (L.approval === "pending" ? "Waiting for approval" : L.approval === "rejected" ? "Not approved" : L.status === "open" ? "Open to join" : L.status === "in_progress" ? "In progress" : "Finished") + '</span><h2 style="margin:8px 0 4px">' + h(L.name) + "</h2>" +
      '<div class="muted small">' + h(FORMATS[L.format]) + " · " + (L.participant_type === "pairs" ? "pairs" : "singles") + (L.venue ? " · " + h(L.venue) : "") + (L.starts_at ? " · starts " + fmtD(L.starts_at) : "") + (L.entry_closes_at ? " · entries close " + fmtD(L.entry_closes_at) : "") + (L.creator_name ? " · run by " + h(L.creator_name) : "") + (L.format === "swiss" ? " · " + (L.swiss_rounds ? L.swiss_rounds + " rounds" : "rounds set as you go") + " · " + ({ standings: "strongest v strongest", last_round: "winners play winners", random: "random pairing" }[L.swiss_pairing] || "strongest v strongest") : "") + "</div>" +
      '<div style="margin-top:6px"><b>Scoring:</b> ' + h(scoringLine(L)) + ". " + (L.rank_by === "points" || L.rank_by === "ratio" ? rankText(L, tennis) : tennis ? "Ranked by " + (bySets ? "sets won, then game difference" : "games won, then head-to-head and game difference") + "." : "Ranked by total games won, then head-to-head and game difference.") + "</div>" +
      (L.description ? '<p style="margin:8px 0 0;white-space:pre-line">' + h(L.description) + "</p>" : "") + (L.rules && L.show_rules !== false ? '<p class="muted" style="margin:8px 0 0;white-space:pre-line">' + h(L.rules) + "</p>" : "") + "</div>";
    if (L.approval === "pending" && (ME.exec || ME.admin)) html += '<div class="box" style="border-color:#f0d28a;background:#fffdf3"><b>This official league is waiting for approval.</b><div class="acts"><button class="go" id="appr">Approve</button><button class="no" id="rej">Reject</button></div></div>';
    var tally = function (r) { return scoresHidden(L) || L._tie ? r.w + " won" : bySets ? r.sw + " sets" : r.gw + " games"; };
    if (L.status === "finished" && st.length >= 3) html += '<div class="podium"><div class="p2">🥈<br>' + h(st[1].p.name) + "<small>" + tally(st[1]) + '</small></div><div class="p1">🏆<br>' + h(st[0].p.name) + "<small>" + tally(st[0]) + '</small></div><div class="p3">🥉<br>' + h(st[2].p.name) + "<small>" + tally(st[2]) + "</small></div></div>";
    if (open && L.approval === "approved") html += '<div class="box"><b>Join this league</b>' + (ME.id ? (mine ? '<div class="muted">You are entered ✓</div>' : '<div class="g2" style="margin-top:6px"><input id="j-name" value="' + h(L.participant_type === "pairs" ? ME.name + " & " : ME.name) + '" placeholder="' + (L.participant_type === "pairs" ? "You & your partner" : "Your name") + '"><button class="btn btn-primary" id="join">Enter</button></div>') : '<div><a class="btn btn-primary" href="auth.html">Sign in to enter</a></div>') + "</div>";
    var dls = []; if (L.format === "swiss") { var maxR = Math.max(L.swiss_rounds || 0, M.reduce(function (a, m) { return Math.max(a, m.round); }, 0)); for (var rr = 1; rr <= maxR; rr++) { var ds = M.filter(function (m) { return m.round === rr && m.due_at; }).map(function (m) { return +new Date(m.due_at); }); dls.push({ r: rr, d: ds.length ? new Date(Math.max.apply(null, ds)) : L.round_deadlines && L.round_deadlines[rr] ? new Date(L.round_deadlines[rr]) : null }); } }
    if (dls.some(function (x) { return x.d; })) html += '<div class="box"><h3 style="margin:0 0 6px">Round deadlines</h3><div class="muted small">' + dls.map(function (x) { return '<span style="display:inline-block;margin:0 16px 4px 0"><b>Round ' + x.r + "</b> " + (x.d ? x.d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" }) : "to be announced") + "</span>"; }).join("") + "</div></div>";
    if (ME.id && !isPlayerAny && !can && (L.players_only_details || L.players_can_report === false)) html += '<div class="box" style="border-color:#bcd3a0"><b>Are you playing in this league?</b><div class="muted small">Link your account by typing the phone number you gave the organizers. Then you will see your own matches and opponent.</div><div class="g2" style="margin-top:6px"><input id="pl-phone" type="tel" placeholder="Your phone number"><button class="btn btn-outline" id="pl-link">Link me</button></div></div>';
    if (GL) html += '<div class="box" style="border-color:#bde5c8"><b>WhatsApp group</b> <a href="' + h(GL) + '" target="_blank" rel="noopener" style="margin-left:8px;display:inline-flex;align-items:center;padding:6px 12px;border-radius:99px;background:#25d366;color:#fff;font-weight:700;text-decoration:none;font-size:.85rem">Open the group</a><div class="muted small" style="margin-top:4px">Only players and organizers can see this link.</div></div>';
    if (ME.id && mine && L.status !== "finished" && M.length) {
      var isMe = function (m) { return myIds.indexOf(m.a_id) >= 0 || myIds.indexOf(m.b_id) >= 0; }, oppOf = function (m) { return myIds.indexOf(m.a_id) >= 0 ? m.b_id : m.a_id; };
      var meRow = st.filter(function (r) { return myIds.indexOf(r.p.id) >= 0 && !r.wd; })[0], actv = st.filter(function (r) { return !r.wd; });
      var toConfirm = !canReport ? [] : M.filter(function (m) { return m.b_id && m.status === "reported" && isMe(m) && m.reported_by !== ME.id; });
      var nextM = M.filter(function (m) { return m.b_id && (m.status === "scheduled" || m.status === "disputed") && isMe(m); }).sort(function (x, y) { return x.round - y.round || (x.due_at ? +new Date(x.due_at) : 8.64e15) - (y.due_at ? +new Date(y.due_at) : 8.64e15); })[0];
      var lastRound = Math.max.apply(null, M.map(function (m) { return m.round; }));
      var byeNow = M.filter(function (m) { return !m.b_id && m.status === "confirmed" && myIds.indexOf(m.a_id) >= 0 && m.round === lastRound; })[0];
      var niceDue = function (m) { return m.due_at ? new Date(m.due_at).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""; };
      var body = toConfirm.map(function (m) { return '<div class="mt" style="flex-wrap:wrap;gap:6px;background:#fff7e0"><div class="t" style="flex:2;min-width:200px"><b>' + h(name[oppOf(m)] || "Your opponent") + "</b> entered the score <b>" + h(scoreText(L, m)) + '</b>. Is that right?</div><div class="acts" style="margin:0"><button class="go" data-ok="' + m.id + '">Confirm</button><button class="no" data-dis="' + m.id + '">Dispute</button></div></div>'; }).join("");
      if (nextM) { var late = nextM.status === "scheduled" && nextM.due_at && new Date(nextM.due_at) < new Date(); body += '<div class="mt" style="flex-wrap:wrap;gap:6px"><div class="t" style="flex:2;min-width:200px"><b>v ' + h(name[oppOf(nextM)] || "?") + '</b><div class="muted small">Round ' + nextM.round + (niceDue(nextM) ? " · " + (late ? "was due " : "due ") + h(niceDue(nextM)) : "") + (nextM.court ? " · " + h(nextM.court) : "") + (nextM.status === "disputed" ? " · score disputed, the organizer will help" : "") + '</div></div><div class="acts" style="margin:0">' + waBtn(nextM) + (canReport ? '<button class="go" data-score="' + nextM.id + '">Enter score</button>' : "") + (late && canReport ? '<button data-wo="' + nextM.id + '">Claim walkover</button>' : "") + "</div></div>"; }
      else if (!toConfirm.length) body += '<div class="muted">' + (byeNow ? "You have a bye in round " + byeNow.round + ". A bye counts as a win." : "No match to play right now. Your next opponent appears here when the next round is paired.") + "</div>";
      var rec = meRow ? '<div class="muted small" style="margin-top:6px">Rank ' + (actv.indexOf(meRow) + 1) + " of " + actv.length + " · " + meRow.w + " won, " + meRow.l + " lost" + (meRow.d ? ", " + meRow.d + " drawn" : "") + ((L.rank_by === "points" || L.points_win || L.points_loss) ? " · " + meRow.pts + " pts" : "") + "</div>" : "";
      html += '<div class="box" style="border-color:#bcd3a0"><h3 style="margin:0 0 6px">' + (toConfirm.length ? "Needs your answer" : "My next match") + "</h3>" + body + (canReport ? "" : '<div class="muted small" style="margin-top:6px">The organizers enter the scores in this league. After your match, send them the result.</div>') + rec + "</div>";
    }
    var roundsDone = doneM.filter(function (m) { return m.b_id; }).map(function (m) { return m.round; }).filter(function (r, i, a) { return a.indexOf(r) === i; }).sort(function (a, b) { return a - b; });
    var ptsOf = function (r) { return usePts ? r.pts : r.w; }, ptsBy = {};
    roundsDone.forEach(function (n) { var mp = {}; standings(L, P, M.filter(function (m) { return m.round <= n; })).forEach(function (r) { mp[r.p.id] = ptsOf(r); }); ptsBy[n] = mp; });
    var roundCells = function (r) { return roundsDone.map(function (n, i) { var v = ptsBy[n][r.p.id] || 0, pv = i ? ptsBy[roundsDone[i - 1]][r.p.id] || 0 : 0; return '<td class="n" style="' + (v > pv ? "font-weight:800;color:#2a6a1f" : "color:#8a8a8a") + '">' + v + "</td>"; }).join(""); };
    if (L.format !== "knockout" || L.status !== "open") {
      html += '<div class="box"><h3 style="margin:0 0 8px">Table</h3>' + (st.length ? (function () {
        var nameCell = function (r) { return "<td>" + h(r.p.name) + (r.wd ? ' <span class="pill p-st">eliminated</span>' : "") + (r.by ? ' <span class="pill p-st" title="Rounds with a bye">bye' + (r.by > 1 ? " ×" + r.by : "") + "</span>" : "") + "</td>"; };
        var N = function (label, fn, title, cls) { return { h: '<th class="n' + (cls ? " " + cls : "") + '"' + (title ? ' title="' + title + '"' : "") + ">" + label + "</th>", c: function (r, i) { return '<td class="n' + (cls ? " " + cls : "") + '">' + fn(r, i) + "</td>"; } }; };
        var lead = [{ h: "<th>#</th>", c: function (r, i) { return "<td>" + (r.wd ? "–" : i + 1) + "</td>"; } }, { h: "<th>" + (L.participant_type === "pairs" ? "Pair" : "Player") + "</th>", c: nameCell }];
        var ptsCol = usePts ? N("Pts", function (r) { return "<b>" + r.pts + "</b>"; }, "Points") : null, ratioCol = L.rank_by === "ratio" ? N("Win %", function (r) { return "<b>" + Math.round(r.ratio * 100) + "%</b>"; }, "Matches won ÷ matches played") : null;
        var pwdl = [N("P", function (r) { return r.pl; }, "Played"), N("W", function (r) { return r.w; }, "Won")].concat(useD ? [N("D", function (r) { return r.d; }, "Drawn")] : []).concat([N("L", function (r) { return r.l; }, "Lost")]);
        var rcols = roundsDone.map(function (n) { return { h: '<th class="n" title="Points after round ' + n + '">R' + n + "</th>", c: function (r) { var v = ptsBy[n][r.p.id] || 0, pv = roundsDone.indexOf(n) ? ptsBy[roundsDone[roundsDone.indexOf(n) - 1]][r.p.id] || 0 : 0; return '<td class="n" style="' + (v > pv ? "font-weight:800;color:#2a6a1f" : "color:#8a8a8a") + '">' + v + "</td>"; } }; });
        var sg = (tennis ? [N("Sets", function (r) { return r.sw + "–" + r.sl; }, null, "sg")] : []).concat([N("Games", function (r) { return "<b>" + r.gw + "</b>–" + r.gl; }, null, "sg"), N("+/−", function (r) { var gd = r.gw - r.gl; return (gd > 0 ? "+" : "") + gd; }, "Game difference", "sg")]);
        var hideSg = showDetail && !scoresHidden(L) && usePts && (L.rank_by === "points" || L.rank_by === "ratio");
        var form = { h: "<th>Form</th>", c: function (r) { return "<td>" + formOf(r.p.id) + "</td>"; } };
        var cols = (usePts ? lead.concat(rcols, [ptsCol], pwdl, [ratioCol], [form], showDetail && !scoresHidden(L) ? sg : []) : lead.concat(pwdl, showDetail && !scoresHidden(L) ? sg : [], [ratioCol], rcols, [form])).filter(Boolean);
        return (hideSg ? '<label class="muted small" style="display:flex;gap:6px;align-items:center;margin:0 0 6px"><input type="checkbox" id="tb-sg" style="width:auto"> Show sets and games</label>' : "") + '<style>table.st.hide-sg .sg{display:none}table.st.cmp{border-collapse:separate;border-spacing:0}table.st.cmp th,table.st.cmp td{white-space:nowrap}table.st.cmp th:nth-child(2),table.st.cmp td:nth-child(2){position:sticky;left:0;z-index:1;background:#fff;box-shadow:1px 0 0 #e1e8d6}table.st.cmp thead th:nth-child(2){background:#eef6d9;z-index:2}table.st.cmp tr[data-wd] td:nth-child(2){background:#f1f1ee}</style><div style="overflow:auto"><table class="st cmp' + (hideSg ? " hide-sg" : "") + '"><thead><tr>' + cols.map(function (c) { return c.h; }).join("") + "</tr></thead><tbody>" + st.map(function (r, i) { return '<tr data-hist="' + r.p.id + '"' + (r.wd ? " data-wd" : "") + ' style="cursor:pointer' + (r.wd ? ";color:#8a8a8a;background:#f1f1ee" : "") + '" class="' + (i === 0 && L.status === "finished" ? "top" : "") + '">' + cols.map(function (c) { return c.c(r, i); }).join("") + "</tr>"; }).join("") + "</tbody></table></div>"; })() + '<div class="muted small" style="margin-top:6px">P = matches played, W/D/L = matches won, drawn, lost' + (tennis ? ", Sets = sets won–lost" : "") + ", Games = games won–lost, +/− = game difference" + (usePts ? ", Pts = points" : "") + (roundsDone.length ? ", R1 to R" + roundsDone[roundsDone.length - 1] + " = points after each round (green = won that round)" : "") + ", Form = last 5 results (newest on the right). Only confirmed scores count." + (showDetail ? " Tap a player to see their match history below. " : " ") + (L.rank_by === "points" || L.rank_by === "ratio" ? rankText(L, tennis) : bySets ? "Ranked by sets won; ties by set difference, game difference, games won, then head-to-head." : "Ranked by games won; ties by head-to-head, game difference" + (tennis ? ", then set difference" : "") + ".") + "</div>" : '<div class="muted">Nobody has entered yet.</div>') + "</div>";
    } else html += '<div class="box"><h3 style="margin:0 0 8px">Entered (' + P.length + ')</h3>' + (P.map(function (p) { return h(p.name); }).join(" · ") || "Nobody yet.") + "</div>";
    var cutAt = html.length;
    if (!scoresHidden(L) && L.format !== "knockout" && P.length >= 3 && M.some(function (m) { return m.status === "confirmed" || m.status === "walkover"; })) {
      var cell = {}; M.forEach(function (m) { if (!(m.status === "confirmed" || m.status === "walkover") || !m.b_id) return; cell[m.a_id + ">" + m.b_id] = m.a_games; cell[m.b_id + ">" + m.a_id] = m.b_games; });
      html += '<div class="box"><h3 style="margin:0 0 8px">Results grid</h3><div class="xt"><table><thead><tr><th></th>' + st.map(function (c, i) { return "<th>" + (i + 1) + "</th>"; }).join("") + "<th>Games won</th></tr></thead><tbody>" + st.map(function (r, i) { var tot = 0; var cells = st.map(function (c, j) { if (i === j) return '<td class="d"></td>'; var v = cell[r.p.id + ">" + c.p.id]; if (v == null) return "<td>·</td>"; tot += v; return '<td class="' + (v > (cell[c.p.id + ">" + r.p.id] || 0) ? "w" : "") + '">' + v + "</td>"; }).join(""); return "<tr><th>" + (i + 1) + " " + h(r.p.name) + "</th>" + cells + '<td class="t">' + tot + "</td></tr>"; }).join("") + '</tbody></table></div><div class="muted small" style="margin-top:6px">Each cell is the games the row player won against that column. Green = won the match.</div></div>';
    }
    if (doneM.length) { var hsel = '<option value="all">All results</option>' + P.map(function (p) { return '<option value="' + p.id + '">' + h(p.name) + (p.withdrawn ? " (eliminated)" : "") + "</option>"; }).join(""); html += '<div class="box" id="hist-box"><h3 style="margin:0 0 6px">Match history</h3><select id="hist-sel" style="max-width:340px">' + hsel + '</select><div id="hist-list" style="margin-top:8px">' + histRows("all") + "</div></div>"; }
    if (doneM.length && (L.status === "finished" || can)) html += '<div class="box"><h3 style="margin:0 0 4px">Certificates</h3><div class="muted small" style="margin-bottom:8px">' + (L.status === "finished" ? "Print a certificate with the club crest for the winners." : "A preview. The table can still change, so print the real ones when the league is finished.") + '</div><div class="g2"><select id="ce-who"><option value="1">Champion only</option><option value="3" selected>Top three</option><option value="all">Everyone (participation)</option></select><button class="btn btn-outline" id="ce-print">Print certificates</button></div></div>';
    if (M.length) html += '<div class="box"><h3 style="margin:0 0 4px">Download results</h3><div class="muted small" style="margin-bottom:8px">An Excel file with the table and every match, with the club logo at the top.</div><button class="btn btn-outline" id="xl-dl">Download Excel</button></div>';
    var sheetRounds = M.filter(function (m) { return m.status !== "void"; }).map(function (m) { return m.round; }).filter(function (r, i, a) { return a.indexOf(r) === i; }).sort(function (a, b) { return a - b; });
    if (sheetRounds.length) html += '<div class="box"><h3 style="margin:0 0 4px">Round sheet</h3><div class="muted small" style="margin-bottom:8px">Pairings with court and time, ready to print or to send to the club chat.</div><div class="g2"><select id="rs-r">' + sheetRounds.map(function (r) { return '<option value="' + r + '"' + (r === sheetRounds[sheetRounds.length - 1] ? " selected" : "") + ">Round " + r + "</option>"; }).join("") + '</select><div class="acts" style="margin:0"><button id="rs-print">Print</button><button id="rs-share">' + (navigator.share ? "Share" : "Copy text") + '</button></div></div></div>';
    // fixtures
    if (M.length) {
      var rounds = {}; M.forEach(function (m) { (rounds[m.round] = rounds[m.round] || []).push(m); });
      html += '<div class="box"><h3 style="margin:0 0 4px">Fixtures &amp; results</h3>' + Object.keys(rounds).sort(function (a, b) { return a - b; }).map(function (r) {
        return '<div class="rd">Round ' + r + "</div>" + rounds[r].map(function (m) {
          var mineA = myIds.indexOf(m.a_id) >= 0, mineB = myIds.indexOf(m.b_id) >= 0, isMine = mineA || mineB, wn = (m.status === "confirmed" || m.status === "walkover") ? matchWinner(L, m) : null;
          var A = h(name[m.a_id] || "?"), B = m.b_id ? h(name[m.b_id] || "?") : "<i>bye</i>";
          var repSide = m.reported_by && P.filter(function (p) { return p.id === m.a_id && p.user_id === m.reported_by; }).length ? "a" : "b";
          var left = Math.max(0, Math.round((new Date(m.reported_at || 0).getTime() + L.confirm_hours * 36e5 - Date.now()) / 36e5));
          var status = m.status === "reported" ? '<span class="pill p-pend">Waiting for confirmation · auto in ' + left + "h</span>" : m.status === "disputed" ? '<span class="pill p-pend">Disputed' + (m.dispute_note ? ": " + h(m.dispute_note) : "") + "</span>" : m.status === "walkover_claim" ? '<span class="pill p-pend">Walkover claimed</span>' : m.status === "walkover" ? '<span class="pill p-st">Walkover</span>' : m.status === "void" ? '<span class="pill p-st">Cancelled</span>' : !m.b_id ? '<span class="pill p-st">Bye</span>' : "";
          var acts = "";
          if (m.b_id) {
            acts += waBtn(m);
            if (m.status === "scheduled" || m.status === "disputed") { if ((isMine && canReport) || can) acts += '<button data-score="' + m.id + '">Enter score</button>'; if (isMine && canReport && m.due_at && new Date(m.due_at) < new Date() && m.status === "scheduled") acts += '<button data-wo="' + m.id + '">Claim walkover</button>'; }
            if (m.status === "reported") { var iAmReporter = m.reported_by === ME.id; if (iAmReporter && canReport) acts += '<button data-cancel="' + m.id + '">Withdraw my score</button>'; else if (isMine && canReport) acts += '<button class="go" data-ok="' + m.id + '">Confirm</button><button class="no" data-dis="' + m.id + '">Dispute</button>'; if (can) acts += '<button data-score="' + m.id + '">Correct</button><button class="go" data-ok="' + m.id + '">Approve</button>'; }
            if ((m.status === "confirmed" || m.status === "walkover") && can) acts += '<button data-score="' + m.id + '">Edit</button>';
            if (m.status === "walkover_claim" && can) acts += '<button class="go" data-woy="' + m.id + '">Approve walkover</button><button class="no" data-won="' + m.id + '">Reject</button>';
            if (can) { if (["scheduled", "disputed", "reported", "walkover_claim"].indexOf(m.status) >= 0) acts += '<button data-wom="' + m.id + '">Result</button>'; if (["confirmed", "walkover", "void"].indexOf(m.status) >= 0) acts += '<button data-reset="' + m.id + '">Reset</button>'; }
          }
          var score = (m.status === "confirmed" || m.status === "walkover" || m.status === "reported") && m.sets && m.sets.length ? h(scoreText(L, m)) : "v";
          return '<div class="mt" data-m="' + m.id + '" style="flex-wrap:wrap"><div class="t">' + (wn === "a" ? '<b class="w">' + A + "</b>" : A) + '</div><div class="sc" style="min-width:90px">' + score + '</div><div class="t r">' + (wn === "b" ? '<b class="w">' + B + "</b>" : B) + '</div><div style="flex-basis:100%;display:flex;gap:6px;flex-wrap:wrap;align-items:center"><span class="muted small">' + (m.due_at ? fmtDT(m.due_at) : "No date yet") + (m.court ? " · " + h(m.court) : "") + (m.proof_path ? ' · <a href="#" data-proof="' + h(m.proof_path) + '">score photo</a>' : "") + "</span>" + status + '<span class="acts" style="margin:0 0 0 auto">' + acts + (can ? (m.b_id ? '<button data-edit="' + m.id + '">Edit fixture</button>' : "") + '<button class="no" data-delm="' + m.id + '" title="Remove">×</button>' : "") + "</span></div></div>";
        }).join("");
      }).join("") + "</div>";
    }
    var swissInfo = null;
    if (can && L.format === "swiss" && L.approval === "approved" && M.length) {
      var rs = {}; M.forEach(function (m) { if (m.status === "void") return; var o = rs[m.round] = rs[m.round] || { n: 0, done: 0 }; if (m.b_id) { o.n++; if (m.status === "confirmed" || m.status === "walkover") o.done++; } });
      var rk = Object.keys(rs).map(Number).sort(function (a, b) { return a - b; }), last = rk.length ? rk[rk.length - 1] : 0, lo = rs[last] || { n: 0, done: 0 }, left = lo.n - lo.done;
      var planned = L.swiss_rounds || null, finishedAll = planned && last >= planned && left === 0;
      swissInfo = { last: last, left: left, planned: planned };
      var had = actRows.filter(function (r) { return r.by; }).map(function (r) { return h(r.p.name) + (r.by > 1 ? " ×" + r.by : ""); }).join(", ") || "nobody yet";
      var byeNote = nextBye ? '<div class="muted small" style="margin-bottom:8px">' + actRows.length + " players, an odd number, so one sits out each round. Next round the bye goes to <b>" + h(nextBye.p.name) + "</b>" + (minBy ? " (everyone has had one, so it goes to the lowest-ranked of those with the fewest)" : " (the lowest-ranked player without a bye yet)") + ". Byes so far: " + had + ".</div>" : '<div class="muted small" style="margin-bottom:8px">' + actRows.length + " players, an even number, so no bye is needed.</div>";
      html += '<div class="box" style="border-color:#bcd3a0"><h3 style="margin:0 0 4px">Swiss rounds</h3><div class="muted small" style="margin-bottom:8px">Round ' + last + " of " + (planned || "as many as you like") + ". " + (left ? left + " match" + (left === 1 ? "" : "es") + " in round " + last + " still to be played." : "Round " + last + " is complete.") + "</div>" + byeNote +
        (finishedAll && L.status !== "finished" ? '<div class="box" style="background:#e8f6da;margin:0 0 10px"><b>All ' + planned + ' rounds are done.</b> You can finish the league now, or add another round below.</div>' : "") +
        '<div class="g2"><div><label class="l">Number of rounds (blank = open-ended)</label><input id="sw-n" type="number" min="1" max="40" value="' + (planned || "") + '"></div><div><label class="l">Pairing method (this time)</label><select id="sw-m"><option value="">League setting</option><option value="standings">Strongest v strongest</option><option value="last_round">Winners of the last round together</option><option value="random">Random</option></select></div></div>' +
        '<div style="margin-top:8px"><label class="l">Round ' + (last + 1) + ' ends (used as the deadline when it is paired)</label><input id="sw-dl" type="datetime-local" value="' + (L.round_deadlines && L.round_deadlines[last + 1] ? new Date(new Date(L.round_deadlines[last + 1]).getTime() - new Date(L.round_deadlines[last + 1]).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "") + '"></div><div class="acts"><button id="sw-save">Save number of rounds</button><button id="sw-dls">Save deadline</button><button class="go" id="sw-next">Pair round ' + (last + 1) + '</button><button id="sw-redo">Redo round ' + last + '</button><button class="no" id="sw-del">Delete round ' + last + '</button>' +
        (L.status === "finished" ? '<button id="sw-reopen">Reopen league</button>' : '<button id="sw-fin">Finish league</button>') + '</div>' +
        '<div class="muted small" style="margin-top:6px">Round 1 always uses seeding or a random draw; the method above applies from round 2. Redo and delete only work on the latest round. A restore point is saved first, so nothing is lost for good.</div></div>';
    }
    var overdue = can && L.status !== "finished" ? M.filter(function (m) { return m.b_id && m.status === "scheduled" && m.due_at && +new Date(m.due_at) < Date.now(); }).sort(function (a, b) { return +new Date(a.due_at) - +new Date(b.due_at); }) : [];
    var lateBy = function (m) { var ms = Date.now() - +new Date(m.due_at), d = Math.floor(ms / 864e5), hr = Math.floor(ms / 36e5); return d >= 1 ? d + " day" + (d === 1 ? "" : "s") + " late" : hr >= 1 ? hr + " hour" + (hr === 1 ? "" : "s") + " late" : "just passed"; };
    var dueNice = function (m) { return new Date(m.due_at).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };
    var overdueText = function () { return ["*" + L.name + "* – matches still to be played:"].concat(overdue.map(function (m) { return (name[m.a_id] || "?") + " v " + (name[m.b_id] || "?") + " (round " + m.round + ", was due " + dueNice(m) + ")"; })).concat(["Please play and enter the score in the app, or tell the organizer if you cannot play."]).join("\n"); };
    if (overdue.length) html += '<div class="box" style="border-color:#e3b9b0"><h3 style="margin:0 0 4px">Overdue matches (' + overdue.length + ')</h3><div class="muted small" style="margin-bottom:8px">These were due already and have no score. Give a walkover, give more time, or send a reminder.</div>' + overdue.map(function (m) { return '<div class="mt" style="flex-wrap:wrap;gap:6px"><div class="t" style="flex:2;min-width:200px"><b>' + h(name[m.a_id] || "?") + "</b> v <b>" + h(name[m.b_id] || "?") + '</b><div class="muted small">Round ' + m.round + " · was due " + h(dueNice(m)) + " · " + lateBy(m) + '</div></div><div class="acts" style="margin:0"><button data-wom="' + m.id + '">Result</button><button data-ext="' + m.id + '">+3 days</button><button data-edit="' + m.id + '">Edit</button></div></div>'; }).join("") + '<div class="acts" style="margin-top:8px"><button id="od-copy">' + (navigator.share ? "Share reminder" : "Copy reminder") + "</button></div></div>";
    if (can) html += '<div class="box"><h3 style="margin:0 0 4px">Player contacts and WhatsApp</h3><div class="muted small" style="margin-bottom:8px">Phone numbers stay private. A player only ever sees the number of their own opponent, and only once they are linked to their member account.</div><div class="acts"><button id="ct-show">Show contacts</button><button id="ct-link">Link players (name and phone number)</button></div><div id="ct-list" style="margin-top:8px"></div><label class="l">Add or update numbers (one per line, for example: Beni +27 74 000 0000)</label><textarea id="ct-paste" rows="4" placeholder="Name  number"></textarea><button class="btn btn-outline" id="ct-save" style="margin-top:6px">Save numbers</button><label class="l">WhatsApp group invite link (only players and organizers see it)</label><div class="g2"><input id="ct-gl" placeholder="https://chat.whatsapp.com/..." value="' + h(GL || "") + '"><button class="btn btn-outline" id="ct-glsave">Save link</button></div></div>';
    if (can) html += '<div class="box"><h3 style="margin:0 0 4px">League image</h3><div class="muted small" style="margin-bottom:8px">' + (L.image_url ? "This picture shows at the top of the league page and on the league list." : "Add a picture or poster. It shows at the top of the league page and on the league list.") + '</div><div class="g2"><input id="img-file" type="file" accept="image/*"><div class="acts" style="margin:0"><button class="btn btn-outline" id="img-up">' + (L.image_url ? "Replace" : "Upload") + "</button>" + (L.image_url ? '<button class="no" id="img-rm">Remove</button>' : "") + "</div></div></div>";
    if (can && (M.length || P.length)) html += '<div class="box"><h3 style="margin:0 0 4px">History and restore</h3><div class="muted small" style="margin-bottom:8px">A restore point is saved automatically before every pairing, redo, delete, withdrawal and reset. Going back to one saves the current state first, so you can always undo it.</div><div class="acts"><button id="rp-undo">Undo last change</button><button id="rp-show">Show restore points</button></div><div id="rp-list" style="margin-top:8px"></div><div class="g2" style="margin-top:8px"><input id="rp-name" placeholder="Name a restore point (optional)"><button class="btn btn-outline" id="rp-save">Save one now</button></div></div>';
    if (can) {
      var opts = P.filter(function (p) { return !p.withdrawn; }).map(function (p) { return '<option value="' + p.id + '">' + h(p.name) + "</option>"; }).join("");
      html += '<div class="box"><h3 style="margin:0 0 6px">Manage this league</h3><p class="muted small" style="margin:0 0 8px">The person who runs the league, administrators, the executive and Saul can change everything here.</p>' +
        '<div class="g2"><textarea id="a-name" rows="2" placeholder="Add a ' + (L.participant_type === "pairs" ? "pair (Name & Name)" : "player") + ' (one per line to add several)"></textarea><button class="btn btn-outline" id="a-add">Add</button></div>' +
        (P.length ? '<div class="muted small" style="margin-top:8px;line-height:2">' + P.map(function (p) { var has = M.some(function (m) { return m.a_id === p.id || m.b_id === p.id; }); return (p.withdrawn ? '<span style="text-decoration:line-through;opacity:.7">' + h(p.name) + "</span> (eliminated) " : h(p.name) + " ") + (p.withdrawn ? '<a href="#" data-re="' + p.id + '">bring back</a>' : has ? '<a href="#" data-wd="' + p.id + '" style="color:#b23b2e">withdraw</a>' : '<a href="#" data-rm="' + p.id + '" style="color:#b23b2e">remove</a>'); }).join(" · ") + '</div><div class="muted small">Withdraw keeps a player\'s results and history and lets you bring them back. Remove is only for players with no matches yet.</div>' : "") +
        '<div class="acts">' + (!M.length && L.approval === "approved" ? '<button class="go" id="gen">' + (L.format === "swiss" ? "Pair round 1" : "Create the fixtures automatically") + '</button>' : "") + '<button id="settings">League settings</button><button class="no" id="del">Delete this league</button></div>' +
        (P.length > 1 ? '<h4 style="margin:14px 0 4px">Add a fixture by hand' + (L.format === "swiss" ? " (any round, including a new one)" : "") + '</h4><div class="g2"><select id="f-a">' + opts + '</select><select id="f-b">' + opts + '</select></div><div class="g2" style="margin-top:6px"><input id="f-round" type="number" min="1" placeholder="Round (e.g. 1)" value="' + (M.length ? Math.max.apply(null, M.map(function (m) { return m.round; })) : 1) + '"><input id="f-due" type="datetime-local"></div><div class="g2" style="margin-top:6px"><input id="f-court" placeholder="Court (optional)"><button class="btn btn-outline" id="f-add">Add fixture</button></div>' : "") + (L.format === "swiss" && P.length ? '<h4 style="margin:14px 0 4px">Give a bye</h4><div class="muted small">A bye counts as a walkover win for that round.</div><div class="g2" style="margin-top:6px"><select id="b-p">' + byeOpts + '</select><input id="b-round" type="number" min="1" placeholder="Round" value="' + (M.length ? Math.max.apply(null, M.map(function (m) { return m.round; })) : 1) + '"></div><button class="btn btn-outline" id="b-add" style="margin-top:6px">Give a bye</button>' : "") + "</div>";
    }
    if (!showDetail) html = html.slice(0, cutAt) + '<div class="muted small" style="margin:8px 4px">Fixtures, scores and match history are only shown to the players in this league.' + (ME.id ? "" : ' <a href="auth.html">Sign in</a> if you are playing.') + "</div>";
    root.innerHTML = html;
    if ($("tb-sg")) $("tb-sg").onchange = function () { var t = root.querySelector("table.st.cmp"); if (t) t.classList.toggle("hide-sg", !this.checked); };
    if ($("hist-sel")) $("hist-sel").onchange = function () { $("hist-list").innerHTML = histRows(this.value); };
    var on = function (id2, fn) { var n = $(id2); if (n) n.onclick = fn; }, again = function () { viewLeague(id); };
    on("back", function () { location.hash = ""; });
    on("share", function () { var u = location.origin + location.pathname + "#l/" + id; if (navigator.share) navigator.share({ title: L.name, url: u }).catch(function () {}); else { try { navigator.clipboard.writeText(u); toast("Link copied."); } catch (e) { toast(u); } } });
    on("appr", async function () { var x = await sb.rpc("approve_league", { p_league: id, p_ok: true }); toast(x.error ? x.error.message : "Approved ✓", x.error ? "error" : "info"); again(); });
    on("rej", async function () { var x = await sb.rpc("approve_league", { p_league: id, p_ok: false }); toast(x.error ? x.error.message : "Rejected."); again(); });
    on("join", async function () { var x = await sb.rpc("join_league", { p_league: id, p_name: $("j-name").value }); toast(x.error ? x.error.message : x.data, x.error ? "error" : "info"); again(); });
    on("a-add", async function () { var names = $("a-name").value.split("\n").map(function (x) { return x.trim(); }).filter(Boolean); if (!names.length) return; var rows = names.map(function (v, k) { return { league_id: id, name: v.slice(0, 80), seed: P.length + k + 1 }; }); var x = await sb.from("league_participants").insert(rows); if (x.error) return toast(/duplicate|unique/i.test(x.error.message) ? "One of those names is already entered. If they withdrew, use bring back." : x.error.message, "error"); if (L.status === "in_progress") toast(names.length > 1 ? "Players added. They join from the next round." : "Added. They join from the next round, or add a fixture by hand to put them in this one."); again(); });
    on("b-add", async function () { var pid = $("b-p").value, rnd = +$("b-round").value || 1; if (M.some(function (m) { return m.round === rnd && m.status !== "void" && (m.a_id === pid || m.b_id === pid); }) && !confirm((name[pid] || "That player") + " already plays in round " + rnd + ". Give a bye anyway?")) return; var x = await sb.rpc("league_add_bye", { p_league: id, p_round: rnd, p_participant: pid }); toast(x.error ? x.error.message : "Bye given ✓", x.error ? "error" : "info"); again(); });
    on("od-copy", async function () { var t = overdueText(); try { if (navigator.share) { await navigator.share({ title: L.name, text: t }); return; } await navigator.clipboard.writeText(t); toast("Copied. Paste it into the club chat."); } catch (e) { if (e && e.name === "AbortError") return; window.prompt("Copy this text:", t); } });
    var certHtml = function (scope) {
      var act = st.filter(function (r) { return !r.wd; }), list = scope === "all" ? act : act.slice(0, +scope || 1), logoUrl = new URL("assets/logo.png", document.baseURI).href;
      var when = new Date(L.finished_at || Date.now()).toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" });
      var titles = ["Champion", "Runner-up", "Third place"], page = function (r, i) {
        var rank = act.indexOf(r) + 1, award = scope === "all" && rank > 3 ? "" : titles[rank - 1], nm = r.p.name, fs = nm.length > 34 ? 26 : nm.length > 24 ? 34 : 44;
        return '<section class="pg"><div class="fr"><img src="' + logoUrl + '" alt="" class="lg"><div class="club">KenRho Park Tennis Club</div><div class="ttl">Certificate of ' + (award ? "Achievement" : "Participation") + '</div><div class="sm">This certifies that</div><div class="nm" style="font-size:' + fs + 'pt">' + h(nm) + '</div><div class="sm">' + (award ? "has been awarded the title of" : "took part in") + "</div>" + (award ? '<div class="aw">' + award + "</div>" : "") + '<div class="lgname">' + h(L.name) + '</div><div class="sm2">' + h({ single_round_robin: "Round robin", double_round_robin: "Double round robin", knockout: "Knockout", swiss: "Swiss league" }[L.format] || "League") + " · finished " + (rank > 0 ? rank + (rank === 1 ? "st" : rank === 2 ? "nd" : rank === 3 ? "rd" : "th") + " of " + act.length : "") + " · " + r.w + " won, " + r.l + " lost" + (usePts ? " · " + r.pts + " points" : "") + '</div><div class="sg"><div><div class="ln"></div>League organizer' + (L.creator_name ? "<br><b>" + h(L.creator_name) + "</b>" : "") + '</div><div class="dt">' + h(when) + '</div><div><div class="ln"></div>Club official</div></div></div></section>';
      };
      return "<!doctype html><html><head><meta charset=utf-8><title>Certificates · " + h(L.name) + "</title><style>@page{size:A4 landscape;margin:0}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{margin:0;font-family:Georgia,'Times New Roman',serif;color:#14170f;background:#fff}.pg{width:297mm;height:210mm;padding:10mm;page-break-after:always;overflow:hidden}.pg:last-child{page-break-after:auto}.fr{height:100%;border:3mm solid #2e5e1a;outline:1mm solid #a8cf3a;outline-offset:-5.5mm;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:7mm 16mm 8mm;text-align:center;background:linear-gradient(#fff,#f7fbec)}.lg{height:30mm;width:30mm;object-fit:contain}.club{letter-spacing:.35em;text-transform:uppercase;font:700 11pt Arial,sans-serif;color:#2e5e1a}.ttl{font-size:30pt;font-style:italic;color:#2e5e1a;line-height:1}.sm{font:11pt Arial,sans-serif;color:#5d6b57}.nm{font-weight:700;line-height:1.1;border-bottom:.4mm solid #a8cf3a;padding:0 12mm 2mm;max-width:100%}.aw{font:700 30pt Arial,sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#2e5e1a;background:#a8cf3a;padding:2mm 12mm;border-radius:2mm}.lgname{font-size:20pt;font-weight:700}.sm2{font:10pt Arial,sans-serif;color:#5d6b57}.sg{width:100%;display:flex;justify-content:space-between;align-items:flex-end;font:10pt Arial,sans-serif;color:#5d6b57}.sg>div{width:62mm}.ln{border-top:.3mm solid #14170f;margin-bottom:1.5mm}.dt{font:11pt Georgia,serif;color:#14170f;width:auto!important}</style></head><body>" + list.map(page).join("") + "<script>window.onload=function(){setTimeout(function(){window.print()},400)}<\/script></body></html>";
    };
    on("ce-print", function () { var w = window.open("", "_blank"); if (!w) return toast("Your browser blocked the print window. Allow pop-ups for this site and try again.", "warn"); w.document.write(certHtml($("ce-who").value)); w.document.close(); w.focus(); });
    var statusNice = { scheduled: "To be played", reported: "Score entered", confirmed: "Played", walkover: "Walkover", void: "Cancelled", disputed: "Disputed", walkover_claim: "Walkover claimed" };
    var matchRowsX = function () { return M.slice().sort(function (x, y) { return x.round - y.round || (x.due_at ? +new Date(x.due_at) : 8.64e15) - (y.due_at ? +new Date(y.due_at) : 8.64e15); }).map(function (m) { var dn = m.status === "confirmed" || m.status === "walkover", wn = dn && m.b_id ? matchWinner(L, m) : null; return [m.round, m.court && m.court !== "BYE" ? m.court : "", m.due_at ? new Date(m.due_at) : "", name[m.a_id] || "?", m.b_id ? name[m.b_id] || "?" : "BYE", dn ? (m.b_id ? scoreText(L, m) : "Bye") : "", dn ? (!m.b_id ? name[m.a_id] || "" : wn === "a" ? name[m.a_id] : wn === "b" ? name[m.b_id] : "Draw") : "", m.b_id ? statusNice[m.status] || m.status : "Bye"]; }); };
    var tableHeadX = function () { return ["Rank", "Player", "Played", "Won"].concat(useD ? ["Drawn"] : []).concat(["Lost"]).concat(tennis && !scoresHidden(L) ? ["Sets won", "Sets lost"] : []).concat(scoresHidden(L) ? [] : ["Games won", "Games lost", "Game diff"]).concat(usePts ? ["Points"] : []).concat(L.rank_by === "ratio" ? ["Win %"] : []).concat(roundsDone.map(function (n) { return "After round " + n; })).concat(L.format === "swiss" ? ["Byes"] : []).concat(["Status"]); };
    var tableRowsX = function () { var k = 0; return st.map(function (r) { return [r.wd ? "" : ++k, r.p.name, r.pl, r.w].concat(useD ? [r.d] : []).concat([r.l]).concat(tennis && !scoresHidden(L) ? [r.sw, r.sl] : []).concat(scoresHidden(L) ? [] : [r.gw, r.gl, r.gw - r.gl]).concat(usePts ? [r.pts] : []).concat(L.rank_by === "ratio" ? [Math.round(r.ratio * 100) / 100] : []).concat(roundsDone.map(function (n) { return ptsBy[n][r.p.id] || 0; })).concat(L.format === "swiss" ? [r.by || 0] : []).concat([r.wd ? "Eliminated" : ""]); }); };
    var xlSafe = function (t) { return String(t).replace(/[^\w\-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "league"; };
    var xlSave = function (blob, fname) { var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = fname; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500); };
    var xlCsv = function () { var q = function (v) { v = v instanceof Date ? v.toLocaleString() : String(v == null ? "" : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }; var rows = [[L.name], [], tableHeadX()].concat(tableRowsX(), [[], ["Round", "Court", "Date and time", "Player 1", "Player 2", "Score", "Winner", "Status"]], matchRowsX()); return "\ufeff" + rows.map(function (r) { return r.map(q).join(","); }).join("\r\n"); };
    on("xl-dl", async function () {
      var btn = this, old = btn.textContent, day = new Date().toISOString().slice(0, 10), base = xlSafe(L.name) + "-results-" + day; btn.disabled = true; btn.textContent = "Preparing…";
      try {
        if (!window.ExcelJS) await new Promise(function (res, rej) { var sc = document.createElement("script"); sc.src = "https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js"; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); });
        var logo = null; try { var rs = await fetch("assets/logo.png"); var bytes = new Uint8Array(await rs.arrayBuffer()), bin = ""; for (var i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); logo = btoa(bin); } catch (e) {}
        var wb = new ExcelJS.Workbook(); wb.creator = "KenRho Park Tennis Club"; wb.created = new Date();
        var imgId = null, thin = { style: "thin", color: { argb: "FFCFD8C4" } }, box = { top: thin, left: thin, bottom: thin, right: thin };
        var top = function (ws, sub) {
          ws.getColumn(1).width = 12; [1, 2, 3, 4].forEach(function (r) { ws.getRow(r).height = 22; });
          ws.getCell("B1").value = "KenRho Park Tennis Club"; ws.getCell("B1").font = { bold: true, size: 16, color: { argb: "FF2E5E1A" } };
          ws.getCell("B2").value = L.name; ws.getCell("B2").font = { bold: true, size: 13 };
          ws.getCell("B3").value = sub; ws.getCell("B3").font = { italic: true, size: 10, color: { argb: "FF5D6B57" } };
          ws.getCell("B4").value = "Exported " + new Date().toLocaleString(); ws.getCell("B4").font = { size: 9, color: { argb: "FF8A8A8A" } };
          if (logo) { if (imgId == null) imgId = wb.addImage({ base64: logo, extension: "png" }); ws.addImage(imgId, { tl: { col: 0.1, row: 0.15 }, ext: { width: 84, height: 84 } }); }
        };
        var sheet = function (title, sub, head, rows, widths, centerFrom, dateCol) {
          var ws = wb.addWorksheet(title, { views: [{ state: "frozen", ySplit: 6, showGridLines: false }] }); ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 }; top(ws, sub);
          var hr = ws.getRow(6); hr.height = 24;
          head.forEach(function (x, i) { var c = hr.getCell(i + 1); c.value = x; c.font = { bold: true, color: { argb: "FF14170F" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFA8CF3A" } }; c.border = box; c.alignment = { vertical: "middle", horizontal: i + 1 >= centerFrom ? "center" : "left" }; ws.getColumn(i + 1).width = widths[i] || 12; });
          rows.forEach(function (r, ri) { var row = ws.getRow(7 + ri), grey = r[r.length - 1] === "Eliminated" || r[r.length - 1] === "Cancelled"; r.forEach(function (v, i) { var c = row.getCell(i + 1); c.value = v === "" ? null : (v && typeof v.getTime === "function") ? 25569 + (v.getTime() - v.getTimezoneOffset() * 60000) / 864e5 : v; c.border = box; c.alignment = { vertical: "middle", horizontal: i + 1 >= centerFrom ? "center" : "left" }; if (ri % 2) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF4F9E8" } }; if (grey) c.font = { color: { argb: "FF8A8A8A" } }; if (i + 1 === dateCol && v) c.numFmt = "ddd d mmm yyyy hh:mm"; }); });
          ws.autoFilter = { from: { row: 6, column: 1 }, to: { row: 6, column: head.length } }; return ws;
        };
        var th = tableHeadX(), tw = [12, 28]; for (var q2 = 2; q2 < th.length; q2++) tw.push(q2 === th.length - 1 ? 14 : 11);
        sheet("Table", scoringLine(L) + (L.rank_by === "points" ? " · " + rankText(L, tennis) : ""), th, tableRowsX(), tw, 3, 0);
        sheet("Matches", "Every match, round by round", ["Round", "Court", "Date and time", "Player 1", "Player 2", "Score", "Winner", "Status"], matchRowsX(), [12, 14, 22, 26, 26, 18, 26, 16], 1, 3);
        var buf = await wb.xlsx.writeBuffer(); xlSave(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), base + ".xlsx"); toast("Excel file downloaded ✓");
      } catch (e) { xlSave(new Blob([xlCsv()], { type: "text/csv;charset=utf-8" }), base + ".csv"); toast("The Excel maker could not load, so a plain CSV file was downloaded instead. It opens in Excel too.", "warn"); }
      btn.disabled = false; btn.textContent = old;
    });
    on("img-up", async function () {
      var f = $("img-file").files[0]; if (!f) return toast("Choose a picture first.", "warn");
      var btn = this, old = btn.textContent; btn.disabled = true; btn.textContent = "Uploading…";
      try {
        var url = await uploadLeagueImage(id, f), u = await sb.from("leagues").update({ image_url: url }).eq("id", id); if (u.error) throw new Error(u.error.message);
        var prev = leagueImagePath(L.image_url); if (prev) sb.storage.from("league-images").remove([prev]);
        toast("Picture saved ✓"); again();
      } catch (e) { toast(e.message, "error"); btn.disabled = false; btn.textContent = old; }
    });
    on("img-rm", async function () {
      if (!confirm("Remove the picture from this league?")) return;
      var u = await sb.from("leagues").update({ image_url: null }).eq("id", id); if (u.error) return toast(u.error.message, "error");
      var prev = leagueImagePath(L.image_url); if (prev) sb.storage.from("league-images").remove([prev]);
      toast("Picture removed."); again();
    });
    var sheetWhen = function (m) { return m.due_at ? new Date(m.due_at).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""; };
    var sheetFor = function (r) { var ms = M.filter(function (m) { return m.round === r && m.status !== "void"; }); return { real: ms.filter(function (m) { return m.b_id; }), byes: ms.filter(function (m) { return !m.b_id; }) }; };
    var sheetText = function (r) {
      var d = sheetFor(r), lines = ["*" + L.name + "* – Round " + r];
      d.real.forEach(function (m, i) { var bits = [m.court, sheetWhen(m)].filter(Boolean).join(", "), done = m.status === "confirmed" || m.status === "walkover"; lines.push((i + 1) + ". " + (name[m.a_id] || "?") + " v " + (name[m.b_id] || "?") + (bits ? " (" + bits + ")" : "") + (done ? " – " + scoreText(L, m) + (m.status === "walkover" ? " w/o" : "") : "")); });
      d.byes.forEach(function (m) { lines.push("Bye: " + (name[m.a_id] || "?")); });
      return lines.join("\n");
    };
    var sheetHtml = function (r) {
      var d = sheetFor(r), rows = d.real.map(function (m, i) { var done = m.status === "confirmed" || m.status === "walkover"; return "<tr><td>" + (i + 1) + "</td><td>" + h([m.court, sheetWhen(m)].filter(Boolean).join(" · ")) + "</td><td class=r>" + h(name[m.a_id] || "?") + "</td><td class=sc>" + (done ? h(scoreText(L, m)) + (m.status === "walkover" ? " w/o" : "") : "") + "</td><td>" + h(name[m.b_id] || "?") + "</td></tr>"; }).join("");
      return "<!doctype html><html><head><meta charset=utf-8><title>" + h(L.name) + " round " + r + "</title><style>body{font:15px/1.4 system-ui,sans-serif;margin:24px;color:#1b2418}h1{margin:0 0 2px;font-size:1.4rem}.m{color:#5d6b57;margin:0 0 14px}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #cfd8c4;padding:10px 8px;text-align:left}th{font-size:.75rem;text-transform:uppercase;color:#5d6b57}td.r{text-align:right}td.sc{text-align:center;min-width:110px;border:1.5px solid #9fb08a;font-weight:700}.b{margin-top:14px}@media print{body{margin:12mm}}</style></head><body><h1>" + h(L.name) + "</h1><p class=m>Round " + r + " · " + h(scoringLine(L)) + "</p><table><thead><tr><th>#</th><th>Court / time</th><th style='text-align:right'>Player</th><th style='text-align:center'>Score</th><th>Player</th></tr></thead><tbody>" + rows + "</tbody></table>" + (d.byes.length ? "<p class=b><b>Bye:</b> " + d.byes.map(function (m) { return h(name[m.a_id] || "?"); }).join(", ") + "</p>" : "") + "<p class=m style='margin-top:18px'>Please enter your score in the app after the match.</p></body></html>";
    };
    on("rs-print", function () { var w = window.open("", "_blank"); if (!w) return toast("Your browser blocked the print window. Allow pop-ups for this site and try again.", "warn"); w.document.write(sheetHtml(+$("rs-r").value)); w.document.close(); w.focus(); setTimeout(function () { w.print(); }, 250); });
    on("rs-share", async function () { var t = sheetText(+$("rs-r").value); try { if (navigator.share) { await navigator.share({ title: L.name, text: t }); return; } await navigator.clipboard.writeText(t); toast("Copied. Paste it into the club chat."); } catch (e) { if (e && e.name === "AbortError") return; window.prompt("Copy this text:", t); } });
    on("pl-link", async function () { var v = $("pl-phone").value.trim(); if (!v) return toast("Type your phone number first.", "warn"); var x = await sb.rpc("league_claim_by_phone", { p_league: id, p_phone: v }); toast(x.error ? x.error.message : x.data, x.error ? "error" : "info"); if (!x.error) again(); });
    var ctLoad = async function () {
      var x = await sb.rpc("league_contacts_admin", { p_league: id }); if (x.error) return toast(x.error.message, "error");
      $("ct-list").innerHTML = (x.data || []).map(function (r) { return '<div class="mt" style="flex-wrap:wrap;gap:6px' + (r.withdrawn ? ";color:#8a8a8a" : "") + '"><div class="t" style="flex:2;min-width:150px"><b>' + h(r.name) + "</b>" + (r.withdrawn ? ' <span class="pill p-st">eliminated</span>' : "") + '<div class="muted small">' + (r.phone ? "+" + h(r.phone) : "no number yet") + " · " + (r.linked ? "linked" + (r.linked_to ? " to " + h(r.linked_to) : "") : "not linked to an account") + "</div>" + (r.suggested_name ? '<div class="muted small" style="color:#8a6200">Same phone number as member <b>' + h(r.suggested_name) + '</b> but a different name. <a href="#" data-cf="' + r.participant_id + "|" + r.suggested_id + '">Confirm it is them</a></div>' : "") + '</div><div class="acts" style="margin:0">' + (r.linked ? '<button data-ul="' + r.participant_id + '">Unlink</button>' : '<button data-lk="' + r.participant_id + '" data-ln="' + h(r.name) + '">Link…</button>') + "</div></div>"; }).join("") || '<div class="muted">No players yet.</div>';
    };
    var ctLinkFlow = async function (pid, pname) {
      var how = await choiceModal("Link " + pname, "How do you want to find the member?", [{ label: "By their phone number", value: "phone" }, { label: "By their name", value: "name" }]); if (!how) return;
      if (how === "phone") { var ph = window.prompt("Type the phone number of the member to link " + pname + " to:"); if (!ph) return; var px = await sb.rpc("league_link_by_phone_number", { p_participant: pid, p_phone: ph }); toast(px.error ? px.error.message : px.data, px.error ? "error" : "info"); return ctLoad(); }
      var q = window.prompt("Type part of the member's name to link " + pname + " to:"); if (!q) return;
      var sr = await sb.rpc("league_member_search", { p_q: q }); if (sr.error) return toast(sr.error.message, "error");
      var rows = sr.data || []; if (!rows.length) return toast("No approved member matches that name.", "warn");
      var pick = await choiceModal("Link " + pname, "Choose the member account.", rows.map(function (r) { return { label: r.full_name + (r.phone_hint ? " (phone ends " + r.phone_hint.replace("…", "") + ")" : ""), value: r.id }; })); if (!pick) return;
      var lr = await sb.rpc("league_link_player", { p_participant: pid, p_profile: pick }); toast(lr.error ? lr.error.message : lr.data, lr.error ? "error" : "info"); ctLoad();
    };
    on("ct-show", ctLoad);
    on("ct-link", async function () { var x = await sb.rpc("league_link_by_phone", { p_league: id }); toast(x.error ? x.error.message : x.data, x.error ? "error" : "info"); if ($("ct-list").innerHTML) ctLoad(); });
    on("ct-save", async function () {
      var rows = [], bad = []; $("ct-paste").value.split("\n").forEach(function (ln) { ln = ln.trim(); if (!ln) return; var mt = ln.match(/^(.*?)[\s,;:|-]*((?:\+|00)?\d[\d\s().-]{6,})$/); if (mt && mt[1].trim()) rows.push({ name: mt[1].trim(), phone: mt[2].trim() }); else bad.push(ln); });
      if (!rows.length) return toast("Nothing to save. Write one player per line: the name, then the number.", "warn");
      var x = await sb.rpc("league_set_contacts", { p_league: id, p_rows: rows }); if (x.error) return toast(x.error.message, "error");
      var probs = (x.data.problems || []).concat(bad.map(function (b) { return b + ": could not read a number"; }));
      toast("Saved " + x.data.saved + " number" + (x.data.saved === 1 ? "" : "s") + (probs.length ? ". Check: " + probs.join("; ") : " ✓"), probs.length ? "warn" : "info"); $("ct-paste").value = ""; ctLoad();
    });
    on("ct-glsave", async function () { var x = await sb.rpc("league_set_group_link", { p_league: id, p_link: $("ct-gl").value }); toast(x.error ? x.error.message : x.data, x.error ? "error" : "info"); });
    var rpWhen = function (t) { return new Date(t).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };
    var rpLoad = async function (show) {
      var x = await sb.rpc("league_restore_points", { p_league: id }); if (x.error) { toast(x.error.message, "error"); return null; }
      var rows = x.data || [];
      if (show) $("rp-list").innerHTML = '<div class="muted small" style="margin-bottom:6px"><b>Now:</b> ' + P.filter(function (p) { return !p.withdrawn; }).length + " players · " + M.filter(function (m) { return m.b_id && m.status !== "void"; }).length + " matches · " + doneM.filter(function (m) { return m.b_id; }).length + " results</div>" + (rows.length ? rows.map(function (r) { return '<div class="mt" style="flex-wrap:wrap;gap:6px"><div class="t" style="flex:2;min-width:180px"><b>' + h(r.label) + '</b><div class="muted small">' + rpWhen(r.created_at) + (r.by_name ? " · " + h(r.by_name) : "") + " · " + r.players + " players · " + r.matches + " matches · " + r.results + ' results</div></div><button data-rp="' + r.id + '" data-rl="' + h(r.label) + '">Go back to this</button></div>'; }).join("") : '<div class="muted">No restore points yet.</div>');
      return rows;
    };
    var rpGo = async function (snapId, label) { if (!confirm("Go back to: " + label + "?\n\nPlayers, fixtures and results return to how they were then. Anything done since is replaced. The current state is saved first, so you can undo this.")) return; var x = await sb.rpc("restore_league_snapshot", { p_snapshot: snapId }); toast(x.error ? x.error.message : x.data, x.error ? "error" : "info"); again(); };
    on("rp-show", function () { rpLoad(true); });
    on("rp-undo", async function () { var rows = await rpLoad(false); if (!rows) return; if (!rows.length) return toast("Nothing to undo yet.", "warn"); rpGo(rows[0].id, rows[0].label); });
    on("rp-save", async function () { var x = await sb.rpc("league_save_restore_point", { p_league: id, p_label: $("rp-name").value }); toast(x.error ? x.error.message : x.data, x.error ? "error" : "info"); if (!x.error) { $("rp-name").value = ""; if ($("rp-list").innerHTML) rpLoad(true); } });
    on("gen", async function () { var x = await sb.rpc("generate_league_fixtures", { p_league: id }); toast(x.error ? x.error.message : x.data, x.error ? "error" : "info"); again(); });
    on("del", async function () { if (!confirm("Delete this league and all its results? This cannot be undone.")) return; var x = await sb.from("leagues").delete().eq("id", id); if (x.error) return toast(x.error.message, "error"); window.KR_ACT && window.KR_ACT.log("league deleted", L.name, {}); location.hash = ""; });
    on("f-add", async function () { var a = $("f-a").value, b = $("f-b").value; if (a === b) return toast("Choose two different players.", "warn"); var due = $("f-due").value, rnd = +$("f-round").value || 1, warn = fixtureWarnings(M, null, a, b, rnd, name); if (warn.length && !confirm(warn.join("\n") + "\n\nAdd it anyway?")) return; var x = await sb.from("league_matches").insert({ league_id: id, stage: L.format === "swiss" ? "swiss" : "league", round: rnd, a_id: a, b_id: b, due_at: due ? new Date(due).toISOString() : null, court: $("f-court").value.trim() || null }); if (x.error) return toast(x.error.message, "error"); if (L.status === "open" && L.approval === "approved") await sb.from("leagues").update({ status: "in_progress" }).eq("id", id); toast("Fixture added ✓"); again(); });
    on("settings", function () { settingsModal(L, again); });
    if (swissInfo) {
      var SW = swissInfo, swErr = function (x) { toast(x.error ? x.error.message : x.data, x.error ? "error" : "info"); again(); };
      on("sw-save", async function () { var v = $("sw-n").value.trim() ? +$("sw-n").value : null; if (v !== null && (v < 1 || v > 40 || v < SW.last)) return toast("Choose a number between " + Math.max(1, SW.last) + " and 40, or leave it blank.", "warn"); var x = await sb.from("leagues").update({ swiss_rounds: v }).eq("id", id); toast(x.error ? x.error.message : "Saved ✓", x.error ? "error" : "info"); again(); });
      var saveDeadline = async function () { if (!$("sw-dl").value) return true; var rd = Object.assign({}, L.round_deadlines || {}); rd[SW.last + 1] = new Date($("sw-dl").value).toISOString(); var u = await sb.from("leagues").update({ round_deadlines: rd }).eq("id", id); if (u.error) { toast(u.error.message, "error"); return false; } return true; };
      on("sw-dls", async function () { if (!$("sw-dl").value) return toast("Choose the date and time first.", "warn"); if (await saveDeadline()) { toast("Deadline saved ✓"); again(); } });
      on("sw-next", async function () {
        if (SW.left > 0 && !confirm("Round " + SW.last + " still has " + SW.left + " unplayed match" + (SW.left === 1 ? "" : "es") + ". Unplayed matches do not count when pairing. Pair the next round anyway?")) return;
        if (SW.planned && SW.last >= SW.planned && !confirm("This goes past the " + SW.planned + " rounds you planned. The total will go up to " + (SW.last + 1) + ". Continue?")) return;
        if (!(await saveDeadline())) return; swErr(await sb.rpc("swiss_pair_round", { p_league: id, p_round: SW.last + 1, p_method: $("sw-m").value || null }));
      });
      on("sw-redo", async function () {
        var method = $("sw-m").value || null, call = function (force) { return sb.rpc("swiss_redo_round", { p_league: id, p_round: SW.last, p_force: force, p_method: method }); };
        if (!confirm("Pair round " + SW.last + " again? The current pairings are replaced.")) return;
        var x = await call(false);
        if (x.error && /already has results/i.test(x.error.message)) { if (!confirm("Round " + SW.last + " already has results. Redoing it deletes those results too. Redo anyway?")) return; x = await call(true); }
        swErr(x);
      });
      on("sw-del", async function () {
        var call = function (force) { return sb.rpc("swiss_delete_round", { p_league: id, p_round: SW.last, p_force: force }); };
        if (!confirm("Delete round " + SW.last + "?")) return;
        var x = await call(false);
        if (x.error && /already has results/i.test(x.error.message)) { if (!confirm("Round " + SW.last + " already has results. Delete the round and its results?")) return; x = await call(true); }
        swErr(x);
      });
      on("sw-fin", async function () { if (!confirm("Finish this league? You can reopen it later.")) return; var x = await sb.rpc("finish_league", { p_league: id }); toast(x.error ? x.error.message : "League finished 🏆", x.error ? "error" : "info"); again(); });
      on("sw-reopen", async function () { var x = await sb.rpc("reopen_league", { p_league: id }); toast(x.error ? x.error.message : "League reopened.", x.error ? "error" : "info"); again(); });
    }
    root.onclick = async function (e) {
      var hr = e.target.closest && e.target.closest("[data-hist]"); if (hr && $("hist-sel")) { $("hist-sel").value = hr.dataset.hist; $("hist-list").innerHTML = histRows(hr.dataset.hist); $("hist-box").scrollIntoView({ behavior: "smooth", block: "start" }); return; }
      var d = e.target.dataset || {}, mm = function (mid) { return M.filter(function (m) { return m.id === mid; })[0]; };
      if (d.rp) return rpGo(d.rp, d.rl);
      if (d.lk) return ctLinkFlow(d.lk, d.ln);
      if (d.cf) { e.preventDefault(); var cp = d.cf.split("|"), cr = await sb.rpc("league_link_player", { p_participant: cp[0], p_profile: cp[1] }); toast(cr.error ? cr.error.message : cr.data, cr.error ? "error" : "info"); return ctLoad(); }
      if (d.ul) { var ul = await sb.rpc("league_link_player", { p_participant: d.ul, p_profile: null }); toast(ul.error ? ul.error.message : ul.data, ul.error ? "error" : "info"); return ctLoad(); }
      if (d.ext) { var ex = await sb.from("league_matches").update({ due_at: new Date(Date.now() + 3 * 864e5).toISOString() }).eq("id", d.ext); toast(ex.error ? ex.error.message : "Given 3 more days ✓", ex.error ? "error" : "info"); return again(); }
      if (d.wom) return walkoverModal(L, mm(d.wom), name, again);
      if (d.reset) { if (!confirm("Put this match back to not played? The score or walkover is cleared. A restore point is saved first.")) return; var rr = await sb.rpc("league_reset_match", { p_match: d.reset }); toast(rr.error ? rr.error.message : rr.data, rr.error ? "error" : "info"); return again(); }
      if (d.wd) { e.preventDefault(); return withdrawFlow(L, P.filter(function (x) { return x.id === d.wd; })[0], M, again); }
      if (d.re) { e.preventDefault(); var rx = await sb.rpc("league_reinstate_player", { p_participant: d.re }); toast(rx.error ? rx.error.message : rx.data, rx.error ? "error" : "info"); return again(); }
      if (d.rm) { e.preventDefault(); if (M.some(function (m) { return m.a_id === d.rm || m.b_id === d.rm; })) return toast("This player has matches. Use withdraw so their results are kept.", "warn"); var x = await sb.from("league_participants").delete().eq("id", d.rm); if (x.error) return toast(x.error.message, "error"); return again(); }
      if (d.score) return scoreModal(L, mm(d.score), name, can, again);
      if (d.ok) { var r = await sb.rpc("respond_league_result", { p_match: d.ok, p_accept: true }); toast(r.error ? r.error.message : r.data, r.error ? "error" : "info"); return again(); }
      if (d.dis) { var why = prompt("Why do you disagree with the score? (the league admin will see this)"); if (why === null) return; var r2 = await sb.rpc("respond_league_result", { p_match: d.dis, p_accept: false, p_note: why }); toast(r2.error ? r2.error.message : r2.data, r2.error ? "error" : "info"); return again(); }
      if (d.cancel) { await sb.rpc("cancel_league_report", { p_match: d.cancel }); return again(); }
      if (d.wo) { if (!confirm("Claim a walkover? Only do this if your opponent did not turn up. The league admin will check it.")) return; var r3 = await sb.rpc("claim_league_walkover", { p_match: d.wo }); toast(r3.error ? r3.error.message : r3.data, r3.error ? "error" : "info"); return again(); }
      if (d.woy || d.won) { var r4 = await sb.rpc("resolve_league_walkover", { p_match: d.woy || d.won, p_approve: !!d.woy }); if (r4.error) return toast(r4.error.message, "error"); return again(); }
      if (d.delm) { if (!confirm("Delete this fixture?")) return; var x2 = await sb.from("league_matches").delete().eq("id", d.delm); if (x2.error) return toast(x2.error.message, "error"); return again(); }
      if (d.edit) return fixtureModal(L, mm(d.edit), P, M, again);
      if (d.proof) { e.preventDefault(); var u = await sb.storage.from("league-proofs").createSignedUrl(d.proof, 120); if (u.error) return toast("Could not open the photo.", "error"); window.open(u.data.signedUrl, "_blank", "noopener"); }
    };
  }
  function choiceModal(title, text, buttons) {
    return new Promise(function (resolve) {
      var old = $("ch-modal"); if (old) old.remove();
      var box = document.createElement("div"); box.id = "ch-modal"; box.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:12px";
      box.innerHTML = '<div style="background:#fff;border-radius:16px;max-width:440px;width:100%;padding:16px;font:15px/1.45 system-ui,sans-serif"><b style="font-size:1.05rem">' + h(title) + '</b><p class="muted" style="margin:6px 0 10px">' + h(text) + '</p><div class="acts" style="flex-direction:column;align-items:stretch">' + buttons.map(function (b, i) { return '<button class="' + (b.cls || "") + '" data-i="' + i + '" style="padding:11px 14px;text-align:left">' + h(b.label) + "</button>"; }).join("") + '<button data-i="-1" style="padding:11px 14px">Back</button></div></div>';
      document.body.appendChild(box);
      box.addEventListener("click", function (e) { var t = e.target.closest("[data-i]"); if (!t && e.target !== box) return; box.remove(); resolve(t && +t.dataset.i >= 0 ? buttons[+t.dataset.i].value : null); });
    });
  }
  async function walkoverModal(L, m, name, done) {
    var A = name[m.a_id] || "Player 1", B = name[m.b_id] || "Player 2";
    var v = await choiceModal("Record a result", A + " v " + B + ". What happened?", [{ label: A + " won (score not known)", value: "ra", cls: "go" }, { label: B + " won (score not known)", value: "rb", cls: "go" }, { label: "A draw (rain, or no date that works)", value: "rd" }, { label: A + " wins by walkover", value: "a" }, { label: B + " wins by walkover", value: "b" }, { label: "Cancel the match (it does not count for anyone)", value: "void", cls: "no" }]);
    if (!v) return;
    var x = v === "void" ? await sb.rpc("league_void_match", { p_match: m.id }) : v.charAt(0) === "r" ? await sb.rpc("league_set_result_only", { p_match: m.id, p_result: v === "ra" ? "a" : v === "rb" ? "b" : "draw" }) : await sb.rpc("league_set_walkover", { p_match: m.id, p_winner: v === "a" ? m.a_id : m.b_id });
    toast(x.error ? x.error.message : v === "void" ? "Match cancelled." : v === "rd" ? "Recorded as a draw ✓" : "Result recorded ✓", x.error ? "error" : "info"); done();
  }
  async function withdrawFlow(L, p, M, done) {
    var open = M.filter(function (m) { return m.b_id && (m.a_id === p.id || m.b_id === p.id) && ["scheduled", "disputed", "reported", "walkover_claim"].indexOf(m.status) >= 0; }).length;
    var v = await choiceModal("Withdraw " + p.name + "?", "Their played matches stay on record and in the table, marked as withdrawn. You can bring them back later." + (open ? " They have " + open + " unplayed match" + (open === 1 ? "" : "es") + ". What should happen to " + (open === 1 ? "it" : "them") + "?" : ""),
      open ? [{ label: "Opponents get walkover wins", value: "walkover", cls: "go" }, { label: "Cancel those matches", value: "void" }] : [{ label: "Withdraw " + p.name, value: "walkover", cls: "go" }]);
    if (!v) return;
    var x = await sb.rpc("league_withdraw_player", { p_participant: p.id, p_open: v }); toast(x.error ? x.error.message : x.data, x.error ? "error" : "info"); done();
  }
  function fixtureWarnings(M, self, a, b, rnd, name) {
    var w = [];
    [a, b].forEach(function (pid) { var o = M.filter(function (m) { return m.round === rnd && m.status !== "void" && (!self || m.id !== self.id) && (m.a_id === pid || m.b_id === pid); }); if (o.length) w.push((name[pid] || "A player") + " already plays in round " + rnd + "."); });
    var met = M.filter(function (m) { return m.status !== "void" && (!self || m.id !== self.id) && m.b_id && ((m.a_id === a && m.b_id === b) || (m.a_id === b && m.b_id === a)); });
    if (met.length) w.push((name[a] || "They") + " and " + (name[b] || "they") + " have already been drawn against each other (round " + met[0].round + ").");
    return w;
  }
  function fixtureModal(L, m, P, M, done) {
    var old = $("fx-modal"); if (old) old.remove();
    var name = {}; P.forEach(function (p) { name[p.id] = p.name; });
    var locked = m.status !== "scheduled", opts = function (sel) { return P.map(function (p) { return '<option value="' + p.id + '"' + (p.id === sel ? " selected" : "") + ">" + h(p.name) + (p.withdrawn ? " (withdrawn)" : "") + "</option>"; }).join(""); };
    var loc = m.due_at ? new Date(new Date(m.due_at).getTime() - new Date(m.due_at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
    var box = document.createElement("div"); box.id = "fx-modal"; box.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:12px";
    box.innerHTML = '<div id="lg" style="background:#fff;border-radius:16px;max-width:460px;width:100%;max-height:92vh;overflow:auto;padding:16px;font:15px/1.45 system-ui,sans-serif"><div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:1.05rem">Edit fixture</b><button data-x style="border:0;background:#eef6d9;border-radius:99px;padding:6px 12px;cursor:pointer">✕</button></div>' +
      (locked ? '<div class="muted small" style="margin:6px 0">This match already has a score or a claim, so the players are fixed. Use <b>Edit</b> on the score to change the result. You can still change the round, date and court.</div>' : "") +
      '<div class="g2"><div><label class="l">Player 1</label><select id="fx-a"' + (locked ? " disabled" : "") + ">" + opts(m.a_id) + '</select></div><div><label class="l">Player 2</label><select id="fx-b"' + (locked ? " disabled" : "") + ">" + opts(m.b_id) + '</select></div></div>' +
      '<div class="g2"><div><label class="l">Round</label><input id="fx-r" type="number" min="1" value="' + m.round + '"></div><div><label class="l">Court</label><input id="fx-c" value="' + h(m.court || "") + '"></div></div>' +
      '<label class="l">Date and time (blank = none)</label><input id="fx-d" type="datetime-local" value="' + loc + '">' +
      '<button class="btn btn-primary" id="fx-save" style="width:100%;margin-top:12px">Save fixture</button></div>';
    document.body.appendChild(box);
    box.addEventListener("click", async function (e) {
      if (e.target === box || (e.target.dataset && e.target.dataset.x !== undefined)) return box.remove();
      if (e.target.id !== "fx-save") return;
      var a = $("fx-a").value, b = $("fx-b").value, rnd = +$("fx-r").value || 1; if (a === b) return toast("Choose two different players.", "warn");
      var warn = locked ? [] : fixtureWarnings(M, m, a, b, rnd, name); if (warn.length && !confirm(warn.join("\n") + "\n\nSave it anyway?")) return;
      var upd = { round: rnd, court: $("fx-c").value.trim() || null, due_at: $("fx-d").value ? new Date($("fx-d").value).toISOString() : null }; if (!locked) { upd.a_id = a; upd.b_id = b; }
      e.target.disabled = true; var x = await sb.from("league_matches").update(upd).eq("id", m.id); if (x.error) { e.target.disabled = false; return toast(x.error.message, "error"); }
      box.remove(); toast("Fixture saved ✓"); done();
    });
  }
  function settingsModal(L, done) {
    var box = document.createElement("div"); box.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:12px";
    box.innerHTML = '<div id="st-box" style="background:#fff;border-radius:16px;max-width:520px;width:100%;max-height:92vh;overflow:auto;padding:16px"><div style="display:flex;justify-content:space-between"><b>League settings</b><button data-x style="border:0;background:#eef6d9;border-radius:99px;padding:6px 12px;cursor:pointer">✕</button></div><div id="lg"><label class="l">Name</label><input id="e-name" value="' + h(L.name) + '"><label class="l">About</label><textarea id="e-desc" rows="2">' + h(L.description || "") + '</textarea><label class="l">Venue</label><input id="e-venue" value="' + h(L.venue || "") + '">' + (L.show_rules !== false || isDev() ? '<label class="l">Rules</label><textarea id="e-rules" rows="3">' + h(L.rules || "") + "</textarea>" : "") + scoringFields(L) +
      '' + (L.format === "swiss" ? '<div style="background:#f6f9ee;border-radius:12px;padding:10px 12px;margin-top:10px"><b>Swiss settings</b><label class="l">Pairing from round 2 onwards</label><select id="e-sw-pair"><option value="standings">Strongest v strongest (most wins, then game difference)</option><option value="last_round">Winners of the last round play each other</option><option value="random">Random</option></select><label class="l">Round 1 pairing</label><select id="e-sw-first"><option value="seed">By seeding (top half v bottom half)</option><option value="random">Random draw</option></select><label style="display:flex;gap:8px;align-items:center;margin:8px 0 2px"><input type="checkbox" id="e-sw-rematch" style="width:auto"> Avoid pairing the same two players twice</label><label style="display:flex;gap:8px;align-items:center;margin:4px 0"><input type="checkbox" id="e-sw-late" style="width:auto"> Allow players to be added after round 1 has started</label></div>' : "") + '' + (isDev() ? '<label style="display:flex;gap:8px;align-items:flex-start;margin:10px 0"><input type="checkbox" id="e-pod" style="width:auto;margin-top:3px"> <span>Only the players (and organizers) see fixtures, scores and match history. Everyone else sees just the table.</span></label>' : "") + '<label style="display:flex;gap:8px;align-items:flex-start;margin:10px 0"><input type="checkbox" id="e-pcr" style="width:auto;margin-top:3px"> <span>Players can enter, confirm and dispute their own scores. Untick this so only the organizers enter scores.</span></label>' + (isDev() ? '<label style="display:flex;gap:8px;align-items:flex-start;margin:10px 0"><input type="checkbox" id="e-lock" style="width:auto;margin-top:3px"> <span>Lock this tournament. On the league list only the banner shows, and only its signed-in players (and organizers) can open it.</span></label><label style="display:flex;gap:8px;align-items:flex-start;margin:10px 0"><input type="checkbox" id="e-showrules" style="width:auto;margin-top:3px"> <span>Show the rules on the league page.</span></label><label style="display:flex;gap:8px;align-items:flex-start;margin:10px 0"><input type="checkbox" id="e-hide" style="width:auto;margin-top:3px"> <span>Hide the actual scores (sets and games). People see only who won and the points. Only the developer sees scores.</span></label>' : "") + '<label class="l">Status</label><select id="e-status"><option value="open"' + (L.status === "open" ? " selected" : "") + '>Open to join</option><option value="in_progress"' + (L.status === "in_progress" ? " selected" : "") + '>In progress</option><option value="finished"' + (L.status === "finished" ? " selected" : "") + '>Finished</option></select><label style="display:flex;gap:8px;align-items:center;margin:10px 0"><input type="checkbox" id="e-open" style="width:auto"' + (L.open_registration ? " checked" : "") + '> Members can enter themselves</label><button class="btn btn-primary" id="e-save" style="width:100%">Save settings</button></div></div>';
    document.body.appendChild(box); box.querySelectorAll("input,select,textarea").forEach(function (i) { if (i.type !== "checkbox") i.style.cssText = "width:100%;padding:9px;border:1.5px solid #dfe6d3;border-radius:8px;font:inherit;background:#fff"; });
    wireScoring();
    if ($("e-lock")) { $("e-lock").checked = !!L.players_only; $("e-showrules").checked = L.show_rules !== false; $("e-hide").checked = !!L.hide_scores; $("e-pod").checked = !!L.players_only_details; } $("e-pcr").checked = L.players_can_report !== false;
    if (L.format === "swiss") { $("e-sw-pair").value = L.swiss_pairing || "standings"; $("e-sw-first").value = L.swiss_first_round || "seed"; $("e-sw-rematch").checked = L.swiss_avoid_rematch !== false; $("e-sw-late").checked = L.allow_late_entry !== false; }
    box.addEventListener("click", async function (e) {
      if (e.target === box || (e.target.dataset && e.target.dataset.x !== undefined)) return box.remove();
      if (e.target.id === "e-save") { var s = readScoring(), x = await sb.from("leagues").update(Object.assign({ name: $("e-name").value.trim() || L.name, description: $("e-desc").value.trim() || null, venue: $("e-venue").value.trim() || null, status: $("e-status").value, open_registration: $("e-open").checked, match_format: s.p_match_format, games_per_match: s.p_games_per_match, games_to_win: s.p_games_to_win, tiebreak_to: s.p_tiebreak_to, final_set_match_tiebreak: s.p_final_mt, rank_by: readPoints().rank_by, points_win: readPoints().points_win, points_loss: readPoints().points_loss, points_draw: readPoints().points_draw, set_decider: readPoints().set_decider, confirm_hours: s.p_confirm_hours, players_can_report: $("e-pcr").checked }, $("e-lock") ? { players_only_details: $("e-pod").checked, players_only: $("e-lock").checked, show_rules: $("e-showrules").checked, hide_scores: $("e-hide").checked } : {}, $("e-rules") ? { rules: $("e-rules").value.trim() || null } : {}, L.format === "swiss" ? { swiss_pairing: $("e-sw-pair").value, swiss_first_round: $("e-sw-first").value, swiss_avoid_rematch: $("e-sw-rematch").checked, allow_late_entry: $("e-sw-late").checked } : {})).eq("id", L.id); if (x.error) return toast(x.error.message, "error"); window.KR_ACT && window.KR_ACT.log("league settings changed", L.name, {}); box.remove(); toast("Saved ✓"); done(); }
    });
  }
  document.addEventListener("DOMContentLoaded", start);
  window.KR_LEAGUE_TEST = { standings: standings, validate: validate, scoreText: scoreText };
})();
