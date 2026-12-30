// Membership form: fills the club's own PDF, sends it to the secretary and copies it to Google Drive.
(function () {
  "use strict";
  var sb = window.sb, $ = function (i) { return document.getElementById(i); }, form = $("join"), c = $("sig"), x = c.getContext("2d"), drawing = false, signed = false, uid;
  function at(e) { var r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; }
  c.onpointerdown = function (e) { drawing = true; c.setPointerCapture(e.pointerId); x.beginPath(); x.moveTo.apply(x, at(e)); };
  c.onpointermove = function (e) { if (!drawing) return; x.lineWidth = 4; x.lineCap = "round"; x.lineTo.apply(x, at(e)); x.stroke(); signed = true; };
  c.onpointerup = c.onpointercancel = function () { drawing = false; };
  $("clear").onclick = function () { x.clearRect(0, 0, c.width, c.height); signed = false; };

  async function fill(v) {
    var L = window.PDFLib, doc = await L.PDFDocument.load(await (await fetch("assets/KenRho_Park_Membership_Form.pdf")).arrayBuffer());
    var p = doc.getPages()[0], font = await doc.embedFont(L.StandardFonts.Helvetica);
    // x, distance of the writing line from the top of the page, space available
    function put(t, px, top, w) {
      t = String(t || "").replace(/[^\x20-\x7E\xA0-\xFF]/g, ""); var size = 11;
      while (size > 6 && font.widthOfTextAtSize(t, size) > w) size -= 0.5;
      p.drawText(t, { x: px, y: 842 - top + 3, size: size, font: font });
    }
    function tick(px, top) { p.drawText("X", { x: px + 1.5, y: 842 - top - 8, size: 10, font: font }); }
    put(v.first, 92, 188, 455); put(v.surname, 85, 211, 238); put(v.dob, 395, 211, 155); put(v.address, 128, 234, 420);
    put(v.postal, 460, 257, 90); put(v.phone, 110, 280, 148); put(v.email, 334, 280, 215); put(v.club, 188, 303, 360);
    tick({ Beginner: 125, Intermediate: 215, Advanced: 320 }[v.level], 316); tick(v.league === "Yes" ? 125 : 215, 337);
    tick(v.photo === "I give permission" ? 42 : 215, 418);
    var img = await doc.embedPng(c.toDataURL("image/png"));
    p.drawImage(img, { x: 90, y: 842 - 517, width: 80, height: 24 });
    put(new Date().toLocaleDateString("en-ZA"), 296, 517, 100); put(v.place, 438, 517, 112);
    put("Category: " + v.category, 380, 160, 170);
    return new Blob([await doc.save()], { type: "application/pdf" });
  }

  function save(blob, name) { var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.textContent = "Download your completed form"; a.className = "btn btn-outline"; $("msg").append(document.createElement("br"), a); a.click(); }

  form.onsubmit = async function (e) {
    e.preventDefault(); var msg = $("msg"), btn = form.querySelector(".btn-primary");
    if (!signed) { msg.textContent = "Please sign in the box above."; return; }
    btn.disabled = true; msg.textContent = "Sending…";
    try {
      var v = Object.fromEntries(new FormData(form)), blob = await fill(v), id = crypto.randomUUID(), path = uid + "/" + id + ".pdf";
      var up = await sb.storage.from("applications").upload(path, blob, { contentType: "application/pdf" }); if (up.error) throw up.error;
      var r = await sb.from("membership_applications").insert({ id: id, name: v.first + " " + v.surname, category: v.category, phone: v.phone, email: v.email, pdf_path: path }); if (r.error) throw r.error;
      msg.textContent = "Sent to the secretary. Pay at the clubhouse or by EFT; payment details are on your form.";
      save(blob, "KenRho membership - " + v.first + " " + v.surname + ".pdf");
      sb.functions.invoke("save-to-drive", { body: { id: id } }).catch(function () {});
      list();
    } catch (err) { btn.disabled = false; msg.textContent = "Could not send: " + err.message; }
  };

  // applicants see their own forms; officers see everyone's
  async function list() {
    var rows = (await sb.from("membership_applications").select("*").order("created_at", { ascending: false })).data || [], box = $("list");
    box.innerHTML = rows.length ? "<h2>Forms sent</h2>" : "";
    rows.forEach(function (a) {
      var d = document.createElement("div"), b = document.createElement("button");
      d.className = "card"; d.style.marginBottom = "10px";
      d.textContent = a.name + " · " + a.category + " · " + a.created_at.slice(0, 10) + (a.drive_saved ? " · in Drive " : " · not in Drive yet ");
      b.className = "btn btn-outline btn-sm"; b.textContent = "Download";
      b.onclick = async function () {
        var u = await sb.storage.from("applications").createSignedUrl(a.pdf_path, 120, { download: true });
        if (u.error) return alert(u.error.message);
        if (!a.drive_saved) sb.functions.invoke("save-to-drive", { body: { id: a.id } }).catch(function () {});
        location.href = u.data.signedUrl;
      };
      d.append(b); box.append(d);
    });
  }

  // officers choose the Drive folder that receives new forms
  async function folders() {
    var officer = (await sb.rpc("is_executive")).data || (await sb.rpc("is_site_admin")).data;
    if (!officer) return;
    var sel = $("folder"), msg = $("drive-msg"); $("drive").hidden = false;
    if (location.hash === "#drive") $("drive").scrollIntoView();
    var call = async function (body) { return (await sb.functions.invoke("save-to-drive", { body: body })).data; };
    $("copy").onclick = async function () {
      var r = await call({ action: "script" }); if (!r || !r.script) return alert("Could not get the script. Try again.");
      try { await navigator.clipboard.writeText(r.script); this.textContent = "Copied"; }
      catch (e) { $("code").hidden = false; $("code").value = r.script; $("code").select(); }
    };
    $("do-connect").onclick = async function () {
      msg.textContent = "Connecting…";
      var r = await call({ action: "connect", link: $("link").value });
      if (r && r.ok) location.reload(); else msg.textContent = (r && r.why) || "Could not connect. Try again.";
    };
    var r = (await sb.functions.invoke("save-to-drive", { body: { action: "folders" } })).data;
    if (!r || !r.connected) { msg.textContent = "Google Drive is not connected yet. Follow the steps below."; $("connect").open = true; return; }
    sel.add(new Option("KenRho membership forms (default)", ""));
    r.folders.forEach(function (f) { sel.add(new Option(f.name, f.id)); });
    sel.value = r.current || ""; sel.hidden = false; msg.textContent = "";
    sel.onchange = async function () {
      msg.textContent = "Saving…";
      var s = await sb.functions.invoke("save-to-drive", { body: { action: "set", folder: sel.value || null, folderName: sel.options[sel.selectedIndex].text } });
      msg.textContent = s.data && s.data.ok ? "Saved. New forms go to this folder." : "Could not save the folder.";
    };
  }

  (async function () {
    var s = (await sb.auth.getSession()).data.session;
    if (!s) {
      $("signin").hidden = false;
      $("signin-link").onclick = function () { try { localStorage.setItem("kr-signin-intent", JSON.stringify({ as: "guest", back: location.href, t: Date.now() })); } catch (e) {} };
      return;
    }
    uid = s.user.id; form.hidden = false; form.email.value = s.user.email || ""; list(); folders();
  })();
})();
