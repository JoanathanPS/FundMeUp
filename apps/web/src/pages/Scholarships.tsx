import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { ScholarshipRow } from "../components/ScholarshipRow";

const FILTERS = [
  ["active", "Open"],
  ["completed", "Completed"],
  ["", "All"],
] as const;

export default function Scholarships() {
  const [status, setStatus] = useState<string>("active");
  const q = useQuery({ queryKey: ["scholarships", status], queryFn: () => api.scholarships(status ? { status } : {}) });
  return (
    <div className="wrap page">
      <header className="page-head">
        <h1 className="page-title">Students waiting on their next milestone</h1>
        <p className="muted">Every student here holds an on-chain enrolment credential. The bar shows money released (dark) and still held in escrow (light); the gaps mark where each milestone ends.</p>
      </header>
      <div className="row" style={{ marginBottom: 20 }}>
        <div className="segmented" role="group" aria-label="Filter">
          {FILTERS.map(([v, label]) => (
            <button key={v} aria-pressed={status === v} onClick={() => setStatus(v)}>{label}</button>
          ))}
        </div>
      </div>
      <div className="srows">
        {q.data?.map((s) => <ScholarshipRow key={s.id} s={s} />)}
        {q.data && !q.data.length && <p className="muted" style={{ padding: "24px 0" }}>No scholarships here yet. Students can open one from the student page.</p>}
        {!q.data && <div className="skeleton" style={{ height: 300, marginTop: 16 }} />}
      </div>
    </div>
  );
}
