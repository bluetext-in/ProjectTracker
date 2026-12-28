#!/usr/bin/env node
// BlueTEXT project tracker CLI. Edits the offidia document stored inside index.html.
// Node built-ins only. Every write keeps the JSON valid and bumps "modified".
//
//   node tools/tracker.mjs list [--status todo|doing|review|blocked|done] [--project NAME]
//   node tools/tracker.mjs add "Title" --project Website --area Games --priority High \
//        [--status todo] [--agent "Claude Code"] [--due 2027-01-10] [--notes "text"] [--link URL]
//   node tools/tracker.mjs update T-12 [--status done] [--priority Low] [--notes "append text"] [--link URL] [--agent NAME]
//   node tools/tracker.mjs log "What happened" [--project Website] [--agent NAME] [--commit abc123]
//   node tools/tracker.mjs summary     (refresh the Progress counts on the Home page; every write does this too)
//   node tools/tracker.mjs init        (rebuild the document from scratch; refuses if tasks exist unless --force)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FILE = path.join(ROOT, "index.html");
const RE = /(<script type="application\/offidia\+json" id="offidia-doc">)([\s\S]*?)(<\/script>)/;

const STATUS = [
  ["todo", "To do", "default", "todo"],
  ["doing", "In progress", "blue", "doing"],
  ["review", "Needs review", "purple", "doing"],
  ["blocked", "Blocked", "red", "doing"],
  ["done", "Done", "green", "done"],
];
const PRIORITY = [["high", "High", "red"], ["medium", "Medium", "yellow"], ["low", "Low", "gray"]];
const PROJECTS = [["website", "Website", "blue"], ["android", "Android app", "green"], ["tracker", "Tracker", "purple"], ["ops", "Ops & deploy", "orange"]];
const AREAS = [["games", "Games", "pink"], ["pdf", "PDF tools", "red"], ["tools", "Tools", "blue"], ["content", "Content & blog", "orange"], ["seo", "SEO & ads", "yellow"], ["infra", "Build & infra", "gray"]];

const now = () => new Date().toISOString();
const opt = (prefix, [k, name, color, group]) => ({ id: `o-${prefix}-${k}`, name, color, ...(group ? { group } : {}) });
const findOpt = (list, prefix, v) => {
  if (!v) return null;
  const s = String(v).toLowerCase();
  const hit = list.find(([k, name]) => k === s || name.toLowerCase() === s);
  if (!hit) throw new Error(`Unknown value "${v}". Use one of: ${list.map((x) => x[1]).join(", ")}`);
  return `o-${prefix}-${hit[0]}`;
};

function read() {
  const html = fs.readFileSync(FILE, "utf8");
  const m = html.match(RE);
  if (!m) throw new Error("offidia document block not found in index.html");
  return { html, doc: JSON.parse(m[2]) };
}
// Progress summary on the Home page: rebuilt on every write so counts are always current.
const STATUS_ICON = { todo: "⬜", doing: "🔵", review: "🟣", blocked: "🔴", done: "✅" };
function refreshSummary(doc) {
  const home = doc.pages.find((p) => p.id === (doc.home || "p-home"));
  const db = doc.pages.find((p) => p.id === "p-tasks");
  if (!home || !db || !db.db) return;
  const all = doc.pages.filter((p) => p.parent === "p-tasks" && p.props);
  const by = (k) => all.filter((r) => r.props["c-st"] === `o-st-${k}`).length;
  const total = all.length, done = by("done"), pct = total ? Math.round((done / total) * 100) : 0;
  const parts = STATUS.map(([k, name]) => `${STATUS_ICON[k]} <b>${by(k)}</b> ${name.toLowerCase()}`);
  const areaProp = db.db.props.find((p) => p.id === "c-area");
  const areaLines = (areaProp ? areaProp.options : []).map((o) => {
    const rs = all.filter((r) => (r.props["c-area"] || []).includes(o.id));
    if (!rs.length) return null;
    const d = rs.filter((r) => r.props["c-st"] === "o-st-done").length;
    return `<b>${o.name}</b>: ${d} of ${rs.length} done · ${rs.length - d} open`;
  }).filter(Boolean);
  const open = all.filter((r) => r.props["c-st"] !== "o-st-done" && r.props["c-st"] !== "o-st-todo")
    .sort((a, b) => a.props["c-id"] - b.props["c-id"])
    .map((r) => `${STATUS_ICON[(STATUS.find(([k]) => r.props["c-st"] === `o-st-${k}`) || ["todo"])[0]]} T-${r.props["c-id"]} ${esc(r.title)}`);
  const blocks = [
    { id: "b-sum-h", type: "h2", html: "Progress" },
    { id: "b-sum-total", type: "callout", icon: "📊", html: `<b>${pct}% done</b> — ${done} of ${total} tasks finished.<br>${parts.join(" · ")}` },
    ...areaLines.map((h, i) => ({ id: "b-sum-a" + i, type: "bullet", html: h })),
  ];
  if (open.length) {
    blocks.push({ id: "b-sum-oh", type: "h3", html: "Being worked on now" });
    open.forEach((h, i) => blocks.push({ id: "b-sum-o" + i, type: "bullet", html: h }));
  }
  blocks.push({ id: "b-sum-t", type: "p", html: `<i>Counts update automatically whenever a task changes. Last update ${now().slice(0, 16).replace("T", " ")} UTC. Full list: open <b>Tasks</b>.</i>` });
  const rest = home.blocks.filter((b) => !String(b.id).startsWith("b-sum-"));
  const at = Math.min(rest.findIndex((b) => b.type === "callout") + 1 || 1, rest.length);
  home.blocks = [...rest.slice(0, at), ...blocks, ...rest.slice(at)];
  home.updated = now();
}
function write(html, doc) {
  refreshSummary(doc);
  doc.modified = now();
  const json = JSON.stringify(doc, null, 1).replace(/<\/(script)/gi, "<\\/$1");
  const out = html.replace(RE, (_, a, __, c) => `${a}\n${json}\n${c}`);
  const tmp = FILE + ".tmp";
  fs.writeFileSync(tmp, out);
  fs.renameSync(tmp, FILE);
}
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
let seq = 0;
const bid = () => "b-" + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);

function freshDoc() {
  const t = now();
  const props = [
    { id: "title", name: "Task", type: "title" },
    { id: "c-st", name: "Status", type: "status", options: STATUS.map((x) => opt("st", x)) },
    { id: "c-pri", name: "Priority", type: "select", options: PRIORITY.map((x) => opt("pri", x)) },
    { id: "c-proj", name: "Project", type: "select", options: PROJECTS.map((x) => opt("proj", x)) },
    { id: "c-area", name: "Area", type: "multi_select", options: AREAS.map((x) => opt("area", x)) },
    { id: "c-agent", name: "Agent", type: "multi_select", options: [] },
    { id: "c-due", name: "Due", type: "date" },
    { id: "c-link", name: "Link", type: "url" },
    { id: "c-id", name: "ID", type: "unique_id", prefix: "T", next: 1 },
    { id: "c-ct", name: "Created", type: "created_time" },
    { id: "c-et", name: "Updated", type: "last_edited_time" },
  ];
  const views = [
    { id: "v-board", name: "Board", type: "board", sorts: [{ prop: "c-pri", desc: false }], filters: [], hidden: ["c-st", "c-ct", "c-et", "c-link"], widths: {}, group: "c-st" },
    { id: "v-table", name: "All tasks", type: "table", sorts: [{ prop: "c-id", desc: true }], filters: [], hidden: ["c-ct"], widths: { title: 320 }, calc: { title: "count_all" } },
    { id: "v-open", name: "Open by project", type: "table", sorts: [{ prop: "c-pri", desc: false }], filters: [{ prop: "c-st", op: "is_not", value: "o-st-done" }], hidden: ["c-ct", "c-et"], widths: { title: 320 }, group: "c-proj" },
    { id: "v-cal", name: "Calendar", type: "calendar", sorts: [], filters: [], hidden: [], widths: {}, date: "c-due" },
  ];
  const p = (id, title, icon, blocks, extra = {}) => ({ id, title, icon, parent: null, created: t, updated: t, blocks, ...extra });
  const b = (type, html, extra = {}) => ({ id: bid(), type, html, ...extra });
  return {
    format: "offidia/notes", version: 1, docId: "bluetext-project", title: "BlueTEXT Project Tracker", icon: "🗂️",
    home: "p-home", modified: t, emojis: [], people: [],
    pages: [
      p("p-home", "BlueTEXT Project Tracker", "🗂️", [
        b("p", "Shared tracker for <b>BlueTEXT.in</b> and its Android app. Humans and AI agents both update it."),
        b("callout", "This site is <b>public</b>. Never write passwords, API keys, tokens, earnings, or personal data here.", { icon: "⚠️" }),
        b("h2", "Where to look"),
        b("bullet", "<b>Tasks</b> — everything planned, in progress, blocked and done (board, table, calendar)."),
        b("bullet", "<b>Changelog</b> — dated log of what shipped and which commit."),
        b("bullet", "<b>Agent rules</b> — how AI agents must update this tracker."),
        b("h2", "Links"),
        b("bullet", '<a href="https://www.bluetext.in">bluetext.in</a> — live website'),
        b("bullet", '<a href="https://github.com/mTulsiram/Bluetextin">mTulsiram/Bluetextin</a> — website source'),
      ]),
      p("p-tasks", "Tasks", "📋", [], { db: { props, views } }),
      p("p-log", "Changelog", "📝", [b("p", "Newest first. Added with <code>node tools/tracker.mjs log</code>.")]),
      p("p-rules", "Agent rules", "🤖", [
        b("p", "Full rules are in <code>AGENTS.md</code> in the repository. Short version:"),
        b("number", "Pull first: <code>git pull --rebase</code>."),
        b("number", "Change data only with <code>node tools/tracker.mjs</code>, never by hand-editing index.html."),
        b("number", "One small commit per change, message <code>tracker: …</code>, then push."),
        b("number", "Nothing secret or personal — this site is public."),
      ]),
    ],
    assets: {}, trash: [], trashDays: 30, templates: [], history: [],
  };
}

function args(argv) {
  const pos = [], o = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) { const k = argv[i].slice(2); o[k] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true; }
    else pos.push(argv[i]);
  }
  return { pos, o };
}
const tasksDb = (doc) => doc.pages.find((p) => p.id === "p-tasks");
const prop = (db, id) => db.db.props.find((p) => p.id === id);
function agentOpt(db, name) {
  if (!name) return null;
  const pr = prop(db, "c-agent");
  let o = pr.options.find((x) => x.name.toLowerCase() === String(name).toLowerCase());
  if (!o) { const colors = ["blue", "green", "purple", "orange", "pink", "brown", "yellow"]; o = { id: "o-agent-" + pr.options.length, name: String(name), color: colors[pr.options.length % colors.length] }; pr.options.push(o); }
  return o.id;
}
const rows = (doc) => doc.pages.filter((p) => p.parent === "p-tasks" && p.props);
const label = (db, pid, v) => { const pr = prop(db, pid); const ids = [].concat(v || []); return ids.map((id) => (pr.options.find((o) => o.id === id) || {}).name).filter(Boolean).join(", "); };
function findRow(doc, ref) {
  const n = +String(ref).replace(/^T-?/i, "");
  const r = rows(doc).find((p) => p.props["c-id"] === n || p.id === ref);
  if (!r) throw new Error(`Task ${ref} not found`);
  return r;
}

const [cmd, ...rest] = process.argv.slice(2);
const { pos, o } = args(rest);
try {
  if (cmd === "init") {
    let html;
    try { const r = read(); html = r.html; if (rows(r.doc).length && !o.force) throw new Error("Tracker already has tasks; use --force to wipe."); }
    catch (e) { if (/already has tasks/.test(e.message)) throw e; html = fs.readFileSync(FILE, "utf8"); }
    write(html, freshDoc());
    console.log("Initialised index.html");
  } else if (cmd === "add") {
    const { html, doc } = read(); const db = tasksDb(doc); const t = now();
    if (!pos[0]) throw new Error("Title required");
    const idp = prop(db, "c-id"); const n = idp.next++;
    const props = { "c-st": findOpt(STATUS, "st", o.status || "todo"), "c-id": n };
    if (o.priority) props["c-pri"] = findOpt(PRIORITY, "pri", o.priority);
    if (o.project) props["c-proj"] = findOpt(PROJECTS, "proj", o.project);
    if (o.area) props["c-area"] = String(o.area).split(",").map((a) => findOpt(AREAS, "area", a.trim()));
    if (o.agent) props["c-agent"] = [agentOpt(db, o.agent)];
    if (o.due) props["c-due"] = String(o.due);
    if (o.link) props["c-link"] = String(o.link);
    const blocks = o.notes ? String(o.notes).split("\\n").map((l) => ({ id: bid(), type: "p", html: esc(l) })) : [];
    doc.pages.push({ id: "p-t" + n, title: pos[0], icon: "", parent: "p-tasks", created: t, updated: t, props, blocks });
    write(html, doc); console.log(`Added T-${n}: ${pos[0]}`);
  } else if (cmd === "update") {
    const { html, doc } = read(); const db = tasksDb(doc); const r = findRow(doc, pos[0]);
    if (o.status) r.props["c-st"] = findOpt(STATUS, "st", o.status);
    if (o.priority) r.props["c-pri"] = findOpt(PRIORITY, "pri", o.priority);
    if (o.project) r.props["c-proj"] = findOpt(PROJECTS, "proj", o.project);
    if (o.area) r.props["c-area"] = String(o.area).split(",").map((a) => findOpt(AREAS, "area", a.trim()));
    if (o.agent) { const id = agentOpt(db, o.agent); r.props["c-agent"] = [...new Set([...(r.props["c-agent"] || []), id])]; }
    if (o.due) r.props["c-due"] = String(o.due);
    if (o.link) r.props["c-link"] = String(o.link);
    if (o.title) r.title = String(o.title);
    if (o.notes) r.blocks.push({ id: bid(), type: "p", html: `<b>${now().slice(0, 10)}</b> ${esc(o.notes)}` });
    r.updated = now(); write(html, doc); console.log(`Updated T-${r.props["c-id"]}`);
  } else if (cmd === "log") {
    const { html, doc } = read(); const page = doc.pages.find((p) => p.id === "p-log");
    if (!pos[0]) throw new Error("Text required");
    const bits = [`<b>${now().slice(0, 10)}</b>`, esc(pos[0])];
    if (o.project) bits.push(`· ${esc(o.project)}`);
    if (o.agent) bits.push(`· ${esc(o.agent)}`);
    if (o.commit) bits.push(`· <code>${esc(String(o.commit).slice(0, 12))}</code>`);
    page.blocks.splice(1, 0, { id: bid(), type: "bullet", html: bits.join(" ") });
    page.updated = now(); write(html, doc); console.log("Logged");
  } else if (cmd === "summary") {
    const { html, doc } = read(); write(html, doc); console.log("Progress summary refreshed");
  } else if (cmd === "list" || !cmd) {
    const { doc } = read(); const db = tasksDb(doc);
    let list = rows(doc);
    if (o.status) { const id = findOpt(STATUS, "st", o.status); list = list.filter((r) => r.props["c-st"] === id); }
    if (o.project) { const id = findOpt(PROJECTS, "proj", o.project); list = list.filter((r) => r.props["c-proj"] === id); }
    for (const r of list.sort((a, b) => a.props["c-id"] - b.props["c-id"]))
      console.log(`T-${r.props["c-id"]}\t${label(db, "c-st", r.props["c-st"]).padEnd(12)}\t${label(db, "c-pri", r.props["c-pri"]).padEnd(6)}\t${label(db, "c-proj", r.props["c-proj"]).padEnd(12)}\t${r.title}`);
  } else {
    console.log("Commands: list, add, update, log, summary, init");
  }
} catch (e) { console.error("Error: " + e.message); process.exit(1); }
