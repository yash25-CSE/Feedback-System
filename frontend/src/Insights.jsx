import { useEffect, useState } from 'react';
import axios from 'axios';

export default function Insights({ query }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const load = () => axios.get('/api/admin/recommendations').then(r => { setItems(r.data); setError(''); }).catch(() => setError('Could not load recommendations.'));
  useEffect(() => { load(); }, [query]);
  const save = (key, change) => axios.patch(`/api/admin/recommendations/${encodeURIComponent(key)}/status`, change).then(load).catch(() => setError('Could not save the change.'));
  const params = new URLSearchParams(Object.entries(query).filter(([k, v]) => v && k !== 'page'));

  return <>
    <a className="btn" href={`/api/admin/reports/excel?${params}`}>Download Excel Report</a>
    <h2>Recommended Actions for Better Canteen Experience</h2>
    <p>Patterns detected from recent feedback, not verified causes. Dashboard filters do not apply here.</p>
    {error && <p className="error" role="alert">{error}</p>}
    {items?.length === 0 && <p>No pattern has enough responses yet.</p>}
    {items?.map(r => <article className="panel" key={r.key}>
      <strong>{r.issue}</strong>
      <p>{r.priority} priority. {r.evidence} Related responses: {r.count}.</p>
      <p>{r.action}</p>
      <p>Review by {new Date(r.reviewDate).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</p>
      <div className="filters">
        <select aria-label="Status" value={r.status} onChange={e => save(r.key, { status: e.target.value })}>{['Pending','In Progress','Completed'].map(s => <option key={s}>{s}</option>)}</select>
        <select aria-label="Team" value={r.team} onChange={e => save(r.key, { team: e.target.value })}>{['Kitchen Team','Housekeeping','Canteen Management','Administration'].map(s => <option key={s}>{s}</option>)}</select>
        <input aria-label="Internal notes" placeholder="Internal notes" defaultValue={r.notes} onBlur={e => e.target.value !== r.notes && save(r.key, { notes: e.target.value })}/>
      </div>
    </article>)}
  </>;
}
