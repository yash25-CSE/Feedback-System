import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import Insights from './Insights.jsx';

const options = {
  department: ['Engineering','Human Resources','Finance','IT','Operations','Administration','Other'],
  foodQuality: ['Excellent','Good','Average','Poor'],
  mealType: ['Breakfast','Lunch','Evening Snacks','Dinner','Other'],
  rating: ['1','2','3','4','5']
};
const labels = { department: 'All departments', foodQuality: 'All food quality', mealType: 'All meals', rating: 'All ratings' };
const statuses = ['Pending','Under Review','Resolved'];
const categories = ['Food Quality','Food Taste','Food Temperature','Hygiene','Cleanliness','Staff Behaviour','Food Quantity','Menu Variety','Other'];

const Chart = ({ title, data, value, line }) => {
  const Root = line ? LineChart : BarChart;
  return <section className="panel"><h2>{title}</h2>
    <ResponsiveContainer width="100%" height={220}>
      <Root data={data}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="_id"/><YAxis width={30} allowDecimals={line} domain={line ? [1,5] : [0,'auto']}/><Tooltip/>
        {line ? <Line dataKey={value} stroke="#188038" name="Average rating"/> : <Bar dataKey={value} fill="#1a73e8" name="Responses"/>}
      </Root>
    </ResponsiveContainer>
  </section>;
};

export default function Admin() {
  const [signedIn, setSignedIn] = useState(true);
  const [query, setQuery] = useState({ page: 1 });
  const [summary, setSummary] = useState(null);
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [sheetMsg, setSheetMsg] = useState('');

  const fail = e => e.response?.status === 401 ? setSignedIn(false) : setError(e.response?.data?.message || 'Could not reach the server.');

  const load = useCallback(async signal => {
    try {
      const [s, l] = await Promise.all([
        axios.get('/api/admin/summary', { params: query, signal }),
        axios.get('/api/admin/feedback', { params: query, signal })
      ]);
      setSummary(s.data); setList(l.data); setError(''); setSignedIn(true);
    } catch (e) { if (!axios.isCancel(e)) fail(e); }
  }, [query]);

  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);

  async function login(e) {
    e.preventDefault();
    try {
      await axios.post('/api/admin/login', Object.fromEntries(new FormData(e.target)));
      setError(''); setSignedIn(true); load();
    } catch (err) { setError(err.response?.data?.message || 'Could not sign in.'); }
  }
  async function logout() {
    await axios.post('/api/admin/logout').catch(() => {});
    setSignedIn(false); setSummary(null); setList(null); setError('');
  }
  const update = (id, change) => axios.patch(`/api/admin/feedback/${id}`, change).then(() => load()).catch(fail);
  const filter = (k, v) => setQuery(q => ({ ...q, [k]: v, page: 1 }));
  async function uploadSheet(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const data = new FormData();
    data.append('file', file);
    setSheetMsg('Uploading…');
    try {
      const r = (await axios.post('/api/admin/employees/upload', data, { timeout: 90000 })).data;
      setSheetMsg(`Done: ${r.added} added, ${r.updated} updated, ${r.unchanged} unchanged, ${r.skipped} skipped. Employees in list: ${r.total}.`);
    } catch (err) { err.response?.status === 401 ? fail(err) : setSheetMsg(err.response?.data?.message || 'Upload failed. Try again.'); }
  }

  if (!signedIn) return <form onSubmit={login}>
    <h1>Canteen Administration</h1>
    <label>Email<input name="email" type="email" required autoComplete="username"/></label>
    <label>Password<input name="password" type="password" required autoComplete="current-password"/></label>
    {error && <p className="error" role="alert">{error}</p>}
    <button className="btn">Secure Login</button>
  </form>;
  if (!summary || !list) return <p>{error || 'Loading dashboard…'}</p>;

  const percent = q => summary.total ? Math.round((summary.quality.find(x => x._id === q)?.count || 0) * 100 / summary.total) : 0;
  const cards = [
    ['Total feedback', summary.total],
    ['Average rating', summary.total ? summary.rating.toFixed(1) : 'No data'],
    ['Excellent food', `${percent('Excellent')}%`],
    ['Poor food', `${percent('Poor')}%`],
    ['Last 7 days (all data)', `${summary.thisWeek} (previous ${summary.lastWeek})`]
  ];

  return <div className="admin">
    <div className="bar"><h1>Dashboard</h1><button onClick={logout}>Log out</button></div>
    <div className="filters">
      <input aria-label="Search" placeholder="Search name or punching no." onChange={e => filter('search', e.target.value)}/>
      {Object.entries(options).map(([k, list]) => <select key={k} aria-label={labels[k]} value={query[k] || ''} onChange={e => filter(k, e.target.value)}><option value="">{labels[k]}</option>{list.map(o => <option key={o}>{o}</option>)}</select>)}
      <label>From<input type="date" onChange={e => filter('from', e.target.value)}/></label>
      <label>To<input type="date" onChange={e => filter('to', e.target.value)}/></label>
      <select aria-label="Sort" onChange={e => filter('sort', e.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="stats">{cards.map(([k, v]) => <div key={k}><span>{k}</span><strong>{v}</strong></div>)}</div>
    {summary.total > 0 && <>
      <Chart title="Daily average rating" data={summary.daily} value="rating" line/>
      <Chart title="Daily feedback volume" data={summary.daily} value="count"/>
      <Chart title="Food quality" data={summary.quality} value="count"/>
      <Chart title="Responses by department" data={summary.departments} value="count"/>
    </>}
    <section className="panel">
      <h2>Employee list</h2>
      <p>Upload an Excel (.xlsx) sheet with Punching Number in column A and Name in column B. New numbers are added, changed names are replaced, and identical rows are ignored.</p>
      <input type="file" accept=".xlsx" onChange={uploadSheet}/>
      {sheetMsg && <p role="status">{sheetMsg}</p>}
    </section>
    <Insights query={query}/>
    <h2>Feedback ({list.total})</h2>
    {!list.total && <p>No feedback matches these filters.</p>}
    {list.items.map(f => <article className="panel" key={f._id}>
      <strong>{f.anonymous ? 'Anonymous' : `${f.employeeName} (${f.punchingNumber})`}</strong>
      <p>{f.department}, {f.mealType}, {f.overallRating}/5, food {f.foodQuality}<br/>{new Date(f.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</p>
      {f.suggestions && <p>{f.suggestions}</p>}
      {f.uploadedPhoto && <a href={`/api/admin/photo/${f.uploadedPhoto}`} target="_blank" rel="noreferrer">View photo</a>}
      <div className="filters">
        <select aria-label="Category" value={f.complaintCategory || ''} onChange={e => update(f._id, { category: e.target.value })}><option value="" disabled>Set category</option>{categories.map(c => <option key={c}>{c}</option>)}</select>
        <select aria-label="Status" value={f.complaintStatus} onChange={e => update(f._id, { status: e.target.value })}>{statuses.map(s => <option key={s}>{s}</option>)}</select>
      </div>
    </article>)}
    <div className="bar">
      <button disabled={query.page <= 1} onClick={() => setQuery(q => ({ ...q, page: q.page - 1 }))}>Previous</button>
      <span>Page {query.page} of {list.pages}</span>
      <button disabled={query.page >= list.pages} onClick={() => setQuery(q => ({ ...q, page: q.page + 1 }))}>Next</button>
    </div>
  </div>;
}
