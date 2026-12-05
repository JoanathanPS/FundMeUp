import { Link } from "react-router-dom";
export default function NotFound() {
  return (
    <div className="wrap page" style={{ minHeight: "50vh" }}>
      <h1 className="page-title">This page isn't in the ledger.</h1>
      <p className="muted" style={{ marginTop: 16 }}>The link may be old. <Link to="/scholarships">See open scholarships</Link> instead.</p>
    </div>
  );
}
