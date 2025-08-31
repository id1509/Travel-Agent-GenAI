import React, { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { CalendarDays, MapPin, Clock, Plus, Trash2, Wand2, Info, Plane } from "lucide-react";
import ChatInput from "./Chat";
import { genaiParse, genaiExplain, genaiReflow, genaiChat, genaiRag } from "./api";

const HOUR = 60;
const fmtMin = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
const parseTime = (hhmm) => {
  const [h, mm] = hhmm.split(":").map(Number);
  return h * 60 + mm;
};
const etaMins = (a, b) => {
  const dx = a.lat - b.lat; const dy = a.lng - b.lng; const d = Math.sqrt(dx*dx + dy*dy);
  return Math.round(12 + d * 110);
};

const DEFAULT_CATALOG = [
  { id: "moma", name: "Museum of Modern Art", coords: { lat: 40.7614, lng: -73.9776 }, duration: 120, cost: 25, tags: ["art","indoor","top"], hours:{open:"10:00", close:"18:00"} },
  { id: "central-park", name: "Central Park Walk", coords:{lat:40.7829,lng:-73.9654}, duration:90, cost:0, tags:["outdoor","nature"], hours:{open:"06:00",close:"20:00"} },
  { id: "times-square", name:"Times Square", coords:{lat:40.758,lng:-73.9855}, duration:45, cost:0, tags:["landmark","nightlife"], hours:{open:"00:00",close:"23:59"} },
  { id: "chelsea-market", name:"Chelsea Market", coords:{lat:40.7423,lng:-74.006}, duration:60, cost:20, tags:["food"], hours:{open:"11:00",close:"21:00"} },
];

function buildPlan({ catalog, base, preferences }) {
  const dayStart = parseTime(preferences.dayStart);
  const dayEnd = parseTime(preferences.dayEnd);
  const windowMins = dayEnd - dayStart;
  const maxDaily = preferences.pace === "chill" ? Math.floor(windowMins*0.6) : preferences.pace === "aggressive" ? Math.floor(windowMins*0.9) : Math.floor(windowMins*0.75);
  const score = (poi) => (poi.tags.includes("top") ? 10 : 0) + (poi.cost===0 ? 2:0) + (poi.tags.includes("food") ? 1:0);
  const pool = [...catalog].filter(p=> !preferences.exclude.has(p.id)).sort((a,b)=>score(b)-score(a));
  const days = Array.from({length:preferences.days}, ()=>({items:[], used:0}));
  for (let d=0; d<days.length; d++){
    let t = dayStart; let last = base;
    for (const poi of pool){
      if (days[d].items.find(x=>x.id===poi.id)) continue;
      const open = parseTime(poi.hours.open);
      const close = parseTime(poi.hours.close);
      const travel = etaMins(last, poi.coords);
      let start = Math.max(t + travel, Math.max(open, dayStart));
      const end = start + poi.duration;
      if (end <= Math.min(close, dayEnd) && days[d].used + (end - t) <= maxDaily) {
        days[d].items.push({ id: poi.id, name: poi.name, start, end, duration: poi.duration, travel, cost: poi.cost, tags: poi.tags });
        days[d].used += end - t;
        t = end;
        last = poi.coords;
      }
    }
  }
  return days;
}

export default function Planner(){
  const [catalog, setCatalog] = useState(DEFAULT_CATALOG);
  const [city, setCity] = useState("New York City");
  const [start, setStart] = useState(new Date().toISOString().slice(0,10));
  const [days, setDays] = useState(3);
  const [dayStart, setDayStart] = useState("09:00");
  const [dayEnd, setDayEnd] = useState("18:00");
  const [pace, setPace] = useState("balanced");
  const [exclude, setExclude] = useState(new Set());
  const base = {lat: 40.7580, lng:-73.9855};
  const plan = useMemo(()=> buildPlan({catalog, base, preferences:{dayStart, dayEnd, days, pace, exclude}}), [catalog, base, dayStart, dayEnd, days, pace, exclude]);
  const [nlInput, setNlInput] = useState("");
  const [explain, setExplain] = useState("");
  const [chatHistory, setChatHistory] = useState([]);
  const [ragRaw, setRagRaw] = useState([]);

  const totalCost = plan.reduce((s,d)=> s + d.items.reduce((a,i)=>a+i.cost,0),0);

  async function handleParse(){
    if (!nlInput.trim()) return;
    try {
      const res = await genaiParse(nlInput);
      if (res.city) setCity(res.city);
      if (res.days) setDays(res.days);
      if (res.budget) {} 
      if (res.tags && res.tags.length){
        setCatalog(prev => [...prev].sort((a,b)=> b.tags.filter(t=>res.tags.includes(t)).length - a.tags.filter(t=>res.tags.includes(t)).length));
      }
    } catch(err){
      console.error(err);
    }
  }

  async function handleExplain(){
    try{
      const res = await genaiExplain(plan);
      setExplain(res.explanation || "(no explanation)");
    }catch(e){ console.error(e); }
  }

  async function handleReflowSimulate(){
    const evt = { type:"closure", id: catalog[0]?.id, reason: "closed today" };
    try {
      const res = await genaiReflow(evt, plan, catalog);
      alert(res.summary || "No summary");
      if (res.changes && res.changes.length){
        const ch = res.changes[0];
        if (ch.addId && ch.removeId !== ch.addId){
          console.log("Change:", ch);
        }
      }
    } catch(e){ console.error(e); }
  }

  async function handleChat(q){
    try {
      const res = await genaiChat(q, plan, catalog);
      setChatHistory(h => [...h, {role:"user", text: q}, {role:"assistant", text: res.reply}]);
    } catch(e){ console.error(e); }
  }

  async function handleRag(){
    const raw = [
      { name:"Jazz Fest", start:"18:00", end:"22:00", cost:30, tags:["music","outdoor"], duration:180 },
      { name:"Holiday Market", start:"10:00", end:"20:00", cost:0, tags:["market","food"], duration:90 }
    ];
    try {
      const res = await genaiRag(raw);
      if (res.pois) setCatalog(c => [...res.pois, ...c]);
      setRagRaw(raw);
    } catch(e){ console.error(e); }
  }

  function toggleExclude(id){
    setExclude(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function addCustom(){
    const name = prompt("Name?");
    if (!name) return;
    const id = name.toLowerCase().replace(/\s+/g,"-") + "-" + Date.now();
    const poi = { id, name, coords:{lat:40.75,lng:-73.98}, duration:60, cost:0, tags:["custom"], hours:{open:"09:00", close:"18:00"} };
    setCatalog(c => [...c, poi]);
  }

  function exportJson(){
    const payload = { city, start, days, dayStart, dayEnd, pace, plan };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], {type:"application/json"}));
    const a = document.createElement("a"); a.href = url; a.download = `itinerary-${city.replace(/\s+/g,"-")}.json`; a.click();
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 p-6">
      <div className="max-w-5xl mx-auto">
        <header className="flex items-center gap-3 mb-6">
          <Plane className="w-7 h-7"/>
          <h1 className="text-2xl font-bold">Itinerary Planner — GenAI demo</h1>
        </header>

        <div className="grid md:grid-cols-3 gap-4 mb-6">
          <div className="p-4 bg-white rounded-lg shadow col-span-2">
            <div className="text-sm font-semibold mb-2 flex items-center gap-2"><MessageSquareIcon/> Natural language request</div>
            <textarea value={nlInput} onChange={e=>setNlInput(e.target.value)} className="w-full p-2 rounded border h-24" placeholder='e.g. "4 days in Paris, history & food, budget 400"'/>
            <div className="mt-2 flex gap-2">
              <button onClick={handleParse} className="px-3 py-2 rounded bg-indigo-600 text-white">Parse & Apply</button>
              <button onClick={handleRag} className="px-3 py-2 rounded border">RAG enrich</button>
              <button onClick={addCustom} className="px-3 py-2 rounded bg-slate-900 text-white">Add custom</button>
            </div>
          </div>
          <div className="p-4 bg-white rounded-lg shadow">
            <div className="font-semibold mb-2">Plan summary</div>
            <div className="text-sm">Days: <b>{days}</b></div>
            <div className="text-sm">Cost (est): <b>{totalCost}</b></div>
            <div className="mt-3 flex gap-2">
              <button onClick={handleExplain} className="px-3 py-2 rounded bg-amber-500 text-white">Explain</button>
              <button onClick={handleReflowSimulate} className="px-3 py-2 rounded border">Simulate Reflow</button>
              <button onClick={exportJson} className="px-3 py-2 rounded border">Export JSON</button>
            </div>
            <div className="mt-3 text-xs text-slate-500 overflow-auto h-24">{explain || <span className="text-slate-400">(No explanation yet)</span>}</div>
          </div>
        </div>

        <section className="space-y-4">
          {plan.map((day, di) => (
            <motion.div key={di} initial={{opacity:0,y:6}} animate={{opacity:1,y:0}} className="bg-white p-4 rounded-lg shadow">
              <div className="flex justify-between items-center">
                <div className="font-semibold">Day {di+1} — {city}</div>
                <div className="text-sm text-slate-500">Used {Math.round((100*day.used)/( (parseTime(dayEnd)-parseTime(dayStart)) ))}%</div>
              </div>
              <div className="mt-3 grid md:grid-cols-2 gap-3">
                {day.items.length===0 && <div className="text-slate-500">No items fit today.</div>}
                {day.items.map(it => (
                  <div key={it.id} className="p-3 border rounded">
                    <div className="flex justify-between items-center">
                      <div className="font-medium">{it.name}</div>
                      <button className="p-1 rounded hover:bg-slate-100" onClick={()=> setCatalog(prev=> prev.filter(p=>p.id!==it.id))}><Trash2/></button>
                    </div>
                    <div className="text-xs text-slate-600 mt-2">{fmtMin(it.start)} — {fmtMin(it.end)} • {it.duration}m</div>
                    <div className="mt-2 flex gap-1">{it.tags.map(t=><span key={t} className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100">{t}</span>)}</div>
                  </div>
                ))}
              </div>
            </motion.div>
          ))}
        </section>

        <section className="mt-6 grid md:grid-cols-3 gap-4">
          <div className="p-4 bg-white rounded-lg shadow col-span-2">
            <div className="font-semibold mb-2">Chat assistant</div>
            <div className="h-36 overflow-auto p-2 bg-slate-50 rounded mb-2">
              {chatHistory.length===0 && <div className="text-slate-400">Ask about the plan, e.g. "2 hours tonight near Times Square — suggestions?"</div>}
              {chatHistory.map((m,i)=> <div key={i} className={`mb-2 ${m.role==="assistant"?"text-slate-800":"text-slate-600"}`}><b>{m.role==="assistant"?"AI":"You"}:</b> {m.text}</div>)}
            </div>
            <ChatInput onSubmit={handleChat}/>
          </div>
          <div className="p-4 bg-white rounded-lg shadow">
            <div className="font-semibold mb-2">RAG feed</div>
            <div className="text-sm">Raw events added: {ragRaw.length}</div>
            <div className="mt-3">
              <button onClick={() => { setRagRaw([]); setCatalog(DEFAULT_CATALOG); }} className="px-3 py-2 rounded border">Reset feed</button>
            </div>
          </div>
        </section>

      </div>
    </div>
  );
}

function MessageSquareIcon(){ return <span className="inline-block w-4 h-4 bg-slate-300 rounded-sm mr-2" /> }