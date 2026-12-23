import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, User, Clock, Bell, FileText, Flame, Trophy, Copy, Eraser, CalendarDays, Search, Plus, Phone, MessageCircle, ChevronRight, SlidersHorizontal, X } from "lucide-react";
import Sidebar from "../../components/Sidebar/Sidebar";
import { toast } from "../../utils/toast";
import { matchesSearch } from "../../utils/search";
import { billingApi } from "../ProjectBilling/billingMeta";
import {
  buildLeads, TEAM, STAGES, STL, STC, OPEN, isOpen, VIEWS, AGE, inAge, SERVICES, val, band, why, prio,
  touched, TODAY, plusDays, dd, ymd, fd, fdw, hm, L, pct, fmin, phF, ph10,
} from "./leadData";
import LeadDrawer from "./LeadDrawer";
import AddLead from "./AddLead";
import Pager from "./Pager";
import "./LeadTracker.css";
import "./LeadTrackerV2.css";

// Lead Tracker, new look (sample at /lead-tracker-new): the same data, actions and views as
// /lead-tracker, laid out more simply, with the date and time every lead came in.

// When a lead came in: "Today, 11:40 am" and "2 h ago"
const ago = (d) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(d)) / 6e4));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : m < 2880 ? "1 day ago" : `${Math.floor(m / 1440)} days ago`;
};
// the saved views, plus every lead with a proposal (quotation) sent
// The flow: every open lead sits in exactly one step. Anything done on a new lead (a follow-up, a call,
// a WhatsApp, a note, a quotation, a meeting) moves it out of New leads into Follow-up.
const fu = (l) => isOpen(l) && l.st !== "quoted";
const fresh0 = (l) => l.st === "new" && !l.nf && !touched(l);
const VW = {
  ...VIEWS,
  nocontact: ["New leads", fresh0],
  due: ["Follow-up today", l => fu(l) && l.nf === TODAY()],
  overdue: ["Follow-up overdue", l => fu(l) && !!l.nf && l.nf < TODAY()],
  later: ["Follow-up later", l => fu(l) && !!l.nf && l.nf > TODAY()],
  nodate: ["Follow-up, no date", l => fu(l) && !l.nf && !fresh0(l)],
  followup: ["Follow-up", l => fu(l) && !fresh0(l)],
  proposal: ["Proposal sent", l => l.st === "quoted"],
};
const okDate = (d) => d && !Number.isNaN(new Date(d).getTime());
const dayWord = (d) => (dd(d) === 0 ? "Today" : dd(d) === -1 ? "Yesterday" : fd(d));
export const When = ({ d, line }) => (!okDate(d) ? <span className="ltx-when none">No date saved</span>
  : line ? <span className="ltx-when in"><Clock size={12} />{dayWord(d)}, {hm(d)} · {ago(d)}</span>
    : <span className="ltx-when"><b>{dayWord(d)}, {hm(d)}</b><small>{ago(d)}</small></span>);

async function fetchAll(path, pageSize = 200) {
  const all = [];
  for (let p = 1; p < 40; p++) {
    const j = await billingApi(`${path}${path.includes("?") ? "&" : "?"}limit=${pageSize}&page=${p}`);
    const rows = j.data || [];
    all.push(...rows);
    const pages = j.pages || (j.total ? Math.ceil(j.total / pageSize) : 1);
    if (p >= pages || rows.length < pageSize) break;
  }
  return all;
}
const me = () => { try { return JSON.parse(localStorage.getItem("nnc_user") || "null")?.name || "Admin"; } catch { return "Admin"; } };
const PG = 50;
const OWN_C = ["#2563EB", "#7C3AED", "#0891B2", "#D97706", "#DB2777", "#64748B"];
const TABS = [["today", "Today"], ["list", "All leads"], ["board", "Pipeline"], ["clients", "Clients"], ["sources", "Sources"], ["team", "Team"]];
const NOF = { q: "", view: "open", stage: "", src: "", svc: "", age: "", band: "", owner: "", branch: "", site: "", client: "", project: "", dfield: "created", from: "", to: "", has: "", vmin: "", vmax: "" };
const FILTER_KEYS = ["q", "stage", "src", "svc", "age", "band", "owner", "branch", "site", "client", "project", "from", "to", "has", "vmin", "vmax"];
// which date the custom range looks at
const DFIELD = { created: ["Enquired on", l => l.day], last: ["Last activity", l => ymd(l.last)], nf: ["Next follow-up", l => l.nf], won: ["Won on", l => l.wonDate], lost: ["Lost on", l => l.lostDate] };
const monthStart = (k) => { const d = new Date(); d.setMonth(d.getMonth() + k, 1); return ymd(d); };
const monthEnd = (k) => { const d = new Date(); d.setMonth(d.getMonth() + k + 1, 0); return ymd(d); };
const PRESETS = [["Today", () => [TODAY(), TODAY()]], ["Last 7 days", () => [plusDays(-6), TODAY()]], ["Last 30 days", () => [plusDays(-29), TODAY()]], ["This month", () => [monthStart(0), TODAY()]], ["Last month", () => [monthStart(-1), monthEnd(-1)]], ["This year", () => [`${new Date().getFullYear()}-01-01`, TODAY()]]];

export const Score = ({ l }) => <span className={`lt-sc ${band(l.sc)}`} title="Lead score">{l.sc}</span>;

export default function LeadTrackerV2() {
  const [data, setData] = useState({ enquiries: [], leads: [], quotes: [], events: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("today");
  const [own, setOwn] = useState("all");
  const [br, setBr] = useState("all");
  const [f, setF] = useState(NOF);
  const [sort, setSort] = useState("prio");
  const [page, setPage] = useState(0);
  const [sel, setSel] = useState(() => new Set());
  const [openId, setOpenId] = useState(null);
  const [openTab, setOpenTab] = useState("ov");
  const [seq, setSeq] = useState(0);   // a new open (even of the same lead) starts the panel fresh
  const [per, setPer] = useState("q");
  const [cf, setCf] = useState({ q: "", f: "all", s: "biz", p: 0 });
  const [drag, setDrag] = useState(null);
  const [over, setOver] = useState("");
  const [adding, setAdding] = useState(false);
  const [tf, setTf] = useState({ q: "", src: "", svc: "", band: "", stage: "", owner: "" });   // filters on Today

  const load = useCallback(async (quiet) => {
    if (!quiet) setLoading(true);
    setError("");
    try {
      const [E, Ld, Q, ev] = await Promise.all([
        fetchAll("/enquiries"),
        fetchAll("/leads"),
        fetchAll("/quotations", 50).catch(() => []),
        billingApi(`/calendar-events?from=${ymd(Date.now() - 730 * 864e5)}&to=${plusDays(180)}`).catch(() => ({ list: [] })),
      ]);
      setData({ enquiries: E, leads: Ld, quotes: Q, events: ev.list || [] });
    } catch (err) { setError(err.message || "Could not load leads"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => buildLeads(data), [data]);
  const byId = useMemo(() => new Map(rows.map(r => [r.id, r])), [rows]);
  const owners = useMemo(() => [...TEAM, "Unassigned"], []);
  const ownC = (o) => (o === "Unassigned" ? "#94A3B8" : OWN_C[TEAM.indexOf(o)] || "#64748B");
  const branches = useMemo(() => [...new Set(rows.map(r => r.branch).filter(Boolean))].sort(), [rows]);
  const sources = useMemo(() => [...new Set(rows.map(r => r.source))].sort(), [rows]);
  const scope = useMemo(() => rows.filter(r => (own === "all" || r.owner === own) && (br === "all" || r.branch === br)), [rows, own, br]);
  // new leads waiting for a first call (last 14 days), the same count as the sidebar badge
  const freshNew = scope.filter(l => l.src === "enq" && l.st === "new" && dd(l.created) >= -14).length;

  /* ── saving: through the existing enquiry and lead APIs ── */
  const putEnq = (doc) => setData(d => ({ ...d, enquiries: d.enquiries.map(e => (String(e._id) === String(doc._id) ? { ...e, ...doc } : e)) }));
  const act = {
    async stage(l, st) {
      if (l.src !== "enq") return toast.error("Change the stage of a direct project from Projects");
      const j = await billingApi(`/enquiries/${l.id}`, { method: "PUT", body: { status: st, updatedBy: me() } });
      putEnq(j.data);
    },
    async owner(l, o) {
      if (l.src === "enq") putEnq((await billingApi(`/enquiries/${l.id}`, { method: "PUT", body: { assignedTo: o, updatedBy: me() } })).data);
      else { await billingApi(`/leads/${l.id}`, { method: "PUT", body: { repName: o, rep: o } }); load(true); }
    },
    async log(l, action, note, followUpDate) {
      if (l.src === "enq") {
        const body = { action, note, by: me() };
        if (followUpDate !== undefined) body.followUpDate = followUpDate || null;
        putEnq((await billingApi(`/enquiries/${l.id}/activity`, { method: "POST", body })).data);
        if (l.st === "new") putEnq((await billingApi(`/enquiries/${l.id}`, { method: "PUT", body: { status: followUpDate ? "follow-up" : "contacted", updatedBy: me() } })).data);
      } else {
        await billingApi(`/leads/${l.id}/comms`, { method: "POST", body: { type: action, summary: note } });
        if (followUpDate) await billingApi(`/leads/${l.id}/followups`, { method: "POST", body: { title: "Follow-up call", channel: "Call", dueDate: followUpDate, by: me() } });
        load(true);
      }
    },
    async follow(l, date) {
      if (l.src === "lead") {   // a lead added in Projects keeps its follow-ups in its own list
        if (!date) return toast.error("Remove this follow-up from Projects");
        await billingApi(`/leads/${l.id}/followups`, { method: "POST", body: { title: "Follow-up call", channel: "Call", dueDate: date, by: me() } });
        return load(true);
      }
      const body = { followUpDate: date || null, updatedBy: me() };
      if (date && (l.st === "new" || l.st === "contacted")) body.status = "follow-up";
      putEnq((await billingApi(`/enquiries/${l.id}`, { method: "PUT", body })).data);
    },
    async lost(l, reason) {
      if (l.src !== "enq") return toast.error("Close a direct project from Projects");
      putEnq((await billingApi(`/enquiries/${l.id}/lost`, { method: "POST", body: { lost: true, reason, by: me() } })).data);
    },
    async reopen(l) { putEnq((await billingApi(`/enquiries/${l.id}/lost`, { method: "POST", body: { lost: false, by: me() } })).data); },
    async convert(l) { await billingApi(`/enquiries/${l.id}/convert`, { method: "POST", body: { convertedBy: me() } }); await load(true); },
    async remove(l) {
      if (l.src !== "enq") throw new Error("Delete a direct project from Projects");
      await billingApi(`/enquiries/${l.id}`, { method: "DELETE" });
      setOpenId(null);
      setSel(s => { const n = new Set(s); n.delete(l.id); return n; });
      setData(d => ({ ...d, enquiries: d.enquiries.filter(e => String(e._id) !== String(l.id)) }));
    },
  };
  const run = async (fn, ok) => { try { await fn(); if (ok) toast.success(ok); return true; } catch (e) { toast.error(e.message || "Could not save"); return false; } };

  const openLead = (id, t = "ov") => { setOpenId(id); setOpenTab(t); setSeq(n => n + 1); };
  const goView = (v, extra = {}) => { setTab("list"); setF({ ...NOF, view: v, ...extra }); setPage(0); setSel(new Set()); setSort(v === "nocontact" ? "new" : "prio"); window.scrollTo(0, 0); };

  /* ── bulk actions ── */
  const bulk = async (label, fn) => {
    const L0 = [...sel].map(id => byId.get(id)).filter(Boolean);
    let ok = 0;
    for (const l of L0) { try { await fn(l); ok++; } catch { /* counted below */ } }
    toast[ok === L0.length ? "success" : "error"](`${ok} of ${L0.length} leads ${label}`);
    setSel(new Set());
  };

  const filtered = useMemo(() => {
    let A = f.view === "today_new" ? scope.filter(l => l.day === TODAY()) : scope.filter(VW[f.view]?.[1] || VW.open[1]);
    if (f.stage) A = A.filter(l => l.st === f.stage);
    if (f.src) A = A.filter(l => l.source === f.src);
    if (f.svc) A = A.filter(l => l.svc === f.svc);
    if (f.age) A = A.filter(l => inAge(l, f.age));
    if (f.band) A = A.filter(l => band(l.sc) === f.band);
    if (f.owner) A = A.filter(l => l.owner === f.owner);
    if (f.branch) A = A.filter(l => l.branch === f.branch);
    if (f.site) A = A.filter(l => (f.site === "lead" ? l.src === "lead" : l.src === "enq" && l.site === f.site));
    if (f.client.trim()) A = A.filter(l => matchesSearch(f.client, l.name, l.company));
    if (f.project.trim()) A = A.filter(l => matchesSearch(f.project, l.services, l.need, l.svc, l.landing, l.lead?.requirements));
    if (f.from || f.to) { const get = DFIELD[f.dfield]?.[1] || DFIELD.created[1]; A = A.filter(l => { const d = get(l); return d && (!f.from || d >= f.from) && (!f.to || d <= f.to); }); }
    if (f.has === "quote") A = A.filter(l => l.quotes.length);
    if (f.has === "noquote") A = A.filter(l => !l.quotes.length);
    if (f.has === "meet") A = A.filter(l => l.meets.length);
    if (f.has === "budget") A = A.filter(l => l.budget > 0);
    if (f.has === "email") A = A.filter(l => l.email);
    if (f.has === "balance") A = A.filter(l => l.money?.balance > 0);
    if (f.vmin !== "") A = A.filter(l => val(l) >= Number(f.vmin));
    if (f.vmax !== "") A = A.filter(l => val(l) <= Number(f.vmax));
    if (f.q.trim()) A = A.filter(l => matchesSearch(f.q, l.name, l.company, l.phone, l.email, l.need, l.services, l.svc, l.landing, l.source, l.owner, l.branch, (l.quotes || []).map(x => x.quoteNumber)));
    const so = { prio: (a, b) => prio(b) - prio(a), new: (a, b) => b.created - a.created, old: (a, b) => a.created - b.created, val: (a, b) => val(b) - val(a), score: (a, b) => b.sc - a.sc, nf: (a, b) => (a.nf || "9").localeCompare(b.nf || "9") }[sort];
    return [...A].sort(so);
  }, [scope, f, sort]);

  const exportCsv = (A, name = "leads") => {
    const head = ["Name", "Company", "Mobile", "Email", "Source", "Website", "Landing page", "Service", "Asked for", "Requirement", "Budget said", "Value", "Stage", "Score", "Owner", "Branch", "Enquired", "First reply (min)", "Last activity", "Next follow-up", "Quotations", "Latest quotation", "Meetings", "Won on", "Project value", "Received", "Balance", "Lost on", "Lost reason", "Next step"];
    const lines = [head, ...A.map(l => [l.name, l.company, l.phone, l.email, l.source, l.src === "lead" ? "Projects" : l.site === "nncdigital" ? "NNC Digital" : "NNC", l.landing, l.svc, l.services, l.need, l.budget || "", val(l), STL[l.st], l.sc, l.owner, l.branch, l.day, l.fr ?? "", ymd(l.last), l.nf || "", l.quotes.length, l.quoteVal || "", l.meets.length, l.wonDate || "", l.money?.total ?? "", l.money?.received ?? "", l.money?.balance ?? "", l.lostDate || "", l.reason, why(l)[0]])]
      .map(r => r.map(x => `"${String(x ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const u = URL.createObjectURL(new Blob([lines], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = u; a.download = `${name}-${TODAY()}.csv`; a.click(); URL.revokeObjectURL(u);
    toast.success(`${A.length} leads exported`);
  };

  const open = openId ? byId.get(openId) : null;
  const ctx = { scope, rows, branches, tf, setTf, goView, openLead, ownC, filtered, f, setF, sort, setSort, page, setPage, sel, setSel, sources, owners, act, run, bulk, exportCsv, per, setPer, cf, setCf, drag, setDrag, over, setOver, load };

  return (
    <div className="lt-layout ltx">
      <Sidebar />
      <div className="lt">
        <TopBar {...{ tab, setTab, setSel, freshNew, own, setOwn, setPage, br, setBr, branches, loading, load, setAdding, goView, rows, openLead }} />
        <div className="lt-wrap">

          {error ? <div className="lt-card lt-empty">{error} <button type="button" className="lt-btn sm" onClick={() => load()}>Try again</button></div>
            : loading && !rows.length ? <div className="lt-card lt-empty">Loading leads…</div>
            : tab === "today" ? <Today {...ctx} />
            : tab === "list" ? <List {...ctx} />
            : tab === "board" ? <Board {...ctx} />
            : tab === "clients" ? <Clients {...ctx} />
            : tab === "sources" ? <Sources {...ctx} />
            : <Team {...ctx} />}
          <p className="lt-note" style={{ marginTop: 16 }}>{rows.length.toLocaleString("en-IN")} leads from Enquiries and Projects. Changes made here save to the same records as All Leads.</p>
        </div>
      </div>
      {adding && <AddLead rows={rows} owners={owners} by={me()} onClose={() => setAdding(false)} onSaved={async (id) => { setAdding(false); await load(true); openLead(id); }} />}
      {open && <LeadDrawer key={`${open.id}-${seq}`} l={open} tab={openTab} setTab={setOpenTab} onClose={() => setOpenId(null)} onOpen={openLead} owners={owners} act={act} run={run} />}
    </div>
  );
}

/* ───────── Top bar ───────── */
const TAB_HINT = { today: "What to do today", list: "Every lead, with search and filters", board: "Leads by stage. Drag to move", clients: "Leads you won, with payments", sources: "Where leads come from", team: "How each person is doing" };
function TopBar({ tab, setTab, setSel, freshNew, own, setOwn, setPage, br, setBr, branches, loading, load, setAdding, goView, rows, openLead }) {
  const [q, setQ] = useState("");
  const [show, setShow] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const k = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); ref.current?.focus(); } };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  const hits = q.trim().length >= 2 ? rows.filter(l => matchesSearch(q, l.name, l.company, l.phone, l.email, l.need, l.services)).sort((a, b) => b.created - a.created).slice(0, 7) : [];
  const go = () => { if (!q.trim()) return; goView("all", { q }); setShow(false); };
  return (
    <div className="ltx-top">
      <div className="ltx-bar">
        <div className="ltx-title">
          <h1>All Leads</h1>
          <span>Every enquiry from the website, ads and calls, in one place</span>
        </div>
        <div className="ltx-search">
          <Search size={16} />
          <label className="lt-sr" htmlFor="ltx-q">Search all leads</label>
          <input id="ltx-q" ref={ref} type="search" placeholder="Search name, mobile, company…" value={q}
            onChange={e => { setQ(e.target.value); setShow(true); }} onFocus={() => setShow(true)} onBlur={() => setTimeout(() => setShow(false), 150)}
            onKeyDown={e => { if (e.key === "Enter") go(); if (e.key === "Escape") { setQ(""); setShow(false); } }} />
          <kbd>Ctrl K</kbd>
          {show && hits.length > 0 && (
            <div className="ltx-pop">
              {hits.map(l => (
                <button type="button" key={l.id} onMouseDown={e => e.preventDefault()} onClick={() => { openLead(l.id); setShow(false); }}>
                  <span><b>{l.name}</b><small>{phF(l.phone)}{l.company ? ` · ${l.company}` : ""}</small></span>
                  <When d={l.created} />
                </button>
              ))}
              <button type="button" className="all" onMouseDown={e => e.preventDefault()} onClick={go}>See every match in All leads <ChevronRight size={14} /></button>
            </div>
          )}
        </div>
        <button type="button" className="lt-btn ghost" onClick={() => load()} disabled={loading} title="Load the latest leads"><RefreshCw size={15} className={loading ? "lt-spin" : ""} />Refresh</button>
        <button type="button" className="lt-btn p" onClick={() => setAdding(true)}><Plus size={16} />New Lead</button>
      </div>
      <div className="ltx-nav">
        <nav className="ltx-tabs" aria-label="All Leads">
          {TABS.map(([k, t]) => (
            <button key={k} type="button" title={TAB_HINT[k]} className={tab === k ? "on" : ""} onClick={() => { setTab(k); setSel(new Set()); }}>
              {t}{k === "today" && freshNew > 0 && <em title="New leads from the last 14 days, not contacted yet">{freshNew}</em>}
            </button>
          ))}
        </nav>
        <span className="lt-sp" />
        <span className="ltx-lbl">Showing leads of</span>
        <div className="lt-seg" role="group" aria-label="Owner">
          {["all", ...TEAM].map(o => <button key={o} type="button" className={own === o ? "on" : ""} onClick={() => { setOwn(o); setPage(0); }}>{o === "all" ? "Everyone" : o}</button>)}
        </div>
        <label className="lt-sr" htmlFor="lt-br">Branch</label>
        <select id="lt-br" className="lt-in sm" value={br} onChange={e => { setBr(e.target.value); setPage(0); }}>
          <option value="all">All branches</option>{branches.map(b => <option key={b}>{b}</option>)}
        </select>
      </div>
    </div>
  );
}

/* ───────── Today ───────── */
const TF0 = { q: "", src: "", svc: "", band: "", stage: "", owner: "" };
// One lead row in a Today section: who, when it came in, why it is here, and the quick actions
function TodayRow({ l, openLead, ownC, act, run }) {
  const [w, cls] = why(l);
  return (
    <div className="ltx-row">
      <button type="button" className="main" onClick={() => openLead(l.id)} title="Open the lead">
        <span className="nm"><b>{l.name}</b><Score l={l} /></span>
        <span className="lt-sub">{l.svc} · {val(l) ? L(val(l)) : "no budget"} · {l.source}</span>
      </button>
      <When d={l.created} />
      <span className="todo"><span className={`lt-why ${cls}`}>{w}</span></span>
      <span className="acts">
        <span className="lt-av xs" style={{ background: ownC(l.owner) }} title={`Owner: ${l.owner}`}>{l.owner[0]}</span>
        <a className="ib" href={`tel:+91${ph10(l.phone)}`} title={`Call ${phF(l.phone)}`} aria-label={`Call ${l.name}`} onClick={() => setTimeout(() => openLead(l.id, "log"), 300)}><Phone size={15} /></a>
        <button type="button" className="ib wa" title="WhatsApp" aria-label={`WhatsApp ${l.name}`} onClick={() => openLead(l.id, "wa")}><MessageCircle size={15} /></button>
        <button type="button" className="ib" title="Follow up tomorrow" aria-label="Follow up tomorrow" onClick={() => run(() => act.follow(l, plusDays(1)), "Follow-up set for tomorrow")}><CalendarDays size={15} /></button>
      </span>
    </div>
  );
}
function Today({ scope: all, tf, setTf, sources, owners, goView, openLead, ownC, act, run }) {
  const t = TODAY(), ms = t.slice(0, 8) + "01";
  const scope = all.filter(l => (!tf.src || l.source === tf.src) && (!tf.svc || l.svc === tf.svc) && (!tf.band || band(l.sc) === tf.band) && (!tf.stage || l.st === tf.stage) && (!tf.owner || l.owner === tf.owner)
    && matchesSearch(tf.q, l.name, l.company, l.phone, l.email, l.need, l.services, l.svc, l.owner));
  const nOn = ["src", "svc", "band", "stage", "owner"].filter(k => tf[k]).length;
  const tOn = Object.values(tf).some(Boolean);
  const [fo, setFo] = useState(nOn > 0);
  const [more, setMore] = useState({});
  const set = (k, v) => setTf(x => ({ ...x, [k]: v }));
  const pick = (k, label, opts) => (
    <><label className="lt-sr" htmlFor={`tf-${k}`}>{label}</label>
      <select id={`tf-${k}`} className={`lt-in ${tf[k] ? "set" : ""}`} value={tf[k]} onChange={e => set(k, e.target.value)}><option value="">{label}</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></>
  );
  const recent = (l) => dd(l.created) >= -14;
  const newL = scope.filter(VW.nocontact[1]), newRecent = newL.filter(recent).sort((a, b) => b.created - a.created);
  const due = scope.filter(VW.due[1]).sort((a, b) => prio(b) - prio(a));
  const late = scope.filter(VW.overdue[1]).sort((a, b) => (b.nf || "").localeCompare(a.nf || ""));
  const waiting = scope.filter(VW.quoted[1]).sort((a, b) => prio(b) - prio(a));
  const props = scope.filter(VW.proposal[1]);
  const wonM = scope.filter(l => l.st === "won" && l.wonDate >= ms), cm = scope.filter(l => l.day >= ms);
  const meetT = scope.flatMap(l => l.meets.filter(m => ymd(m.date) === t).map(m => ({ m, l }))).sort((a, b) => (a.m.time || "").localeCompare(b.m.time || ""));
  const total = newRecent.length + due.length + late.length + waiting.length;
  const fun = [["Enquiries", cm.length], ["Contacted", cm.filter(l => l.st !== "new").length], ["Proposal or later", cm.filter(l => l.st === "quoted" || l.st === "won" || l.quotes.length).length], ["Won", cm.filter(l => l.st === "won").length]];
  // the flow across the top: click a step to open its list
  const steps = [
    ["nocontact", "New leads", newL.length, `${scope.filter(l => l.day === t).length} came in today`, "new"],
    ["due", "Follow-up today", due.length, late.length ? <><em className="red">{late.length}</em> overdue</> : "None overdue", "fu"],
    ["proposal", "Proposal sent", props.length, `${L(props.reduce((a, l) => a + val(l), 0))} waiting`, "prop"],
    ["won", "Won this month", wonM.length, `${L(wonM.reduce((a, l) => a + val(l), 0))} · ${pct(cm.filter(l => l.st === "won").length, cm.length)}% converted`, "won"],
  ];
  // today's work, in the same order as the flow
  const sections = [
    ["nocontact", "Call new leads first", "Came in during the last 14 days and nobody has called yet.", newRecent, "new"],
    ["due", "Follow-ups due today", "You promised these clients a call back today.", due, "fu"],
    ["overdue", "Overdue follow-ups", "The call back date has passed. Call them, or set a new date.", late, "late"],
    ["quoted", "Proposals waiting for a reply", "Quotation sent 3 or more days ago. Ask if they have questions.", waiting, "prop"],
  ];
  return (
    <>
      <div className="ltx-sum">
        <div>
          <h2>Today</h2>
          <p>{fdw(new Date())} · <b>{total} {total === 1 ? "lead needs" : "leads need"} action</b></p>
        </div>
        <div className="ltx-tool">
          <div className="ltx-search wide">
            <Search size={15} />
            <label className="lt-sr" htmlFor="tf-q">Search today's leads</label>
            <input id="tf-q" type="search" placeholder="Search today's leads" value={tf.q} onChange={e => set("q", e.target.value)} />
          </div>
          <button type="button" className={`lt-btn ${fo || nOn ? "on-o" : ""}`} onClick={() => setFo(x => !x)} aria-expanded={fo}><SlidersHorizontal size={15} />Filters{nOn ? ` (${nOn})` : ""}</button>
        </div>
      </div>
      {fo && (
        <div className="ltx-frow">
          {pick("owner", "Any owner", owners.map(o => [o, o]))}
          {pick("src", "Any source", sources.map(x => [x, x]))}
          {pick("svc", "Any service", SERVICES.map(x => [x, x]))}
          {pick("stage", "Any stage", STAGES.map(x => [x[0], x[1]]))}
          {pick("band", "Any score", [["hot", "Hot (70+)"], ["warm", "Warm (45 to 69)"], ["cold", "Cold (below 45)"]])}
          {tOn && <button type="button" className="lt-link" onClick={() => setTf(TF0)}>Clear</button>}
        </div>
      )}
      {tOn && <p className="ltx-showing">Showing {scope.length} of {all.length} leads</p>}

      <div className="ltx-steps4">
        {steps.map(([k, tt, n, s, tone], i) => (
          <button type="button" key={k} className={`ltx-st t-${tone}`} onClick={() => goView(k)} title="Open this list">
            <span className="top"><span className="dot">{i + 1}</span><span className="lb">{tt}</span><ChevronRight size={15} className="go" /></span>
            <b className="n">{n}</b>
            <span className="s">{s}</span>
          </button>
        ))}
      </div>

      <div className="ltx-cols">
        <div className="ltx-colm">
          {sections.map(([k, tt, d, A, tone]) => {
            const lim = more[k] ? 25 : 5;
            return (
              <section className={`ltx-card ltx-sec t-${tone}`} key={k}>
                <header>
                  <span className="bar" />
                  <div className="hx"><h3>{tt}</h3><span className="lt-sub">{d}</span></div>
                  <span className="cnt">{A.length}</span>
                  {A.length > 0 && <button type="button" className="lt-link" onClick={() => goView(k)}>See all</button>}
                </header>
                {A.slice(0, lim).map(l => <TodayRow key={l.id} l={l} openLead={openLead} ownC={ownC} act={act} run={run} />)}
                {!A.length && <div className="ltx-none">Nothing here. Well done.</div>}
                {A.length > 5 && !more[k] && <button type="button" className="ltx-more" onClick={() => setMore(m => ({ ...m, [k]: true }))}>Show {Math.min(20, A.length - 5)} more</button>}
              </section>
            );
          })}
        </div>

        <div className="ltx-cols-side">
          {meetT.length > 0 && (
            <section className="ltx-card">
              <header><h3>Meetings today</h3><span className="cnt">{meetT.length}</span></header>
              {meetT.map(({ m, l }) => (
                <button type="button" className="ltx-side" key={m._id} onClick={() => openLead(l.id, "mt")}>
                  <span className="tm">{m.time || "All day"}</span>
                  <span className="x"><b>{l.name}</b><span className="lt-sub">{m.title || m.type} · {{ meet: "Google Meet", office: "Office", phone: "Phone" }[m.mode] || m.mode || "Meeting"}{m.done ? " · done" : ""}</span></span>
                </button>
              ))}
            </section>
          )}
          <section className="ltx-card">
            <header><h3>This month</h3><span className="lt-sub in">from {fd(ms)}</span></header>
            <div className="ltx-pad">
              {fun.map(([t2, n], i) => (
                <div className="ltx-fun" key={t2}>
                  <span>{t2}</span><b>{n}{i ? <small> · {pct(n, fun[0][1])}%</small> : null}</b>
                  <div className="bar"><i style={{ width: `${i ? pct(n, fun[0][1]) : 100}%` }} /></div>
                </div>
              ))}
            </div>
          </section>
          <section className="ltx-card">
            <header><h3>Tidy up</h3></header>
            {[[<CalendarDays size={16} />, "Follow-up, no date", "Contacted, no next call date", "nodate"],
              [<Copy size={16} />, "Same number again", "Enquired before with this mobile", "dup"],
              [<Eraser size={16} />, "Clean up old leads", "No activity for 30+ days", "clean"]].map(([ic, t2, s, v]) => (
              <button type="button" className="ltx-side" key={v} onClick={() => goView(v)}>
                <span className="ic">{ic}</span>
                <span className="x"><b>{t2}</b><span className="lt-sub">{s}</span></span>
                <b className="num">{scope.filter(VW[v][1]).length}</b>
              </button>
            ))}
          </section>
        </div>
      </div>
    </>
  );
}

/* ───────── All leads ───────── */
// The views, grouped by what to do with them
// The lead flow, in the order a lead moves: new, follow-up, overdue, proposal, then won or lost
const FLOW = [
  ["nocontact", "New leads", "Not called yet. Call them, then set a follow-up date.", "new"],
  ["followup", "Follow-up", "Called. Next call date set. Send a proposal when ready.", "fu", [
    ["due", "Today", "Call back today, as promised."],
    ["overdue", "Overdue", "The call back date has passed. Call them, or set a new date."],
    ["later", "Later", "Next call is on a later date."],
    ["nodate", "No date set", "Contacted, but no next call date. Set one."],
  ]],
  ["proposal", "Proposal sent", "Quotation sent, waiting for a yes.", "prop"],
  ["won", "Won", "Became clients.", "won"],
  ["lost", "Lost", "Closed without a sale.", "lost"],
];
const MORE = [
  ["quoted", "Proposal, no reply 3+ days", "Quotation sent 3 or more days ago and no answer yet. Ask if they have questions."],
  ["hot", "Hot leads", "Score 70 or more. The most likely to buy."],
  ["quiet", "Gone quiet", "No activity for 14 or more days. Send a gentle follow-up."],
  ["dup", "Same number again", "This mobile number has enquired before. Check the earlier lead."],
  ["clean", "Clean up old leads", "Open but no activity for 30+ days. Select them and mark lost in bulk."],
  ["open", "All open", "Every lead still in progress."],
  ["all", "Everything", "Every lead: open, won and lost."],
];
const SUBS = FLOW.flatMap(s => (s[4] || []).map(([k, tt, d]) => [k, `Follow-up ${tt.toLowerCase()}`, d]));
const VIEW_META = Object.fromEntries([["today_new", "New today", "Enquiries that came in today."], ...FLOW, ...SUBS, ...MORE].map(v => [v[0], v]));
const HAS = { quote: "A quotation", noquote: "No quotation yet", meet: "A meeting", budget: "A budget", email: "An email address", balance: "A balance due" };
const SITE = { nnc: "NNC website and CRM", nncdigital: "NNC Digital website", lead: "Added in Projects" };
const FL = { stage: "Stage", src: "Source", svc: "Service", age: "Age", band: "Score", owner: "Owner", branch: "Branch", site: "Came from", client: "Client", project: "Requirement", from: "From", to: "To", has: "Has", vmin: "Value from", vmax: "Value up to" };
const chipVal = (k, v) => ({ stage: () => STL[v], age: () => AGE.find(a => a[0] === v)?.[1], band: () => ({ hot: "Hot", warm: "Warm", cold: "Cold" })[v], site: () => SITE[v], has: () => HAS[v], from: () => fd(v), to: () => fd(v), vmin: () => L(Number(v)), vmax: () => L(Number(v)) }[k]?.() ?? v);

function List({ rows, scope, filtered: A, f, setF, sort, setSort, page, setPage, sel, setSel, sources, owners, branches, openLead, ownC, act, bulk, exportCsv }) {
  const [open, setOpen] = useState(false);
  const [per, setPer] = useState(50);
  const [lostR, setLostR] = useState("");
  const on = FILTER_KEYS.filter(k => k !== "q" && k !== "dfield" && f[k] !== "" && f[k] != null);
  const pages = Math.max(1, Math.ceil(A.length / per)), pg = Math.min(page, pages - 1), P = A.slice(pg * per, pg * per + per);
  const allSel = P.length > 0 && P.every(l => sel.has(l.id));
  const setFl = (k, v) => { setF(x => ({ ...x, [k]: v })); setPage(0); };
  const tog = (id) => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const pickView = (k) => { setF({ ...f, view: k }); setPage(0); setSel(new Set()); };
  const meta = VIEW_META[f.view] || VIEW_META.open;
  const cnt = (k) => (k === "today_new" ? scope.filter(l => l.day === TODAY()).length : scope.filter(VW[k][1]).length);
  const sel2 = (k, t, opts, any) => (
    <div className="lt-f"><label htmlFor={`lf-${k}`}>{t}</label>
      <select id={`lf-${k}`} value={f[k]} onChange={e => setFl(k, e.target.value)}><option value="">{any}</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
  );
  return (
    <div className="ltx-ll">
      {/* step 1: choose a list */}
      <aside className="ltx-views" aria-label="Lists">
        <p className="ltx-step"><b>1</b>Choose a list</p>
        {f.view === "today_new" && <button type="button" className="ltx-v on"><span>New today</span><i>{cnt("today_new")}</i></button>}
        <h6 className="ltx-gh">Lead flow</h6>
        <ol className="ltx-flow">
          {FLOW.map(([k, tt, d, tone, subs], i) => (
            <li key={k}>
              <button type="button" title={d} className={`ltx-fs t-${tone} ${f.view === k ? "on" : ""}`} onClick={() => pickView(k)}>
                <span className="dot">{i + 1}</span>
                <span className="tx"><b>{tt}</b><small>{d}</small></span>
                <i>{cnt(k)}</i>
              </button>
              {subs && (
                <div className="ltx-subs">
                  {subs.map(([sk, st2, sd]) => (
                    <button type="button" key={sk} title={sd} className={`ltx-sub s-${sk} ${f.view === sk ? "on" : ""}`} onClick={() => pickView(sk)}>
                      <span>{st2}</span><i>{cnt(sk)}</i>
                    </button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ol>
        <div className="ltx-vg">
          <h6>Other lists</h6>
          {MORE.map(([k, tt, d]) => (
            <button type="button" key={k} title={d} className={`ltx-v ${f.view === k ? "on" : ""}`} onClick={() => pickView(k)}><span>{tt}</span><i>{cnt(k)}</i></button>
          ))}
        </div>
      </aside>

      <div className="ltx-lmain">
        {/* what this list is */}
        <div className="ltx-vhead">
          <div>
            <h2>{meta[1]} <span>{A.length} {A.length === 1 ? "lead" : "leads"}</span></h2>
            <p>{meta[2]}</p>
          </div>
          <details className="ltx-exp">
            <summary className="lt-btn sm">Export</summary>
            <div>
              <button type="button" onClick={() => exportCsv(A, "leads-view")}>This list ({A.length})<small>With the filters you picked</small></button>
              <button type="button" onClick={() => exportCsv(rows, "all-leads")}>Every lead ({rows.length})<small>No filters</small></button>
            </div>
          </details>
        </div>

        {/* step 2: narrow it down */}
        <p className="ltx-step"><b>2</b>Search or filter <small>(optional)</small></p>
        <div className="ltx-tool">
          <div className="ltx-search wide">
            <Search size={16} />
            <label className="lt-sr" htmlFor="lt-q">Search this list</label>
            <input id="lt-q" type="search" placeholder="Search name, mobile, company or requirement" value={f.q} onChange={e => setFl("q", e.target.value)} />
          </div>
          <button type="button" className={`lt-btn ${open || on.length ? "on-o" : ""}`} onClick={() => setOpen(x => !x)} aria-expanded={open}><SlidersHorizontal size={15} />Filters{on.length ? ` (${on.length})` : ""}</button>
          <label className="lt-sr" htmlFor="lt-sort">Sort</label>
          <select id="lt-sort" className="lt-in" value={sort} onChange={e => setSort(e.target.value)}>
            {[["prio", "Most important first"], ["new", "Newest first"], ["old", "Oldest first"], ["val", "Highest value"], ["score", "Highest score"], ["nf", "Next follow-up date"]].map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
        </div>
        {on.length > 0 && (
          <div className="ltx-on">
            {on.map(k => <button type="button" key={k} className="ltx-fc" onClick={() => setFl(k, "")} title="Remove this filter">{FL[k]}: <b>{chipVal(k, f[k])}</b><X size={13} /></button>)}
            <button type="button" className="lt-link" onClick={() => { setF({ ...NOF, view: f.view, q: f.q }); setPage(0); }}>Clear all</button>
          </div>
        )}
        {open && (
          <div className="lt-card ltx-fp">
            <h6>About the lead</h6>
            <div className="lt-mgrid">
              {sel2("stage", "Stage", STAGES.map(s => [s[0], s[1]]), "Any stage")}
              {sel2("src", "Source", sources.map(s => [s, s]), "Any source")}
              {sel2("svc", "Service", SERVICES.map(s => [s, s]), "Any service")}
              {sel2("band", "Score", [["hot", "Hot (70+)"], ["warm", "Warm (45 to 69)"], ["cold", "Cold (below 45)"]], "Any score")}
              {sel2("owner", "Owner", owners.map(o => [o, o]), "Everyone")}
              {sel2("branch", "Branch", branches.map(b => [b, b]), "All branches")}
              {sel2("site", "Came from", Object.entries(SITE), "Anywhere")}
              {sel2("has", "Has", Object.entries(HAS), "Anything")}
              <div className="lt-f"><label htmlFor="mf-client">Client name or company</label><input id="mf-client" type="search" value={f.client} onChange={e => setFl("client", e.target.value)} placeholder="Ravi, Green Interiors" /></div>
              <div className="lt-f"><label htmlFor="mf-proj">Requirement</label><input id="mf-proj" type="search" value={f.project} onChange={e => setFl("project", e.target.value)} placeholder="e-commerce, school app" /></div>
              <div className="lt-f"><label htmlFor="mf-vmin">Value from (₹)</label><input id="mf-vmin" type="number" min="0" step="5000" value={f.vmin} onChange={e => setFl("vmin", e.target.value)} placeholder="0" /></div>
              <div className="lt-f"><label htmlFor="mf-vmax">Value up to (₹)</label><input id="mf-vmax" type="number" min="0" step="5000" value={f.vmax} onChange={e => setFl("vmax", e.target.value)} placeholder="Any" /></div>
            </div>
            <h6>Dates</h6>
            <div className="lt-mgrid">
              {sel2("age", "How old", AGE.map(b => [b[0], b[1]]), "Any age")}
              <div className="lt-f"><label htmlFor="mf-df">Date to look at</label><select id="mf-df" value={f.dfield} onChange={e => setFl("dfield", e.target.value)}>{Object.entries(DFIELD).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</select></div>
              <div className="lt-f"><label htmlFor="mf-from">From</label><input id="mf-from" type="date" value={f.from} max={f.to || undefined} onChange={e => setFl("from", e.target.value)} /></div>
              <div className="lt-f"><label htmlFor="mf-to">To</label><input id="mf-to" type="date" value={f.to} min={f.from || undefined} onChange={e => setFl("to", e.target.value)} /></div>
            </div>
            <div className="lt-chips">{PRESETS.map(([t, fn]) => { const [a, b] = fn(); return <button type="button" key={t} className={`lt-chip ${f.from === a && f.to === b ? "on" : ""}`} onClick={() => { setF(x => ({ ...x, from: a, to: b })); setPage(0); }}>{t}</button>; })}</div>
            <div className="ltx-fpf">
              <span className="lt-note">{A.length} leads match. Tip: choose <b>Everything</b> on the left to include won and lost leads.</span>
              <span className="lt-sp" />
              <button type="button" className="lt-btn sm" onClick={() => { setF({ ...NOF, view: f.view, q: f.q }); setPage(0); }}>Clear all</button>
              <button type="button" className="lt-btn sm p" onClick={() => setOpen(false)}>Done</button>
            </div>
          </div>
        )}

        {/* step 3: work the list */}
        <p className="ltx-step"><b>3</b>Click a lead to open it, or tick several to change them together</p>
        <section className="lt-card">
          <Pager total={A.length} page={pg} per={per} onPage={setPage} onPer={setPer} top />
          <div className="lt-tw"><table className="ltx-tbl">
            <thead><tr>
              <th style={{ width: 34 }}><input type="checkbox" checked={allSel} aria-label="Select all on this page" onChange={e => setSel(s => { const n = new Set(s); P.forEach(l => (e.target.checked ? n.add(l.id) : n.delete(l.id))); return n; })} /></th>
              <th>Lead</th><th>Came in</th><th>Wants</th><th>Stage</th><th>Next step</th><th>Owner</th><th className="r">Contact</th>
            </tr></thead>
            <tbody>
              {P.map(l => {
                const [w, cls] = why(l);
                return (
                  <tr key={l.id} className={`rw ${sel.has(l.id) ? "sel" : ""}`} onClick={() => openLead(l.id)}>
                    <td onClick={e => e.stopPropagation()}><input type="checkbox" checked={sel.has(l.id)} onChange={() => tog(l.id)} aria-label={`Select ${l.name}`} /></td>
                    <td className="nm">
                      <span className="ltx-nm"><b>{l.name}</b><Score l={l} />{l.dup && <span className="lt-pill p-blue">Repeat</span>}</span>
                      <span className="lt-sub">{phF(l.phone)}{l.company ? ` · ${l.company}` : l.branch ? ` · ${l.branch}` : ""}</span>
                    </td>
                    <td><When d={l.created} /></td>
                    <td><b className="ltx-svc">{l.svc}</b><span className="lt-sub">{val(l) ? L(val(l)) : "No budget"} · {l.source}</span></td>
                    <td><span className="lt-pill" style={{ background: `${STC[l.st]}1A`, color: STC[l.st] }}>{STL[l.st]}</span></td>
                    <td className="ltx-next"><span className={`lt-why ${cls}`}>{w}</span></td>
                    <td><span className="ltx-own"><span className="lt-av xs" style={{ background: ownC(l.owner) }}>{l.owner[0]}</span>{l.owner}</span></td>
                    <td className="r" onClick={e => e.stopPropagation()}>
                      <span className="ltx-ca">
                        <a className="lt-btn sm ic" href={`tel:+91${ph10(l.phone)}`} title={`Call ${phF(l.phone)}`} aria-label={`Call ${l.name}`} onClick={() => setTimeout(() => openLead(l.id, "log"), 300)}><Phone size={14} /></a>
                        <button type="button" className="lt-btn sm g ic" title="WhatsApp" aria-label={`WhatsApp ${l.name}`} onClick={() => openLead(l.id, "wa")}><MessageCircle size={14} /></button>
                      </span>
                    </td>
                  </tr>
                );
              })}
              {!P.length && <tr><td colSpan={8} className="lt-empty">No leads in this list{on.length || f.q ? " with these filters. Try Clear all." : "."}</td></tr>}
            </tbody>
          </table></div>
          <Pager total={A.length} page={pg} per={per} onPage={setPage} onPer={setPer} />
        </section>
        {sel.size > 0 && (
          <div className="lt-bulk">
            <b>{sel.size} selected</b>
            {sel.size < A.length && <button type="button" className="lt-btn sm" onClick={() => setSel(new Set(A.map(l => l.id)))}>Select all {A.length} in this list</button>}
            <span className="lt-sp" />
            <label className="lt-sr" htmlFor="lb-own">Assign</label>
            <select id="lb-own" value="" onChange={e => { const o = e.target.value; if (o) bulk(`assigned to ${o}`, l => act.owner(l, o)); }}>
              <option value="">Assign to…</option>{owners.filter(o => o !== "Unassigned").map(o => <option key={o}>{o}</option>)}
            </select>
            <label className="lt-sr" htmlFor="lb-st">Stage</label>
            <select id="lb-st" value="" onChange={e => { const s = e.target.value; if (s) bulk(`moved to ${STL[s]}`, l => act.stage(l, s)); }}>
              <option value="">Move to stage…</option>{OPEN.map(s => <option key={s} value={s}>{STL[s]}</option>)}
            </select>
            <button type="button" className="lt-btn sm" onClick={() => bulk(`set to follow up on ${fd(plusDays(7))}`, l => act.follow(l, plusDays(7)))}>Follow up next week</button>
            <label className="lt-sr" htmlFor="lb-lost">Mark lost</label>
            <select id="lb-lost" value={lostR} onChange={e => { const r = e.target.value; setLostR(""); if (r) bulk(`marked lost`, l => act.lost(l, r)); }}>
              <option value="">Mark lost…</option>{LOST.map(r => <option key={r}>{r}</option>)}
            </select>
            <button type="button" className="lt-btn sm" onClick={() => exportCsv([...sel].map(id => A.find(l => l.id === id)).filter(Boolean))}>Export</button>
            <button type="button" className="lt-btn sm" onClick={() => setSel(new Set())}>Clear</button>
            <span className="lt-sub" style={{ color: "#CBD5E1", width: "100%" }}>Bulk changes save one lead at a time.</span>
          </div>
        )}
      </div>
    </div>
  );
}

const LOST = ["Not responding", "Budget too low", "Went with another agency", "Just enquiring", "Timeline not suitable", "Did it in-house", "Project cancelled", "Wrong number or spam"];

/* ───────── Pipeline ───────── */
// The same flow as All leads, as columns. Dropping a card sets the stage that column stands for.
const COLS = [
  ["nocontact", "New leads", "Not called yet", "new", "new"],
  ["followup", "Follow-up", "Called, next call planned", "fu", "follow-up"],
  ["proposal", "Proposal sent", "Waiting for a yes", "prop", "quoted"],
  ["won", "Won", "This month", "won", "won"],
  ["lost", "Lost", "This month", "lost", "lost"],
];
function Board({ scope, openLead, ownC, act, run, drag, setDrag, over, setOver, goView }) {
  const ms = TODAY().slice(0, 8) + "01";
  const drop = (st) => {
    const l = scope.find(x => x.id === drag);
    setDrag(null); setOver("");
    if (!l || l.st === st) return;
    if (st === "lost") return openLead(l.id, "lost");
    run(() => act.stage(l, st), `${l.name} moved to ${STL[st]}`);
  };
  return (
    <>
      <div className="ltx-sum">
        <div>
          <h2>Pipeline</h2>
          <p>Drag a card to the next step. Each column shows its 25 best leads.</p>
        </div>
      </div>
      <div className="ltx-board">
        {COLS.map(([k, tt, sub, tone, st], i) => {
          let A = scope.filter(VW[k][1]);
          if (k === "won") A = A.filter(l => l.wonDate >= ms);
          if (k === "lost") A = A.filter(l => l.lostDate >= ms);
          A.sort((a, b) => b.sc - a.sc);
          return (
            <div key={k} className={`ltx-col t-${tone} ${over === k ? "over" : ""}`}
              onDragOver={e => { if (drag) { e.preventDefault(); setOver(k); } }} onDragLeave={() => setOver("")} onDrop={e => { e.preventDefault(); drop(st); }}>
              <div className="ch">
                <span className="dot">{i + 1}</span>
                <div className="cx"><b>{tt}</b><small>{sub}</small></div>
                <span className="cnt">{A.length}</span>
              </div>
              <div className="cv">{L(A.reduce((a, l) => a + val(l), 0))}</div>
              <div className="cards">
                {A.slice(0, 25).map(l => (
                  <div key={l.id} className="ltx-kc" draggable={l.src === "enq"} onDragStart={() => setDrag(l.id)} onClick={() => openLead(l.id)} role="button" tabIndex={0} onKeyDown={e => { if (e.key === "Enter") openLead(l.id); }}>
                    <div className="kt"><b>{l.name}</b><span className="lt-av xs" style={{ background: ownC(l.owner) }} title={l.owner}>{l.owner[0]}</span></div>
                    <span className="lt-sub">{l.svc}</span>
                    <div className="kb"><span className="v">{val(l) ? L(val(l)) : "No budget"}</span><span className="lt-sub">{okDate(l.created) ? `${dayWord(l.created)}` : ""}</span></div>
                  </div>
                ))}
                {A.length > 25 && <button type="button" className="ltx-more" onClick={() => goView(k)}>View all {A.length}</button>}
                {!A.length && <span className="ltx-none">Nothing here</span>}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

/* ───────── Clients ───────── */
function Clients({ scope, openLead, ownC, cf, setCf }) {
  const W = scope.filter(l => l.st === "won");
  let A = W.filter(l => matchesSearch(cf.q, l.name, l.company, l.phone, l.email, l.need, l.services, l.owner, l.branch));
  const m = (l) => l.money || { total: 0, received: 0, balance: 0 };
  if (cf.f === "due") A = A.filter(l => m(l).balance > 0);
  if (cf.f === "paid") A = A.filter(l => m(l).total > 0 && m(l).balance <= 0);
  A.sort(cf.s === "bal" ? (a, b) => m(b).balance - m(a).balance : cf.s === "new" ? (a, b) => (b.wonDate || "").localeCompare(a.wonDate || "") : (a, b) => m(b).total - m(a).total);
  const tb = W.reduce((a, l) => a + m(l).total, 0), tr = W.reduce((a, l) => a + m(l).received, 0);
  const cper = cf.per || 50, cp = Math.min(cf.p, Math.max(0, Math.ceil(A.length / cper) - 1));
  const P = A.slice(cp * cper, cp * cper + cper);
  return (
    <>
      <h2 className="lt-t">Clients<span>.</span></h2>
      <p className="lt-lead">Every lead you won, with the project value, what was received and the balance. Open a client for the full history.</p>
      <div className="lt-kp">
        <div><span>Clients</span><b>{W.length}</b></div>
        <div><span>Total business</span><b>{L(tb)}</b><small>incl. GST where applicable</small></div>
        <div><span>Received</span><b style={{ color: "var(--ok)" }}>{L(tr)}</b></div>
        <div><span>Balance due</span><b style={{ color: "var(--red)" }}>{L(tb - tr)}</b><small>{W.filter(l => m(l).balance > 0).length} clients</small></div>
      </div>
      <div className="lt-fbar">
        <label className="lt-sr" htmlFor="lt-cq">Search clients</label>
        <input id="lt-cq" type="search" className="lt-search" placeholder="Search client, company or mobile" value={cf.q} onChange={e => setCf({ ...cf, q: e.target.value, p: 0 })} />
        <div className="lt-chips">{[["all", "All"], ["due", "Balance due"], ["paid", "Fully paid"]].map(([k, t]) => <button type="button" key={k} className={`lt-chip ${cf.f === k ? "on" : ""}`} onClick={() => setCf({ ...cf, f: k, p: 0 })}>{t}</button>)}</div>
        <label className="lt-sr" htmlFor="lt-cs">Sort</label>
        <select id="lt-cs" className="lt-in sm" value={cf.s} onChange={e => setCf({ ...cf, s: e.target.value })}>{[["biz", "Biggest business"], ["bal", "Highest balance"], ["new", "Newest client"]].map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
      </div>
      <section className="lt-card">
        <div className="lt-tw"><table>
          <thead><tr><th>Client</th><th>Service</th><th>Won on</th><th>Project stage</th><th className="r">Total</th><th className="r">Received</th><th className="r">Balance</th><th className="r">Meetings</th><th className="r">Quotations</th><th>Owner</th></tr></thead>
          <tbody>
            {P.map(l => (
              <tr key={l.id} className="rw" onClick={() => openLead(l.id, "tx")}>
                <td className="nm"><b>{l.company || l.name}</b><span className="lt-sub">{l.company ? l.name : l.branch} · {phF(l.phone)}</span></td>
                <td>{l.svc}</td><td className="num">{fd(l.wonDate)}</td><td>{l.lead?.projectStage || <span className="lt-sub">Not started</span>}</td>
                <td className="r num"><b>{L(m(l).total)}</b></td><td className="r num" style={{ color: "var(--ok)" }}>{L(m(l).received)}</td>
                <td className="r num">{m(l).balance > 0 ? <b style={{ color: "var(--amb)" }}>{L(m(l).balance)}</b> : <span className="lt-sub">{m(l).total ? "Paid" : "-"}</span>}</td>
                <td className="r num">{l.meets.length}</td><td className="r num">{l.quotes.length}</td>
                <td><span className="lt-av" style={{ background: ownC(l.owner) }} title={l.owner}>{l.owner[0]}</span></td>
              </tr>
            ))}
            {!P.length && <tr><td colSpan={10} className="lt-empty">No clients match.</td></tr>}
          </tbody>
        </table></div>
        <Pager total={A.length} page={cp} per={cper} onPage={p => setCf(c => ({ ...c, p }))} onPer={n => setCf(c => ({ ...c, per: n, p: 0 }))} label="clients" />
      </section>
    </>
  );
}

/* ───────── Sources ───────── */
function period(per) {
  const d = new Date();
  if (per === "month") return [TODAY().slice(0, 8) + "01", TODAY()];
  if (per === "lmonth") return [ymd(new Date(d.getFullYear(), d.getMonth() - 1, 1)), ymd(new Date(d.getFullYear(), d.getMonth(), 0))];
  if (per === "q") return [plusDays(-89), TODAY()];
  if (per === "y") return [plusDays(-364), TODAY()];
  return ["2000-01-01", TODAY()];
}
const PERS = [["month", "This month"], ["lmonth", "Last month"], ["q", "Last 90 days"], ["y", "Last 12 months"], ["all", "All time"]];
function PerSeg({ per, setPer }) {
  const [a, b] = period(per);
  return <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 12, flexWrap: "wrap" }}><div className="lt-seg">{PERS.map(([k, t]) => <button type="button" key={k} className={per === k ? "on" : ""} onClick={() => setPer(k)}>{t}</button>)}</div>{per !== "all" && <span className="lt-note">{fd(a)} to {fd(b)}</span>}</div>;
}
function Sources({ scope, per, setPer }) {
  const [a, b] = period(per), P = scope.filter(l => l.day >= a && l.day <= b);
  const srcs = [...new Set(P.map(l => l.source))];
  const rows = srcs.map(s => {
    const A = P.filter(l => l.source === s), w = A.filter(l => l.st === "won"), fr = A.filter(l => l.fr != null);
    return { s, n: A.length, c: A.filter(l => l.st !== "new").length, frm: fr.length ? Math.round(fr.reduce((x, l) => x + l.fr, 0) / fr.length) : null, qd: A.filter(l => l.quotes.length || l.st === "quoted").length, w: w.length, lost: A.filter(l => l.st === "lost").length, rev: w.reduce((x, l) => x + val(l), 0), open: A.filter(isOpen).length };
  }).sort((x, y) => y.n - x.n);
  const mx = Math.max(1, ...rows.map(r => r.n));
  const won = P.filter(l => l.st === "won");
  const mon = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(); const s = new Date(d.getFullYear(), d.getMonth() - i, 1), e = new Date(d.getFullYear(), d.getMonth() - i + 1, 0);
    const A = scope.filter(l => l.day >= ymd(s) && l.day <= ymd(e));
    mon.push([s.toLocaleDateString("en-IN", { month: "short" }), A.length, A.filter(l => l.st === "won").length]);
  }
  const mm = Math.max(1, ...mon.map(m => m[1]));
  const RB = [["Within 15 min", l => l.fr != null && l.fr <= 15], ["16 to 60 min", l => l.fr > 15 && l.fr <= 60], ["1 to 24 hours", l => l.fr > 60 && l.fr <= 1440], ["Over a day", l => l.fr > 1440], ["No reply logged", l => l.fr == null]]
    .map(([t, fn]) => { const A = P.filter(l => l.src === "enq" && fn(l)); return [t, A.length, A.filter(l => l.st === "won").length]; });
  const svcR = SERVICES.map(s => { const A = P.filter(l => l.svc === s), w = A.filter(l => l.st === "won"); return [s, A.length, w.length, w.reduce((x, l) => x + val(l), 0)]; }).filter(r => r[1]).sort((x, y) => y[1] - x[1]);
  const best = rows.filter(r => r.n >= 10).sort((x, y) => y.w / y.n - x.w / x.n)[0], worst = rows.filter(r => r.n >= 10).sort((x, y) => x.w / x.n - y.w / y.n)[0];
  return (
    <>
      <h2 className="lt-t">Sources<span>.</span></h2>
      <p className="lt-lead">Which channels bring leads that become clients. Counted for leads that came in during the period.</p>
      <PerSeg per={per} setPer={setPer} />
      <div className="lt-kp">
        <div><span>Leads</span><b>{P.length}</b></div>
        <div><span>Won</span><b>{won.length}</b><small>{pct(won.length, P.length)}% conversion</small></div>
        <div><span>Value won</span><b>{L(won.reduce((x, l) => x + val(l), 0))}</b></div>
        <div><span>Still open</span><b>{P.filter(isOpen).length}</b></div>
        <div><span>Lost</span><b>{P.filter(l => l.st === "lost").length}</b></div>
      </div>
      <section className="lt-card"><h4>By source</h4>
        <div className="lt-tw"><table>
          <thead><tr><th>Source</th><th style={{ minWidth: 150 }}>Leads</th><th className="r">Contacted</th><th className="r">Avg first reply</th><th className="r">Quoted</th><th className="r">Won</th><th className="r">Lost</th><th className="r">Conversion</th><th className="r">Value won</th></tr></thead>
          <tbody>{rows.map(r => (
            <tr key={r.s}>
              <td><b className="nmb">{r.s}</b>{r.open > 0 && <span className="lt-sub">{r.open} still open</span>}</td>
              <td><span style={{ display: "flex", alignItems: "center", gap: 8 }}><span className="lt-sbar" style={{ flex: 1 }}><i style={{ width: `${(r.n / mx) * 100}%` }} /></span><span className="num">{r.n}</span></span></td>
              <td className="r num">{pct(r.c, r.n)}%</td><td className="r num">{fmin(r.frm)}</td><td className="r num">{r.qd}</td><td className="r num">{r.w}</td><td className="r num">{r.lost}</td>
              <td className="r num"><b style={{ color: r.n && r.w / r.n >= 0.12 ? "var(--ok)" : r.n && r.w / r.n < 0.05 ? "var(--red)" : "var(--navy)" }}>{r.n ? ((r.w / r.n) * 100).toFixed(1) : 0}%</b></td>
              <td className="r num">{L(r.rev)}</td>
            </tr>
          ))}{!rows.length && <tr><td colSpan={9} className="lt-empty">No leads in this period.</td></tr>}</tbody>
        </table></div>
      </section>
      <div className="lt-grid2">
        <section className="lt-card"><h4>Leads and clients won by month <small>last 12 months</small></h4>
          <div style={{ padding: "14px 16px" }}>
            <svg viewBox="0 0 640 200" width="100%" role="img" aria-label="Leads and won by month">
              {mon.map((m, i) => { const x = 20 + i * 51, h = (m[1] / mm) * 150, hw = m[2] ? Math.max(2, (m[2] / mm) * 150) : 0; return (
                <g key={i}><rect x={x} y={170 - h} width="34" height={h} rx="4" fill="#C7D8FF"><title>{`${m[0]}: ${m[1]} leads, ${m[2]} won`}</title></rect><rect x={x + 8} y={170 - hw} width="18" height={hw} rx="3" fill="#059669" />
                  <text x={x + 17} y="188" fontSize="11" fill="#64748B" textAnchor="middle">{m[0]}</text>{m[1] > 0 && <text x={x + 17} y={165 - h} fontSize="10" fill="#334155" textAnchor="middle">{m[1]}</text>}</g>); })}
            </svg>
            <span className="lt-note"><span className="lt-key" style={{ background: "#C7D8FF" }} /> leads &nbsp; <span className="lt-key" style={{ background: "#059669" }} /> won</span>
          </div>
        </section>
        <section className="lt-card"><h4>What the numbers say</h4>
          {per === "month" && <div className="lt-ins"><i>!</i><span>Most of this month's leads are still open, so conversion looks low. Use Last 90 days to judge sources.</span></div>}
          {best && best.w > 0 && <div className="lt-ins"><i>1</i><span><b>{best.s}</b> converts best: {((best.w / best.n) * 100).toFixed(1)}% of its leads become clients.</span></div>}
          {worst && worst !== best && <div className="lt-ins"><i>2</i><span><b>{worst.s}</b> converts lowest ({((worst.w / worst.n) * 100).toFixed(1)}% of {worst.n} leads).</span></div>}
          <div className="lt-ins"><i>3</i><span>{RB[4][1]} of {P.filter(l => l.src === "enq").length} enquiries have no reply logged. Log calls and WhatsApps on the lead so reply time and conversion are measured.</span></div>
          {svcR[0] && <div className="lt-ins"><i>4</i><span>Most asked for: <b>{svcR[0][0]}</b>, {svcR[0][1]} leads and {svcR[0][2]} won.</span></div>}
        </section>
      </div>
      <div className="lt-grid2">
        <section className="lt-card"><h4>First reply time and conversion <small>website and CRM enquiries</small></h4>
          <div className="lt-tw"><table><thead><tr><th>First reply</th><th className="r">Leads</th><th className="r">Won</th><th className="r">Conversion</th></tr></thead>
            <tbody>{RB.map(r => <tr key={r[0]}><td>{r[0]}</td><td className="r num">{r[1]}</td><td className="r num">{r[2]}</td><td className="r num"><b>{pct(r[2], r[1])}%</b></td></tr>)}</tbody></table></div>
        </section>
        <section className="lt-card"><h4>By service</h4>
          <div className="lt-tw"><table><thead><tr><th>Service</th><th className="r">Leads</th><th className="r">Won</th><th className="r">Value won</th></tr></thead>
            <tbody>{svcR.map(r => <tr key={r[0]}><td>{r[0]}</td><td className="r num">{r[1]}</td><td className="r num">{r[2]}</td><td className="r num">{L(r[3])}</td></tr>)}</tbody></table></div>
        </section>
      </div>
    </>
  );
}

/* ───────── Team ───────── */
function Team({ rows, owners, ownC, per, setPer }) {
  const [a, b] = period(per);
  const C = owners.map(o => {
    const A = rows.filter(l => l.owner === o), P = A.filter(l => l.day >= a && l.day <= b), fr = P.filter(l => l.fr != null), w = A.filter(l => l.st === "won" && l.wonDate >= a && l.wonDate <= b);
    return { o, open: A.filter(isOpen).length, n: P.length, frm: fr.length ? Math.round(fr.reduce((x, l) => x + l.fr, 0) / fr.length) : null, nc: A.filter(l => l.st === "new").length, over: A.filter(l => isOpen(l) && l.nf && l.nf < TODAY()).length, nodate: A.filter(VIEWS.nodate[1]).length, q: A.filter(l => l.st === "quoted"), w: w.length, rev: w.reduce((x, l) => x + val(l), 0), cv: pct(P.filter(l => l.st === "won").length, P.length) };
  });
  const row = (t, k, fmt = x => x) => <tr key={t}><td>{t}</td>{C.map(c => <td key={c.o} className="r num"><b>{fmt(c[k])}</b></td>)}</tr>;
  return (
    <>
      <h2 className="lt-t">Team<span>.</span></h2>
      <p className="lt-lead">Who is carrying what, how fast each person replies and what converts.</p>
      <PerSeg per={per} setPer={setPer} />
      <section className="lt-card"><div className="lt-tw"><table>
        <thead><tr><th />{C.map(c => <th key={c.o} className="r"><span className="lt-av" style={{ background: ownC(c.o), marginRight: 6 }}>{c.o[0]}</span>{c.o}</th>)}</tr></thead>
        <tbody>
          {row("Open leads now", "open")}{row("New leads in period", "n")}{row("Average first reply", "frm", fmin)}{row("Not contacted yet", "nc")}{row("Follow-ups overdue", "over")}{row("Contacted, no follow-up date", "nodate")}
          <tr><td>Quotations waiting</td>{C.map(c => <td key={c.o} className="r num"><b>{c.q.length}</b><span className="lt-sub">{L(c.q.reduce((x, l) => x + val(l), 0))}</span></td>)}</tr>
          {row("Won in period", "w")}{row("Value won", "rev", L)}{row("Conversion of new leads", "cv", x => `${x}%`)}
        </tbody>
      </table></div></section>
      <p className="lt-note">Leads with no owner show as Unassigned. Assign them from All leads (select, then Assign to).</p>
    </>
  );
}

