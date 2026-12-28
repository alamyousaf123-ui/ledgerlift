import { useMemo, useRef, useState } from "react";

type Invoice = {
  id: string; client: string; email: string; number: string;
  amount: number; currency: "GBP" | "USD"; dueDate: string;
  status: "outstanding" | "paid";
};

const today = new Date();
const date = (days: number) => {
  const d = new Date(today); d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};
const demo: Invoice[] = [
  { id:"1", client:"Northstar Studio", email:"accounts@northstar.example", number:"INV-1048", amount:1250, currency:"GBP", dueDate:date(-18), status:"outstanding" },
  { id:"2", client:"Oak & Stone Ltd", email:"finance@oakstone.example", number:"INV-1052", amount:680, currency:"GBP", dueDate:date(-7), status:"outstanding" },
  { id:"3", client:"Brightway Creative", email:"billing@brightway.example", number:"INV-1055", amount:420, currency:"GBP", dueDate:date(3), status:"outstanding" },
  { id:"4", client:"Harbor View Co.", email:"ap@harborview.example", number:"INV-1041", amount:890, currency:"USD", dueDate:date(-2), status:"paid" },
];

const money = (amount:number, currency:"GBP"|"USD") => new Intl.NumberFormat(currency==="GBP"?"en-GB":"en-US",{style:"currency",currency,maximumFractionDigits:2}).format(amount);
const overdueDays = (due:string) => Math.max(0, Math.floor((new Date(today.toDateString()).getTime()-new Date(due+"T00:00:00").getTime())/86400000));

export default function App() {
  const [invoices,setInvoices] = useState<Invoice[]>(demo);
  const [filter,setFilter] = useState<"all"|"overdue"|"outstanding"|"paid">("all");
  const [activeNav,setActiveNav] = useState<"overview"|"invoices"|"overdue">("overview");
  const [showForm,setShowForm] = useState(false);
  const [notice,setNotice] = useState("Demo workspace — sample data only. Your information stays in this browser in this prototype.");
  const fileRef = useRef<HTMLInputElement>(null);
  const [form,setForm] = useState({client:"",email:"",number:"",amount:"",currency:"GBP" as "GBP"|"USD",dueDate:date(14)});

  const open = invoices.filter(i=>i.status==="outstanding");
  const overdue = open.filter(i=>overdueDays(i.dueDate)>0);
  const outstandingTotal = open.reduce((s,i)=>s+i.amount,0);
  const overdueTotal = overdue.reduce((s,i)=>s+i.amount,0);
  const shown = useMemo(()=>invoices.filter(i=>{
    if(filter==="paid") return i.status==="paid";
    if(filter==="outstanding") return i.status==="outstanding";
    if(filter==="overdue") return i.status==="outstanding" && overdueDays(i.dueDate)>0;
    return true;
  }),[invoices,filter]);

  function addInvoice(e:React.FormEvent) {
    e.preventDefault();
    const amount=Number(form.amount);
    if(!form.client.trim() || !form.number.trim() || !Number.isFinite(amount) || amount<=0) return;
    setInvoices(v=>[{...form,id:crypto.randomUUID(),amount,status:"outstanding"},...v]);
    setForm({client:"",email:"",number:"",amount:"",currency:"GBP",dueDate:date(14)});
    setShowForm(false); setNotice("Invoice added to this demo workspace.");
  }

  function reminder(i:Invoice) {
    const days=overdueDays(i.dueDate);
    const subject=encodeURIComponent(`Payment reminder: invoice ${i.number}`);
    const body=encodeURIComponent(`Hi ${i.client},\n\nI hope you're well. This is a friendly reminder that invoice ${i.number} for ${money(i.amount,i.currency)} was due on ${i.dueDate} and appears to remain unpaid.\n\nIf you've already made the payment, please disregard this message. Otherwise, could you let me know when we can expect it?\n\nThank you.\n`);
    setNotice(`Reminder prepared for ${i.client}. Review it in your email app before sending.`);
    window.location.href=`mailto:${encodeURIComponent(i.email)}?subject=${subject}&body=${body}`;
  }

  function importCsv(file?:File) {
    if(!file) return;
    const reader=new FileReader();
    reader.onload=()=>{
      const lines=String(reader.result||"").split(/\r?\n/).filter(Boolean);
      const rows: Invoice[] = lines.slice(1).flatMap((line): Invoice[]=>{
        const c=line.split(",").map(x=>x.trim().replace(/^"|"$/g,""));
        if(c.length<5) return [];
        const amount=Number(c[3]);
        if(!c[0] || !c[2] || !Number.isFinite(amount) || amount<=0) return [];
        const invoice: Invoice = {id:crypto.randomUUID(),client:c[0],email:c[1]||"",number:c[2],amount,currency:(c[4]?.toUpperCase()==="USD"?"USD":"GBP") as "GBP"|"USD",dueDate:c[5]||date(0),status:"outstanding"};
        return [invoice];
      });
      setInvoices(v=>[...rows,...v]); setNotice(`Imported ${rows.length} invoice(s). Check the details before using them.`);
    };
    reader.readAsText(file);
  }

  function exportCsv() {
    const header="Client,Email,Invoice,Amount,Currency,Due date,Status";
    const rows=invoices.map(i=>[i.client,i.email,i.number,i.amount,i.currency,i.dueDate,i.status].map(x=>`"${String(x).replace(/"/g,'""')}"`).join(","));
    const blob=new Blob([[header,...rows].join("\n")],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url; a.download="paychase-invoices.csv"; a.click(); URL.revokeObjectURL(url);
  }

  return <main className="shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark">P</span><span>paychase<span className="brand-dot">.</span></span></div>
      <div className="workspace-label">WORKSPACE</div>
      <button type="button" className={activeNav==="overview"?"nav-item active":"nav-item"} onClick={()=>{setActiveNav("overview");setFilter("all");window.scrollTo({top:0,behavior:"smooth"});}}>▦ <span>Overview</span></button>
      <button type="button" className={activeNav==="invoices"?"nav-item active":"nav-item"} onClick={()=>{setActiveNav("invoices");setFilter("all");document.querySelector(".content-card")?.scrollIntoView({behavior:"smooth",block:"start"});}}>▤ <span>Invoices</span></button>
      <button type="button" className={activeNav==="overdue"?"nav-item active":"nav-item"} onClick={()=>{setActiveNav("overdue");setFilter("overdue");document.querySelector(".content-card")?.scrollIntoView({behavior:"smooth",block:"start"});}}>◷ <span>Overdue</span></button>
      <div className="sidebar-bottom"><div className="avatar">D</div><div><b>Demo workspace</b><small>Starter preview</small></div></div>
    </aside>
    <section className="main">
      <header className="topbar"><div><span className="eyebrow">YOUR CASHFLOW, CLEARER</span><h1>Good morning<span className="green">.</span></h1><p className="subhead">Here's what needs your attention today.</p></div><div className="top-actions"><span className="demo-pill">DEMO</span><button className="primary" onClick={()=>setShowForm(true)}>＋ Add invoice</button></div></header>
      <div className="notice"><span>ⓘ</span>{notice}</div>
      <section className="stats">
        <article className="stat-card"><div className="stat-label">TOTAL OUTSTANDING <span>↗</span></div><strong>{money(outstandingTotal,"GBP")}</strong><small>Across {open.length} unpaid invoices · GBP equivalent view</small></article>
        <article className="stat-card overdue-card"><div className="stat-label">OVERDUE <span>!</span></div><strong>{money(overdueTotal,"GBP")}</strong><small>{overdue.length} invoice{overdue.length===1?"":"s"} need a follow-up</small></article>
        <article className="stat-card"><div className="stat-label">PAID IN THIS LIST <span>✓</span></div><strong>{invoices.filter(i=>i.status==="paid").length}</strong><small>Marked as paid in this workspace</small></article>
      </section>
      <section className="content-card">
        <div className="section-head"><div><h2>Invoice follow-ups</h2><p>Know who's paid, who's late and what to do next.</p></div><div className="tools"><button className="secondary" onClick={()=>fileRef.current?.click()}>↑ Import CSV</button><input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={e=>{importCsv(e.target.files?.[0]);e.currentTarget.value="";}}/><button className="secondary" onClick={exportCsv}>↓ Export</button></div></div>
        <div className="filters">{(["all","overdue","outstanding","paid"] as const).map(f=><button key={f} className={filter===f?"filter active-filter":"filter"} onClick={()=>setFilter(f)}>{f==="all"?"All invoices":f==="overdue"?"Overdue":f==="outstanding"?"Outstanding":"Paid"}</button>)}</div>
        <div className="table-wrap"><table><thead><tr><th>CUSTOMER</th><th>INVOICE</th><th>AMOUNT</th><th>DUE DATE</th><th>STATUS</th><th></th></tr></thead><tbody>
          {shown.map(i=>{const late=i.status==="outstanding"&&overdueDays(i.dueDate)>0;return <tr key={i.id}><td><b>{i.client}</b><small>{i.email||"No email provided"}</small></td><td>{i.number}</td><td className="amount">{money(i.amount,i.currency)}</td><td>{new Date(i.dueDate+"T00:00:00").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"})}</td><td><span className={i.status==="paid"?"status paid":late?"status late":"status due"}>{i.status==="paid"?"Paid":late?`${overdueDays(i.dueDate)} days late`:"Due soon"}</span></td><td className="row-actions">{i.status==="paid"?<span className="muted">—</span>:<><button className="text-action" onClick={()=>reminder(i)}>Prepare reminder</button><button className="icon-action" title="Mark paid" onClick={()=>{setInvoices(v=>v.map(x=>x.id===i.id?{...x,status:"paid"}:x));setNotice(`${i.number} marked as paid in this demo.`);}}>✓</button></>}</td></tr>})}
          {shown.length===0&&<tr><td colSpan={6} className="empty">No invoices in this view.</td></tr>}
        </tbody></table></div>
        <div className="table-foot">Showing {shown.length} of {invoices.length} invoices <span>Reminders are always reviewed before sending.</span></div>
      </section>
      <footer>PayChase is a product preview. Sample records are fictional. <span>Made for small businesses that deserve to get paid.</span></footer>
    </section>
    {showForm&&<div className="modal-backdrop" onClick={()=>setShowForm(false)}><form className="modal" onSubmit={addInvoice} onClick={e=>e.stopPropagation()}><button type="button" className="close" onClick={()=>setShowForm(false)}>×</button><span className="eyebrow">NEW RECORD</span><h2>Add an invoice</h2><p>Keep track of an amount a customer owes you.</p><label>Customer or business<input required value={form.client} onChange={e=>setForm({...form,client:e.target.value})} placeholder="e.g. Acme Studio"/></label><label>Customer email<input type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="accounts@example.com"/></label><div className="form-grid"><label>Invoice number<input required value={form.number} onChange={e=>setForm({...form,number:e.target.value})} placeholder="INV-1001"/></label><label>Amount<input required type="number" min="0.01" step="0.01" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} placeholder="250.00"/></label></div><div className="form-grid"><label>Currency<select value={form.currency} onChange={e=>setForm({...form,currency:e.target.value as "GBP"|"USD"})}><option value="GBP">GBP (£)</option><option value="USD">USD ($)</option></select></label><label>Due date<input required type="date" value={form.dueDate} onChange={e=>setForm({...form,dueDate:e.target.value})}/></label></div><button className="primary full" type="submit">Add to invoice list</button><small className="form-note">Prototype only. Records stay in this browser and are not backed up.</small></form></div>}
  </main>;
}