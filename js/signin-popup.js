// Sign-in pop-up for visitors who are not signed in: member, guest, or later.
// Shown once the page has checked there is no session; "Sign in later" hides it for 24 hours. It never shows to signed-in people.
(function () {
  "use strict";
  var LATER = "kr-signin-later", INTENT = "kr-signin-intent", HOURS = 24;
  if (/(^|\/)(auth|offline)(\.html)?$/.test(location.pathname)) return;
  if (!window.KR || !window.KR.currentProfile) return;
  try { var t = +localStorage.getItem(LATER); if (t && Date.now() - t < HOURS * 3600 * 1000) return; } catch (e) {}

  var css = document.createElement("style");
  css.textContent = ".kr-su{position:fixed;inset:0;z-index:100000;display:flex;align-items:flex-end;justify-content:center;background:rgba(6,12,5,.62);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);opacity:0;transition:opacity .25s}" +
    ".kr-su.on{opacity:1}.kr-su-card{width:100%;max-width:440px;margin:0 0 0;padding:22px 20px calc(20px + env(safe-area-inset-bottom,0px));border-radius:24px 24px 0 0;background:linear-gradient(180deg,#16301a,#0e1d0c);color:#fff;border:1px solid rgba(168,207,58,.35);border-bottom:0;box-shadow:0 -18px 50px rgba(0,0,0,.5);text-align:center;transform:translateY(40px);transition:transform .3s cubic-bezier(.2,.8,.2,1);position:relative;font-family:var(--font-body,system-ui,sans-serif)}" +
    ".kr-su.on .kr-su-card{transform:none}.kr-su-card img{width:64px;height:64px;object-fit:contain;margin:0 auto 6px;display:block;filter:drop-shadow(0 6px 14px rgba(0,0,0,.4))}" +
    ".kr-su-card h3{margin:0 0 6px;font:400 1.7rem/1.05 var(--font-display,inherit);letter-spacing:.02em}.kr-su-card p{margin:0 auto 16px;font-size:.9rem;line-height:1.45;opacity:.86;max-width:32ch}" +
    ".kr-su-btn{display:flex;flex-direction:column;gap:2px;align-items:center;justify-content:center;width:100%;padding:13px 18px;margin:0 0 10px;border-radius:99px;font:800 .95rem var(--font-body,system-ui);text-decoration:none;color:#fff;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.28);cursor:pointer}" +
    ".kr-su-btn.primary{background:linear-gradient(180deg,#c5e65a,#a8cf3a);color:#14170f;border:0;box-shadow:0 4px 0 #6f9a1c,0 10px 20px rgba(0,0,0,.3)}.kr-su-btn small{display:block;font-weight:500;font-size:.72rem;opacity:.75}" +
    ".kr-su-later{background:none;border:0;color:#cfe3a0;font:600 .88rem var(--font-body,system-ui);padding:8px 14px;cursor:pointer;text-decoration:underline}.kr-su-x{position:absolute;top:10px;right:12px;width:34px;height:34px;border-radius:50%;border:0;background:rgba(255,255,255,.1);color:#fff;font-size:1.2rem;line-height:1;cursor:pointer}" +
    "@media(min-width:700px){.kr-su{align-items:center}.kr-su-card{border-radius:24px;border-bottom:1px solid rgba(168,207,58,.35);padding-bottom:22px}}@media(prefers-reduced-motion:reduce){.kr-su,.kr-su-card{transition:none}}";
  document.head.appendChild(css);

  var wrap, opener;
  function close(later) {
    if (later) { try { localStorage.setItem(LATER, String(Date.now())); } catch (e) {} }
    if (!wrap) return; wrap.classList.remove("on"); document.removeEventListener("keydown", onKey);
    var w = wrap; wrap = null; setTimeout(function () { w.remove(); if (opener && opener.focus) opener.focus(); }, 250);
  }
  function onKey(e) { if (e.key === "Escape") close(true); }
  function choose(as) { try { localStorage.setItem(INTENT, JSON.stringify({ as: as, back: location.href, t: Date.now() })); } catch (e) {} }
  function show() {
    if (wrap) return; opener = document.activeElement;
    wrap = document.createElement("div"); wrap.className = "kr-su"; wrap.setAttribute("data-no-listen", ""); wrap.setAttribute("role", "dialog"); wrap.setAttribute("aria-modal", "true"); wrap.setAttribute("aria-labelledby", "kr-su-t");
    wrap.innerHTML = '<div class="kr-su-card"><button class="kr-su-x" type="button" aria-label="Close and sign in later">&times;</button><img src="assets/logo-mark.png" alt="">' +
      '<h3 id="kr-su-t">Sign in for full access</h3><p>Follow your matches and tournaments, see your membership and payments, and get club news first.</p>' +
      '<a class="kr-su-btn primary" href="auth.html?as=member" data-as="member">Sign in as a member<small>Go straight to your dashboard</small></a>' +
      '<a class="kr-su-btn" href="auth.html?as=guest" data-as="guest">Sign in as a guest<small>Come back here afterwards</small></a>' +
      '<button class="kr-su-later" type="button">Sign in later</button></div>';
    document.body.appendChild(wrap);
    wrap.addEventListener("click", function (e) {
      if (e.target === wrap || e.target.closest(".kr-su-x") || e.target.closest(".kr-su-later")) return close(true);
      var a = e.target.closest("a[data-as]"); if (a) choose(a.dataset.as);
    });
    document.addEventListener("keydown", onKey);
    requestAnimationFrame(function () { wrap.classList.add("on"); var p = wrap.querySelector(".kr-su-btn.primary"); if (p) p.focus({ preventScroll: true }); });
  }
  window.KR.currentProfile().then(function (r) { if (r && r.session) return; setTimeout(show, 1500); }).catch(function () {});
})();
