// The sign-in pop-up remembers whether the visitor chose member or guest, and the page they were on.
function readIntent() {
  try { const v = JSON.parse(localStorage.getItem("kr-signin-intent") || "null"); return v && Date.now() - v.t < 30 * 60 * 1000 ? v : null; } catch (e) { return null; }
}
function takeGuestReturn() {
  const v = readIntent(); try { localStorage.removeItem("kr-signin-intent"); } catch (e) {}
  if (!v || v.as !== "guest" || !v.back) return null;
  try { const u = new URL(v.back); return u.origin === window.location.origin && !/auth\.html/.test(u.pathname) ? u.href : null; } catch (e) { return null; }
}
function showChoice() {
  const as = new URLSearchParams(window.location.search).get("as"), t = document.getElementById("auth-title"), s = document.getElementById("auth-sub");
  if (!t || !s) return;
  if (as === "member") { t.textContent = "Sign in as a member"; s.textContent = "Use the Google account linked to your membership. New here? The same button creates your account, and you can join from your dashboard."; }
  if (as === "guest") { t.textContent = "Continue as a guest"; s.textContent = "Sign in with Google to follow tournaments, bookings and club news. You can join the club any time, and you will come straight back to where you were."; }
}

async function renderAuthState() {
  const params = new URLSearchParams(window.location.search);
  const { data: { session } } = await window.sb.auth.getSession();

  const signedOutEl = document.getElementById("state-signed-out");
  const pendingEl = document.getElementById("state-pending");
  const rejectedEl = document.getElementById("state-rejected");
  const suspendedEl = document.getElementById("state-suspended");
  [signedOutEl, pendingEl, rejectedEl, suspendedEl].forEach((el) => el.classList.add("hidden"));

  if (!session) {
    signedOutEl.classList.remove("hidden");
    return;
  }

  const { data: profile } = await window.sb
    .from("profiles")
    .select("*")
    .eq("id", session.user.id)
    .single();

  if (!profile) {
    // Row not created yet (trigger lag) — try again shortly.
    setTimeout(renderAuthState, 800);
    return;
  }

  if (profile.role === "admin" || profile.role === "treasurer" || profile.status === "approved") {
    window.location.href = "dashboard.html";
    return;
  }
  if (profile.status === "rejected") {
    rejectedEl.classList.remove("hidden");
    return;
  }
  if (profile.status === "suspended") {
    suspendedEl.classList.remove("hidden");
    return;
  }
  // pending: a guest who chose "Sign in as a guest" goes back to the page they were on.
  // A member (or anyone else) goes to the dashboard, where they can pay and upload proof of payment.
  const back = takeGuestReturn();
  window.location.href = back || "dashboard.html";
}

async function signInWithGoogle() {
  await window.sb.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.origin + window.location.pathname.replace("auth.html", "auth.html") },
  });
}

document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll("[data-google-signin]").forEach((b) => b.addEventListener("click", signInWithGoogle));
  const signOutBtn = document.getElementById("btn-sign-out-here");
  if (signOutBtn) signOutBtn.addEventListener("click", window.KR_signOut);
  showChoice();
  renderAuthState();
  window.sb.auth.onAuthStateChange((_event, _session) => renderAuthState());
});
