import React, { useState } from "react";

export default function ChatInput({ onSubmit }) {
  const [q, setQ] = useState("");
  return (
    <div className="flex gap-2">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask the assistant..." className="flex-1 p-2 rounded-lg border" />
      <button onClick={() => { if (!q.trim()) return; onSubmit(q); setQ(""); }} className="px-3 py-2 rounded-xl bg-slate-900 text-white">Send</button>
    </div>
  );
}