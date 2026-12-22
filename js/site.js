// Mobile nav toggle for the public marketing site
document.addEventListener("DOMContentLoaded", () => {
  const btn = document.querySelector(".nav-toggle");
  const links = document.querySelector(".nav-links");
  if (btn && links) {
    btn.addEventListener("click", () => links.classList.toggle("open"));
  }
});

// Redirects unauthenticated / unapproved visitors away from protected pages.
// requiredRole: null (any signed-in user), "approved" (approved members+),
// or "staff" (admin/treasurer only).
window.KR_guard = async function (requiredRole) {
  const { session, profile } = await window.KR.currentProfile();
  if (!session) {
    window.location.href = "auth.html";
    return null;
  }
  const fullStaffRoles = ["admin", "treasurer", "secretary", "chairman"];
  const contentRoles = [...fullStaffRoles, "committee"];
  if (requiredRole === "staff" && !(profile && fullStaffRoles.includes(profile.role))) {
    window.location.href = "dashboard.html";
    return null;
  }
  if (requiredRole === "content" && !(profile && contentRoles.includes(profile.role))) {
    window.location.href = "dashboard.html";
    return null;
  }
  if (requiredRole === "approved" && profile && profile.status !== "approved" && !fullStaffRoles.includes(profile.role)) {
    window.location.href = "auth.html?status=" + profile.status;
    return null;
  }
  return { session, profile };
};

window.KR_signOut = async function () {
  await window.sb.auth.signOut();
  window.location.href = "index.html";
};

// Approved members do not need the "join the club" information. Anything marked data-join-only is hidden for them,
// and data-member-text swaps a line for a member version. The answer is remembered so there is no flash on the next visit.
(function () {
  var els = document.querySelectorAll("[data-join-only],[data-member-text]");
  if (!els.length) return;
  var apply = function (member) {
    els.forEach(function (el) {
      if (el.hasAttribute("data-join-only")) el.style.display = member ? "none" : "";
      else if (el.dataset.memberText) { if (!el.dataset.guestText) el.dataset.guestText = el.textContent; el.textContent = member ? el.dataset.memberText : el.dataset.guestText; }
    });
  };
  try { if (localStorage.getItem("kr-member") === "1") apply(true); } catch (e) {}
  if (!window.KR || !window.KR.currentProfile) return;
  window.KR.currentProfile().then(function (r) {
    var p = r && r.profile, member = !!(p && p.status === "approved");
    try { localStorage.setItem("kr-member", member ? "1" : "0"); } catch (e) {}
    apply(member);
  }).catch(function () {});
})();
