import { createClient } from "jsr:@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
// the Apps Script the club deploys; the secret is filled in for officers only
const script = (secret: string) => `function doPost(e) {
  var d = JSON.parse(e.postData.contents);
  if (d.secret !== "${secret}") return ContentService.createTextOutput("no");
  if (d.action === "folders") {
    var list = [], all = DriveApp.getFolders();
    while (all.hasNext() && list.length < 300) { var f = all.next(); list.push({ id: f.getId(), name: f.getName() }); }
    list.sort(function (a, b) { return a.name.localeCompare(b.name); });
    return ContentService.createTextOutput(JSON.stringify(list));
  }
  var folder;
  if (d.folder) folder = DriveApp.getFolderById(d.folder);
  else {
    var name = "KenRho membership forms", it = DriveApp.getFoldersByName(name);
    folder = it.hasNext() ? it.next() : DriveApp.createFolder(name);
  }
  folder.createFile(Utilities.newBlob(Utilities.base64Decode(d.pdf), "application/pdf", d.name));
  return ContentService.createTextOutput("ok");
}
`;
const reply = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = Deno.env.get("SUPABASE_URL")!;
  const user = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { id, action, folder, folderName, link } = await req.json();
  if (action) {
    const officer = (await user.rpc("is_executive")).data || (await user.rpc("is_site_admin")).data;
    if (!officer) return reply({ error: "Officers only" }, 403);
    const { data: c } = await admin.from("drive_settings").select("*").maybeSingle();
    if (action === "set") {
      const { error } = await admin.from("drive_settings").update({ folder_id: folder, folder_name: folderName }).eq("id", 1);
      return reply({ ok: !error });
    }
    if (action === "script") return reply({ script: script(c!.secret) });
    if (action === "connect") {
      const u = String(link ?? "").trim();
      if (!/^https:\/\/script\.google\.com\/(a\/)?[^?#]*macros\/s\/[\w-]+\/exec$/.test(u)) return reply({ ok: false, why: "That is not a web app link. It starts with https://script.google.com and ends with /exec." });
      const t = await fetch(u, { method: "POST", body: JSON.stringify({ secret: c!.secret, action: "folders" }) }).then((r) => r.json()).catch(() => null);
      if (!Array.isArray(t)) return reply({ ok: false, why: "The link did not answer. Check the script was pasted and deployed with access set to Anyone." });
      const { error } = await admin.from("drive_settings").update({ url: u, folder_id: null, folder_name: null }).eq("id", 1);
      return reply({ ok: !error });
    }
    if (!c?.url) return reply({ connected: false });
    const res = await fetch(c.url, { method: "POST", body: JSON.stringify({ secret: c.secret, action: "folders" }) });
    const folders = await res.json().catch(() => null);
    return reply({ connected: Array.isArray(folders), folders, current: c.folder_id });
  }
  // row level security decides whether this caller may see the application
  const { data: a } = await user.from("membership_applications").select("*").eq("id", id).maybeSingle();
  if (!a) return reply({ saved: false }, 403);
  if (a.drive_saved) return reply({ saved: true });
  const { data: s } = await admin.from("drive_settings").select("*").maybeSingle();
  if (!s?.url) return reply({ saved: false });
  const { data: file } = await admin.storage.from("applications").download(a.pdf_path);
  if (!file) return reply({ saved: false });
  const bytes = new Uint8Array(await file.arrayBuffer());
  let bin = ""; for (const b of bytes) bin += String.fromCharCode(b);
  const r = await fetch(s.url, { method: "POST", body: JSON.stringify({ secret: s.secret, folder: s.folder_id, name: `${a.name} - ${a.category} - ${a.created_at.slice(0, 10)}.pdf`, pdf: btoa(bin) }) });
  const saved = (await r.text()).trim() === "ok";
  if (saved) await admin.from("membership_applications").update({ drive_saved: true }).eq("id", a.id);
  return reply({ saved });
});
