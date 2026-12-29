// Coaching page: admins add coaches and retire them; each coach edits their own page.
(function () {
  "use strict";
  var sb = window.sb, box = document.getElementById("coaches"), admin = false, me = "", list = [];
  var FIELDS = [["name", "Name"], ["title", "Title"], ["bio", "About", 4], ["phone", "Phone / WhatsApp"], ["email", "Contact email"], ["lessons", "Lessons and programmes", 4], ["rates", "Rates", 2], ["times", "Coaching times", 2]];
  function h(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function block(t, v) { return v ? "<h3>" + t + '</h3><p class="muted" style="white-space:pre-line">' + h(v) + "</p>" : ""; }
  function img(u, alt) { return u ? '<img src="' + h(u) + '" alt="' + h(alt) + '" style="width:100%;max-width:360px;border-radius:14px;display:block;margin-bottom:12px" />' : ""; }
  function mine(c) { return !!me && String(c.login_email || "").toLowerCase() === me; }
  function card(c) {
    var wa = String(c.phone || "").replace(/\D/g, "").replace(/^0/, "27");
    return '<div class="card" style="margin-bottom:16px" data-id="' + h(c.id) + '">' + img(c.photo_url, c.name) + img(c.extra_url, c.name + " flyer") +
      "<h2>" + h(c.name) + '</h2><p class="muted">' + h(c.title) + "</p>" + (c.is_past ? block("About", c.bio) :
      block("About", c.bio) + block("Lessons and programmes", c.lessons) + block("Rates", c.rates) + block("Coaching times", c.times) +
      "<p>" + (wa ? '<a class="btn btn-primary" href="https://wa.me/' + wa + '">WhatsApp ' + h(c.phone) + "</a> " : "") + (c.email ? '<a class="btn btn-outline" href="mailto:' + h(c.email) + '">Email</a>' : "") + "</p>") +
      (admin || (mine(c) && !c.is_past) ? '<p><button class="btn btn-outline btn-sm" data-edit>Edit</button> ' + (admin ? '<button class="btn btn-outline btn-sm" data-past>' + (c.is_past ? "Bring back" : "Move to past coaches") + "</button>" : "") + "</p>" : "") + "</div>";
  }
  function draw() {
    var now = list.filter(function (c) { return !c.is_past; }), past = list.filter(function (c) { return c.is_past; });
    box.innerHTML = (admin ? '<p><button class="btn btn-primary" data-add>Add a coach</button></p>' : "") +
      (now.map(card).join("") || '<p class="muted">No coaches listed at the moment.</p>') +
      (past.length ? "<h2>Past coaches</h2>" + past.map(card).join("") : "");
  }
  function form(c) {
    var f = document.createElement("form"); f.className = "card"; f.style.marginBottom = "16px";
    var input = function (k, label, rows) { return "<label>" + label + (rows ? '<textarea name="' + k + '" rows="' + rows + '">' + h(c[k]) + "</textarea>" : '<input name="' + k + '" value="' + h(c[k]) + '"' + (k === "name" ? " required" : "") + " />") + "</label>"; };
    f.innerHTML = FIELDS.map(function (x) { return input(x[0], x[1], x[2]); }).join("") +
      (admin ? input("login_email", "Coach's sign-in email (lets them edit this page)") : "") +
      (c.id ? '<label>Photo<input type="file" name="photo_url" accept="image/*" /></label><label>Second image, shown under the photo<input type="file" name="extra_url" accept="image/*" /></label>' : '<p class="muted small">Save first, then press Edit to add pictures.</p>') +
      '<p><button class="btn btn-primary">Save</button> <button type="button" class="btn btn-outline" data-cancel>Cancel</button></p>';
    f.querySelectorAll("label").forEach(function (l) { l.style.cssText = "display:block;font-weight:600;margin-bottom:12px"; var i = l.querySelector("input,textarea"); i.style.cssText = "display:block;width:100%;box-sizing:border-box;padding:10px;font:inherit;margin-top:4px"; });
    f.querySelector("[data-cancel]").onclick = draw;
    f.onsubmit = async function (e) {
      e.preventDefault(); var btn = f.querySelector("button"); btn.disabled = true;
      try {
        var row = {};
        f.querySelectorAll("input:not([type=file]),textarea").forEach(function (i) { row[i.name] = i.value.trim() || null; });
        for (var i of f.querySelectorAll("input[type=file]")) {
          var file = i.files[0]; if (!file) continue;
          var path = c.id + "/" + Date.now() + "-" + i.name + "." + (file.name.split(".").pop() || "jpg");
          var up = await sb.storage.from("coach-photos").upload(path, file); if (up.error) throw up.error;
          row[i.name] = sb.storage.from("coach-photos").getPublicUrl(path).data.publicUrl;
        }
        var r = c.id ? await sb.from("coaches").update(row).eq("id", c.id) : await sb.from("coaches").insert(row);
        if (r.error) throw r.error;
        await load();
      } catch (err) { btn.disabled = false; alert("Could not save: " + err.message); }
    };
    return f;
  }
  box.addEventListener("click", async function (e) {
    var el = e.target.closest("[data-add],[data-edit],[data-past]"); if (!el) return;
    if (el.hasAttribute("data-add")) { box.prepend(form({})); return; }
    var d = el.closest("[data-id]"), c = list.find(function (x) { return x.id === d.dataset.id; });
    if (el.hasAttribute("data-edit")) { d.replaceWith(form(c)); return; }
    if (!confirm(c.is_past ? "Bring " + c.name + " back?" : "Move " + c.name + " to past coaches?")) return;
    var r = await sb.from("coaches").update({ is_past: !c.is_past }).eq("id", c.id);
    if (r.error) alert("Could not save: " + r.error.message); else load();
  });
  async function load() {
    var r = await sb.rpc("site_coaches");
    if (r.error) { box.innerHTML = '<p class="muted">Coaches could not be loaded right now.</p>'; return; }
    list = r.data || []; draw();
  }
  (async function () {
    var s = (await sb.auth.getSession()).data.session;
    if (s) { me = String(s.user.email || "").toLowerCase(); admin = !!(await sb.rpc("is_coach_admin")).data; }
    load();
  })();
})();
