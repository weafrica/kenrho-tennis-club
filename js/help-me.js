// "Help me" — role-aware how-to guides, read-aloud, and a message to the club. Replaces the old support bubble.
(function () {
  "use strict";
  if (window.__krHelp) return; window.__krHelp = true;
  var sb = window.sb;
  var page = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  var ROLE = { key: "visitor", label: "Visitor", profile: null, shop: null };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };

  // ---------------------------------------------------------------- the guides
  var G = {
    join: ["How do I join the club?", ["Tap “Join the club” and sign in with Google.", "Fill in the form and sign with your finger.", "Tap “Send to the secretary”. You can download your completed form.", "Pay your fee using the details on the form and keep your proof of payment."], ["Open the form", "join.html"], "register member membership sign up form fees"],
    pay: ["How do I pay and send proof of payment?", ["Open “My membership”.", "Pay using the bank details shown under “How to pay”. Use your name and category as the reference.", "Tap “Upload proof of payment”, enter the amount, add a photo or PDF of the proof and submit.", "The treasurer checks it. Your receipt appears under “My payments” once it is verified."]],
    shopBuy: ["How do I buy something in the shop?", ["Open the Shop and tap + on any item, or open it to choose how many.", "Tap the cart, then “Check out”.", "Choose WhatsApp, Card (when available) or EFT. For EFT, pay into the bank details shown and attach your proof of payment.", "The shop team approves EFT orders after checking the money. You can see the status under “My orders” and download your receipt once it is approved."]],
    install: ["How do I install the app?", ["Use Chrome on Android, or Safari on iPhone.", "When the “Install the KenRho app” box appears, tap Install. On iPhone tap Share, then “Add to Home Screen”.", "Open KenRho from your home screen. You stay signed in, and the natural voice downloads quietly in the background."]],
    listen: ["How do I have text read to me?", ["Tap the green 🔊 Listen button under any paragraph longer than ten words.", "Tap again to pause or resume.", "The natural voice downloads once in the background after you install the app. Until it is ready, your phone's own voice is used."]],
    stay: ["I keep being asked to sign in", ["Sign in once with Google and stay on the same browser or the installed app.", "Do not use private or incognito mode, and do not clear the site's data.", "If it keeps happening, tell us below and we will look into it."]],
    balance: ["Where do I see what I owe?", ["Open “My membership”.", "Your account card shows the fee, what you have paid and any balance.", "Invoices and payments are listed further down, with a PDF for each."]],
    family: ["How do I link to my family membership?", ["Open “My membership”.", "Choose Family when you register, then type your family's name in “Link to your family membership”.", "Send it to the treasurer. Once confirmed, the family balance shows on your account."]],
    approve: ["How do I approve members and payments?", ["Open Admin → Members and tap Approve on new sign-ups.", "Open Receipts, check the proof against the bank statement, then Verify or Reject.", "Verifying posts the payment to the accounts and updates the member's invoice."]],
    content: ["How do I change what is on the website?", ["Sign in and open any public page, for example the home page.", "Tap “✏️ Edit page” at the bottom of the screen. Every piece of text becomes editable.", "Click the text, type your change and click away. It saves automatically. Use “Undo my edits” to go back to the original."]],
    register: ["How do I use the membership register?", ["Admin → Membership register shows everyone for the season shown at the top.", "Tap a member to open their card. Everything saves as you type.", "Use “Record a payment” when money arrives. “Add & make receipt” creates the receipt for you.", "Use the filters to see who owes money or has not sent a form."]],
    docs: ["How do I make an invoice or receipt?", ["Open Invoices & receipts, choose New invoice or New receipt.", "Pick the member. Their details and fee fill in. Remove or add any line you like.", "Tap “Save & download PDF”. Receipts can also be recorded in the accounts with one tick."]],
    statement: ["How do I send a member their statement of account?", ["Open the member in the register, or find them in Invoices & receipts.", "Tap “Statement of account”. It combines the invoices, receipts and balance in one PDF.", "Tap Share to send it by Gmail, Outlook or WhatsApp, or Download to save it."]],
    season: ["What is a season and when does the new one start?", ["A season is one membership year. It runs from 1 January to 31 December, for example 2027.", "On 1 January the new season opens by itself. Everyone on last season's register moves across with any unpaid balance, and the old season becomes view-only.", "The club's financial year for the accounts is separate and stays 1 July to 30 June.", "Older seasons stay on file. Use the season selector at the top of the register to look at them."]],
    accounts: ["Where are the accounting statements?", ["Admin → Accounts (treasurer and Saul only).", "Choose Month, Quarter or Year. You get the Income & Expenditure account, Balance Sheet, Cash Flow, T-accounts and the trial balance.", "Use Print / PDF to save a copy. Everything comes from the receipts, invoices and shop sales that were captured."]],
    sheet: ["How does the Google Sheet stay in step?", ["Open the membership register and tap “Google Sheet sync”.", "Follow the three steps once (paste the script into the sheet and paste the web app address back).", "After that, every change on the website updates the “Website register (auto)” tab within about a minute."]],
    memberlist: ["Where is the clear list of members?", ["Admin → Member list shows every member by category with contact details and payment status.", "Print it or save it as a PDF to share at meetings."]],
    shopAdd: ["How do I add a product?", ["Open the Shop, tap the ⚙️ icon, then Products → Add product.", "Enter the name, price, cost price and stock, choose a department and add a photo.", "Tap Save. It shows in the shop straight away."]],
    shopOrders: ["How do I approve an EFT order?", ["Shop → ⚙️ → Orders → Pending review.", "Tap “View proof” and check the money in the bank.", "Tap Approve. Stock is reduced, the sale goes into the accounts and a receipt and invoice are created automatically. Reject if the money is not there."]],
    shopDocs: ["How do I add a supplier invoice or receipt?", ["Open Shop records → Documents → Add document.", "Choose the type, enter the supplier, date and amount, say what it was for and how it was paid.", "Attach a PDF or take a photo. It is filed and posted to the accounts automatically."]],
    stock: ["How do I do a stock take?", ["Open Shop records → Stock take. A monthly sheet is created for you; you can also tap “Start a stock take now”.", "Count each item and type the number.", "The shop manager or treasurer finalises it. Any difference is posted to the accounts."]],
    coach: ["Coaches: how do I edit my page?", ["Ask an admin to add your sign-in email to your coach card.", "Sign in, open “Coaching” and tap “Edit” on your card.", "Change your details or pictures and tap “Save”."], ["Open Coaching", "coach.html"], "photo rates times"],
    appoint: ["How do I appoint officers?", ["Sign in with the club account and open Admin → Officers.", "Type the person's email next to the role and tap Appoint. The old holder of treasurer, secretary or chairman moves to committee.", "The shop team and the coach are appointed on the same page."]],
    signin: ["How do I sign in?", ["Tap “Sign in” or “Member login”.", "Choose your Google account. There is no separate password to remember.", "Use the same Google account every time."], ["Sign in", "auth.html"], "login log in password account"],
    book: ["How do I reserve a court?", ["Tap the green “Play” button or “Reserve a court”.", "Pick a day, time and court, then follow the steps.", "Courts are open 6am to 6pm, seven days a week."], ["Reserve a court", "https://kenrho.vercel.app/reservations"], "booking book play time"],
    leagues: ["Where are the tournaments, fixtures and results?", ["Sign in first. Tournaments are only shown to signed-in people.", "Tap “Leagues” and choose a tournament.", "You will see the table, fixtures and who won."], ["Open Leagues", "leagues.html"], "league tournament table matches opponent championship log"],
    scores: ["Why can't I see the scores?", ["Scores are shown only to that tournament's players and organisers.", "If you are playing, open the tournament and find “Are you playing in this league?”.", "Enter your phone number and tap “Link me”.", "Still missing? Message the organiser below."], ["Open Leagues", "leagues.html"], "score result hidden link phone played"],
    result: ["How do I enter or confirm a match score?", ["Sign in and open the tournament.", "Find your match and tap “Enter score”.", "If your opponent entered it, tap “Confirm”, or “Dispute” if it is wrong."], ["Open Leagues", "leagues.html"], "report result score walkover dispute"],
    calendar: ["What is happening at the club?", ["Tap “Calendar” to see events and matches.", "“Coming up” on the home page shows the next ones."], ["Open calendar", "calendar.html"], "events dates social schedule"],
    lessons: ["How do I get tennis lessons?", ["Tap “Coaching”.", "Choose a coach and tap “WhatsApp” or “Email” to arrange a time."], ["See the coaches", "coach.html"], "coach lesson junior training learn"],
    coachAdmin: ["How do I add or remove a coach?", ["Open “Coaching” and tap “Add a coach”, then “Save”.", "Tap “Edit” on the card to add pictures and the coach's sign-in email.", "Use “Move to past coaches” when a coach leaves."], ["Open Coaching", "coach.html"], "past coach"],
    forms: ["Where are the new membership forms?", ["Sign in as secretary and open your Dashboard.", "Tap “Membership forms”.", "Under “Forms sent”, tap “Download”.", "Under “Secretary: Google Drive folder”, pick a folder or follow the steps to connect Google Drive."], ["Open the forms", "join.html#drive"], "secretary applications drive folder download connect google"],
  };
  var PAGE = {
    "index.html": ["join", "book", "leagues"], "": ["join", "book", "leagues"], "join.html": ["join", "signin", "forms"], "leagues.html": ["scores", "result", "leagues"],
    "coach.html": ["lessons", "coach", "coachAdmin"], "calendar.html": ["calendar", "book"], "shop.html": ["shopBuy", "shopAdd", "shopOrders"], "dashboard.html": ["pay", "balance", "family"],
    "auth.html": ["signin", "stay"], "admin.html": ["approve", "content", "register"], "admin-sheet.html": ["register", "statement", "season", "sheet"],
    "admin-documents.html": ["docs", "statement"], "admin-officers.html": ["appoint"], "admin-accounts.html": ["accounts"], "shop-records.html": ["shopDocs", "stock"],
    "members-list.html": ["memberlist"],
  };
  var BY_ROLE = {
    visitor: ["join", "signin", "book", "lessons", "leagues", "shopBuy", "install"], member: ["book", "leagues", "scores", "result", "calendar", "lessons", "pay", "balance", "family", "shopBuy", "install", "listen", "stay"],
    committee: ["approve", "content", "memberlist"], secretary: ["forms", "approve", "content", "memberlist", "register"], chairman: ["memberlist", "approve", "content", "accounts"],
    treasurer: ["register", "docs", "statement", "season", "accounts", "sheet", "approve", "shopOrders", "memberlist"],
    admin: ["forms", "coachAdmin", "approve", "content", "register", "docs", "statement", "season", "accounts", "sheet", "memberlist", "appoint", "shopOrders", "shopAdd", "shopDocs", "stock"],
    coach: ["coach", "book", "calendar"], shop_manager: ["shopAdd", "shopOrders", "shopDocs", "stock", "accounts"], shop_assistant: ["shopAdd", "shopOrders", "shopDocs", "stock"],
  };
  var LABEL = { visitor: "Visitor", member: "Member", committee: "Committee", secretary: "Secretary", chairman: "Chairman", treasurer: "Treasurer", admin: "Administrator", coach: "Coach", shop_manager: "Shop manager", shop_assistant: "Shop assistant" };

  // ---------------------------------------------------------------- contacts (secretary updates by itself)
  var CLUB = "kenrhoparktennisclub@gmail.com", SEC = { name: "Saul", phone: "069 436 2789" };
  function intl(p) { return String(p).replace(/\D/g, "").replace(/^0/, "27"); }
  function mail() { return "mailto:" + CLUB + "?subject=" + encodeURIComponent("Help with the KenRho website"); }
  if (sb) sb.rpc("site_secretary").then(function (r) { var x = r.data && r.data[0]; if (x && x.phone) SEC = x; });

  // ---------------------------------------------------------------- UI
  var root = document.createElement("div"); root.id = "kr-help-root";
  var css = document.createElement("style");
  css.textContent = "#kr-help-btn{position:fixed;left:14px;bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:84;background:#1f3d1a;color:#fff;border:0;border-radius:99px;padding:11px 16px;font:700 .88rem system-ui,sans-serif;box-shadow:0 8px 22px rgba(0,0,0,.3);cursor:pointer;display:flex;align-items:center;gap:6px}" +
    "#kr-help-ov{position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:2147482000;display:none;align-items:flex-end;justify-content:center}#kr-help-ov.on{display:flex}" +
    "#kr-help-sheet{background:#fbfcf7;color:#1b2a17;width:100%;max-width:520px;max-height:88vh;overflow:auto;border-radius:20px 20px 0 0;font:16px/1.5 system-ui,sans-serif;padding:16px 16px calc(20px + env(safe-area-inset-bottom,0px))}@media(min-width:640px){#kr-help-ov{align-items:center}#kr-help-sheet{border-radius:20px}}" +
    "#kr-help-sheet h2{margin:0;font-size:1.25rem}#kr-help-sheet .rl{display:inline-block;background:#e8f1d6;color:#2f5a22;border-radius:99px;padding:2px 10px;font-size:.74rem;font-weight:700;margin-left:6px}" +
    "#kr-help-sheet input[type=search],#kr-help-sheet input[type=text],#kr-help-sheet input[type=email],#kr-help-sheet textarea{width:100%;padding:10px 12px;border:1.5px solid #dfe6d3;border-radius:10px;font:inherit;background:#fff;color:#1b2a17;margin:6px 0}" +
    "#kr-help-sheet details{background:#fff;border:1px solid #dfe6d3;border-radius:12px;padding:10px 12px;margin:7px 0}#kr-help-sheet summary{font-weight:700;cursor:pointer}#kr-help-sheet ol{margin:8px 0 6px;padding-left:20px}#kr-help-sheet li{margin:4px 0}" +
    "#kr-help-sheet .rb{position:sticky;top:-16px;z-index:3;display:flex;align-items:center;gap:6px;background:#fff;border:1px solid #cfe3b4;border-radius:12px;padding:6px 8px;margin:8px 0;font-size:.8rem}#kr-help-sheet .rb .sp button{border:0;border-radius:99px;padding:4px 8px;font:700 .7rem system-ui;cursor:pointer;background:#eef6d9;color:#1f3d1a}#kr-help-sheet .rb .sp button.on{background:#3c7a2e;color:#fff}#kr-help-sheet li.hl{background:#eef6d9;border-radius:6px}#kr-help-sheet .chips button{border:1px solid #dfe6d3;background:#fff;border-radius:99px;padding:3px 10px;margin:2px;font:600 .72rem system-ui;cursor:pointer;color:#5d6b57;text-transform:uppercase;letter-spacing:.04em}#kr-help-sheet .spk{border:0;background:#eef6d9;border-radius:50%;width:28px;height:28px;cursor:pointer;margin-left:8px}" +
    "#kr-help-sheet h3{margin:16px 0 4px;font-size:.78rem;text-transform:uppercase;letter-spacing:.08em;color:#5d6b57}#kr-help-sheet .hb{border:0;border-radius:99px;padding:10px 16px;font:700 .86rem system-ui;cursor:pointer;background:#3c7a2e;color:#fff}#kr-help-sheet .hb.o{background:#fff;color:#1b2a17;border:1px solid #dfe6d3}";
  document.head.appendChild(css);
  root.innerHTML = '<button id="kr-help-btn" aria-haspopup="dialog">❓ Help me</button><div id="kr-help-ov" role="dialog" aria-label="Help me"><div id="kr-help-sheet"></div></div>';
  document.body.appendChild(root);
  var ov = root.querySelector("#kr-help-ov"), sheet = root.querySelector("#kr-help-sheet");

  function guideHtml(k, idx) {
    var g = G[k]; if (!g) return "";
    var id = "kr-help-g-" + idx + "-" + k;
    return '<details data-k="' + k + '"><summary>' + esc(g[0]) + '</summary><div id="' + id + '"><ol>' + g[1].map(function (s, n) { return '<li data-line="' + n + '">' + esc(s) + "</li>"; }).join("") + '</ol>' + (g[2] ? '<a class="hb" style="display:inline-block;text-decoration:none;margin:0 6px 6px 0" href="' + esc(g[2][1]) + '">' + esc(g[2][0]) + ' →</a>' : "") + '</div><button type="button" class="hb o" data-speak="' + k + '" style="margin-top:4px;padding:6px 12px;font-size:.78rem">🔊 Read this aloud</button></details>';
  }
  function build(q) {
    q = (q || "").toLowerCase();
    var seen = {}, out = "", i = 0;
    var section = function (title, keys) {
      var h = ""; keys.forEach(function (k) { if (seen[k] || !G[k]) return; var text = (G[k][0] + " " + G[k][1].join(" ") + " " + (G[k][3] || "")).toLowerCase(); if (q && q.trim().split(/\s+/).some(function (w) { return text.indexOf(w) < 0; })) return; seen[k] = 1; h += guideHtml(k, i++); });
      return h ? "<h3>" + title + "</h3>" + h : "";
    };
    out += section("On this page", PAGE[page] || []);
    out += section("For you as " + (LABEL[ROLE.key] || "a visitor").toLowerCase(), BY_ROLE[ROLE.key] || []);
    out += section("Everyone", ["join", "signin", "book", "leagues", "scores", "calendar", "lessons", "pay", "shopBuy", "install", "listen", "stay"]);
    if (q) out += section("More answers", Object.keys(G));
    if (!out) out = '<p style="color:#5d6b57">No guide matches that. Send us a message below and we will help.</p>';
    return out;
  }
  function render() {
        sheet.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center"><h2>Help me <span class="rl">' + esc(LABEL[ROLE.key]) + '</span></h2><button class="hb o" data-close>Close</button></div>' +
      '<p style="margin:10px 0 6px">Secretary: <b>' + esc(SEC.name) + '</b> · ' + esc(SEC.phone) + '</p><div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"><a class="hb" style="text-decoration:none" href="https://wa.me/' + intl(SEC.phone) + '">WhatsApp</a><a class="hb o" style="text-decoration:none" href="tel:+' + intl(SEC.phone) + '">Call</a><a class="hb o" style="text-decoration:none" href="' + mail() + '">Email the club</a></div>' +
      '<input type="search" id="kr-help-q" placeholder="Type a word: score, join, pay, court"><div class="chips" id="kr-help-chips"></div>' +
      '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0"><button type="button" class="hb o" id="kr-help-all" style="padding:6px 12px;font-size:.8rem">🔊 Read all guides aloud</button></div><div id="kr-help-bar"></div><div id="kr-help-list">' + build("") + "</div>" +
      '<h3>Still stuck? Message the club</h3><p style="margin:4px 0 8px">For further help, email <a href="' + mail() + '">' + CLUB + '</a></p><form id="kr-help-form"><input type="text" id="kr-help-name" placeholder="Your name" required><input type="email" id="kr-help-email" placeholder="Your email (so we can reply)"><textarea id="kr-help-msg" rows="3" placeholder="Tell us what went wrong" required></textarea>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="hb" type="submit">Send</button><a class="hb o" style="text-decoration:none" href="https://wa.me/' + intl(SEC.phone) + '?text=' + encodeURIComponent("Hi, I need help with the KenRho website (" + page + ")") + '" target="_blank" rel="noopener">WhatsApp the secretary</a></div><div id="kr-help-ok" style="margin-top:8px;font-weight:600"></div></form>';
    chips(); var p = ROLE.profile; if (p) { sheet.querySelector("#kr-help-name").value = p.full_name || ""; sheet.querySelector("#kr-help-email").value = p.email || ""; }
  }
  function open() { render(); ov.classList.add("on"); }
  root.querySelector("#kr-help-btn").addEventListener("click", open);
  ov.addEventListener("click", function (e) { if (e.target === ov || e.target.hasAttribute("data-close")) ov.classList.remove("on"); });
  sheet.addEventListener("input", function (e) { if (e.target.id === "kr-help-q") { sheet.querySelector("#kr-help-list").innerHTML = build(e.target.value); if (e.target.value && sheet.querySelector("details")) sheet.querySelector("details").open = true; if (window.KR_READ) sheet.querySelectorAll("[data-read-aloud]").forEach(function (b) { window.KR_READ.init(b); }); } });
  sheet.addEventListener("toggle", function () { if (window.KR_READ) sheet.querySelectorAll("[data-read-aloud]").forEach(function (b) { if (!b.dataset.state) window.KR_READ.init(b); }); }, true);
  sheet.addEventListener("submit", function (e) {
    e.preventDefault(); if (!sb) return;
    var ok = sheet.querySelector("#kr-help-ok"), row = { name: sheet.querySelector("#kr-help-name").value.trim(), email: sheet.querySelector("#kr-help-email").value.trim() || null, message: "[" + page + "] " + sheet.querySelector("#kr-help-msg").value.trim() };
    if (ROLE.profile) row.member_id = ROLE.profile.id;
    sb.from("support_messages").insert(row).then(function (r) { ok.textContent = r.error ? "Could not send. Please use WhatsApp instead." : "Sent ✓ — the club will get back to you."; if (!r.error) sheet.querySelector("#kr-help-msg").value = ""; });
  });
  // ---------------------------------------------------------------- recent searches (from the weafrica Rules reader)
  var RK = "kr-help-recent-v1", SK = "kr-help-speed-v1", DEFAULT_CHIPS = ["join", "court", "score", "pay", "coach"];
  function recent() { try { return JSON.parse(localStorage.getItem(RK)) || []; } catch (e) { return []; } }
  function addRecent(t) { t = (t || "").trim().toLowerCase(); if (t.length < 2) return; var r = [t].concat(recent().filter(function (x) { return x !== t; })).slice(0, 6); try { localStorage.setItem(RK, JSON.stringify(r)); } catch (e) {} }
  function chips() { var c = sheet.querySelector("#kr-help-chips"); if (!c) return; c.innerHTML = DEFAULT_CHIPS.map(function (t) { return '<button type="button" data-chip="' + esc(t) + '">' + esc(t) + "</button>"; }).join(""); }
  var qTimer = null;
  sheet.addEventListener("input", function (e) { if (e.target.id === "kr-help-q") { clearTimeout(qTimer); var v = e.target.value; qTimer = setTimeout(function () { addRecent(v); }, 800); } });
  sheet.addEventListener("click", function (e) { var c = e.target.dataset && e.target.dataset.chip; if (c) { var q = sheet.querySelector("#kr-help-q"); q.value = c; q.dispatchEvent(new Event("input", { bubbles: true })); } });

  // ---------------------------------------------------------------- read aloud with the phone's own voice
  // Ported from the Rules reader in weafrica/efootball-leagues: each guide is read as ONE passage (no stop at every full stop),
  // the current line is highlighted, speed is Slow/Normal/Fast and remembered, pause/resume on desktop only (it breaks phones),
  // and a keep-alive nudge on desktop stops the browser going silent after ~15 seconds.
  var speech = window.speechSynthesis || null, RATES = { slow: 0.75, normal: 1, fast: 1.35 };
  var rd = { token: 0, key: null, queue: [], qi: 0, all: false, paused: false, utter: null, watchdog: null, voices: [] };
  var mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "");
  var speed = (function () { try { var v = localStorage.getItem(SK); return RATES[v] ? v : "normal"; } catch (e) { return "normal"; } })();
  function loadVoices() { rd.voices = speech ? speech.getVoices() : []; }
  if (speech) { loadVoices(); speech.onvoiceschanged = loadVoices; try { speech.cancel(); } catch (e) {} var polls = 0, pv = setInterval(function () { loadVoices(); if (rd.voices.length || ++polls > 10) clearInterval(pv); }, 300); }
  function pickVoice() {
    var best = null, bs = -1e9; rd.voices.forEach(function (v) {
      var n = (v.name || "").toLowerCase(), l = (v.lang || "").toLowerCase().replace("_", "-"), sc = 0; if (l.indexOf("en") !== 0) return;
      if (/online \(natural\)|neural|natural/.test(n)) sc += 100; if (/premium|enhanced/.test(n)) sc += 85; if (/siri/.test(n)) sc += 70; if (/google/.test(n)) sc += 60; if (/espeak|compact|novelty|zarvox/.test(n)) sc -= 80;
      if (l === "en-za") sc += 30; else if (l === "en-gb") sc += 20; else if (l === "en-us") sc += 15; if (v.localService) sc += 4; if (sc > bs) { bs = sc; best = v; }
    }); return best;
  }
  function stopWatch() { if (rd.watchdog) { clearInterval(rd.watchdog); rd.watchdog = null; } }
  function paintBar() {
    var bar = sheet.querySelector("#kr-help-bar"); if (!bar) return;
    if (!rd.key) { bar.innerHTML = ""; return; }
    var cur = rd.queue[rd.qi] || {}, label = rd.all ? "Reading " + (rd.qi + 1) + " of " + rd.queue.length + " — " + cur.title : "Reading — " + cur.title;
    bar.innerHTML = '<div class="rb"><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">🔊 ' + esc(label) + '</span><span class="sp">' + ["slow", "normal", "fast"].map(function (k) { return '<button data-speed="' + k + '" class="' + (speed === k ? "on" : "") + '">' + k.charAt(0).toUpperCase() + k.slice(1) + "</button>"; }).join("") + "</span>" +
      (mobile ? "" : '<button class="hb o" data-pause style="padding:4px 9px">' + (rd.paused ? "▶" : "⏸") + "</button>") + '<button class="hb o" data-stop style="padding:4px 9px">⏹</button></div>';
  }
  function highlight(idx) { sheet.querySelectorAll("li.hl").forEach(function (l) { l.classList.remove("hl"); }); var d = sheet.querySelector('details[data-k="' + rd.key + '"]'); if (d && idx >= 0) { var li = d.querySelector('li[data-line="' + idx + '"]'); if (li) li.classList.add("hl"); } }
  function runOne(item, rate) {
    if (!speech) return; speech.cancel(); stopWatch(); var tok = ++rd.token;
    var segs = [], text = ""; segs.push({ s: 0, e: item.title.length + 2, i: -1 }); text += item.title + ". ";
    item.lines.forEach(function (l, i) { var c = l + ". "; segs.push({ s: text.length, e: text.length + c.length, i: i }); text += c; });
    var u = new SpeechSynthesisUtterance(text), v = pickVoice(); if (v) u.voice = v; u.lang = (v && v.lang) || "en-ZA"; u.rate = rate || RATES[speed];
    u.onboundary = function (ev) { if (rd.token !== tok) return; for (var k = 0; k < segs.length; k++) if (ev.charIndex >= segs[k].s && ev.charIndex < segs[k].e) { highlight(segs[k].i); break; } };
    var end = function () { if (rd.token !== tok) return; stopWatch(); rd.utter = null; if (rd.all && rd.qi + 1 < rd.queue.length) { rd.qi++; rd.key = rd.queue[rd.qi].key; paintBar(); openGuide(rd.key); runOne(rd.queue[rd.qi]); } else stopReading(); };
    u.onend = end; u.onerror = end; rd.utter = u; rd.key = item.key; rd.paused = false; paintBar(); highlight(-1); speech.speak(u);
    if (!mobile) rd.watchdog = setInterval(function () { if (rd.token !== tok) return stopWatch(); if (rd.paused) return; if (!speech.speaking) return stopWatch(); speech.pause(); speech.resume(); }, 5000);
  }
  function stopReading() { rd.token++; stopWatch(); if (speech) speech.cancel(); rd.key = null; rd.queue = []; rd.qi = 0; rd.all = false; rd.paused = false; paintBar(); highlight(-1); }
  function openGuide(k) { var d = sheet.querySelector('details[data-k="' + k + '"]'); if (d) d.open = true; }
  function itemFor(k) { return { key: k, title: G[k][0], lines: G[k][1] }; }
  sheet.addEventListener("click", function (e) {
    var t = e.target; if (!speech) return;
    if (t.dataset.speak) { var k = t.dataset.speak; if (rd.key === k && !rd.all) return stopReading(); rd.all = false; rd.queue = [itemFor(k)]; rd.qi = 0; runOne(rd.queue[0]); }
    else if (t.id === "kr-help-all") { if (rd.all) return stopReading(); var keys = []; sheet.querySelectorAll("details[data-k]").forEach(function (d) { keys.push(d.dataset.k); }); if (!keys.length) return; rd.queue = keys.map(itemFor); rd.qi = 0; rd.all = true; openGuide(keys[0]); runOne(rd.queue[0]); }
    else if (t.dataset.speed) { speed = t.dataset.speed; try { localStorage.setItem(SK, speed); } catch (er) {} if (rd.key) { var it = rd.queue[rd.qi]; runOne(it, RATES[speed]); } else paintBar(); }
    else if (t.hasAttribute("data-pause") && !mobile) { if (rd.paused) { speech.resume(); rd.paused = false; } else { speech.pause(); rd.paused = true; } paintBar(); }
    else if (t.hasAttribute("data-stop")) stopReading();
  });
  ov.addEventListener("click", function (e) { if (e.target === ov || e.target.hasAttribute("data-close")) stopReading(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && ov.classList.contains("on")) { ov.classList.remove("on"); stopReading(); } });
  window.addEventListener("pagehide", stopReading);

  // remove the old floating support bubble so there is only one help button
  function dropOld() { var o = document.getElementById("help-widget-btn"); if (o) o.remove(); var p = document.getElementById("help-widget-panel"); if (p) p.remove(); }
  setTimeout(dropOld, 0); setTimeout(dropOld, 1200);
  var q0 = /[?&]help=1/.test(location.search); if (q0) setTimeout(open, 600);

  // ---------------------------------------------------------------- who is this?
  if (sb) sb.auth.getSession().then(function (r) {
    var s = r.data && r.data.session; if (!s) return;
    return sb.from("profiles").select("id,full_name,email,role,status").eq("id", s.user.id).single().then(function (p) {
      var pr = p.data; if (!pr) return; ROLE.profile = pr; ROLE.key = pr.role === "member" ? "member" : (BY_ROLE[pr.role] ? pr.role : "member");
      return sb.rpc("my_shop_role").then(function (x) {
        var sr = x && x.data; ROLE.shop = sr;
        if (pr.role === "member" && sr === "manager") ROLE.key = "shop_manager"; else if (pr.role === "member" && sr === "assistant") ROLE.key = "shop_assistant";
      }, function () {});
    });
  }).catch(function () {});
})();
