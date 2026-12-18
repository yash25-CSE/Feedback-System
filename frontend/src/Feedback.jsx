import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { Star, Camera, CheckCircle2 } from 'lucide-react';

const departments = ['Engineering','Human Resources','Finance','IT','Operations','Administration','Other'];
const meals = ['Breakfast','Lunch','Evening Snacks','Dinner','Other'];
const quality = { Excellent: '😋', Good: '🙂', Average: '😐', Poor: '🙁' };
const ratings = ['', 'Very Poor', 'Poor', 'Average', 'Good', 'Excellent'];
const blank = { punchingNumber: '', employeeName: '', department: '', anonymous: false, overallRating: 0, foodQuality: '', mealType: '', suggestions: '' };

export default function Feedback() {
  const [form, setForm] = useState(blank);
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const key = useRef(crypto.randomUUID());
  const [lookup, setLookup] = useState(''); // '', checking, ok, bad, error
  const set = (name, value) => setForm(f => ({ ...f, [name]: value }));
  const field = name => ({ value: form[name], required: true, onChange: e => set(name, e.target.value) });

  // Type the punching number in any letter case; the name fills in by itself
  useEffect(() => {
    const n = form.punchingNumber.trim().toUpperCase();
    set('employeeName', '');
    if (n.length < 8) return setLookup('');
    if (!/^AF\d{6}$/.test(n)) return setLookup('bad');
    setLookup('checking');
    const c = new AbortController();
    const t = setTimeout(() => axios.get(`/api/employee/${n}`, { signal: c.signal })
      .then(r => { set('employeeName', r.data.name); setLookup('ok'); })
      .catch(e => { if (!axios.isCancel(e)) setLookup(e.response?.status === 404 ? 'bad' : 'error'); }), 300);
    return () => { clearTimeout(t); c.abort(); };
  }, [form.punchingNumber]);

  useEffect(() => {
    if (!photo) return setPreview('');
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function pick(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg','image/png','image/webp'].includes(file.type)) return setError('Use a JPG, PNG or WEBP image.');
    if (file.size > 5 * 1024 * 1024) return setError('Photo must be 5 MB or smaller.');
    setError(''); setPhoto(file);
  }

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    if (!form.anonymous && lookup !== 'ok') return setError('Enter a valid punching number to continue.');
    if (!form.overallRating) return setError('Choose a star rating.');
    const data = new FormData();
    Object.entries(form).forEach(([k, v]) => {
      if (!(form.anonymous && ['punchingNumber','employeeName'].includes(k))) data.append(k, v);
    });
    data.append('idempotencyKey', key.current);
    if (photo) data.append('photo', photo);
    setBusy(true); setError('');
    try {
      await axios.post('/api/feedback', data, { timeout: 90000 });
      setDone(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not reach the server. Your answers are still here, so try again.');
    } finally { setBusy(false); }
  }

  return <form onSubmit={submit}>
    <h1>Share Your Canteen Experience</h1>
    <p>Your feedback matters! Help us serve you better.</p>

    <label className="check"><input type="checkbox" checked={form.anonymous} onChange={e => set('anonymous', e.target.checked)}/> Send anonymously</label>
    {form.anonymous
      ? <p className="note">Your name and punching number are not sent, so this feedback can’t be linked back to you. Your department is still recorded, and anything visible in your text or photo can be seen.</p>
      : <>
        <label>Punching Number<input {...field('punchingNumber')} minLength="2" autoCapitalize="characters" placeholder="Example: AF350032" style={lookup === 'bad' ? { borderColor: '#c5221f' } : undefined}/></label>
        {lookup === 'bad' && <p className="error" role="alert">Your punching number is not valid.</p>}
        {lookup === 'error' && <p className="error" role="alert">Could not check the number. Please try again.</p>}
        <label>Employee Name<input value={form.employeeName} readOnly placeholder={lookup === 'checking' ? 'Checking…' : 'Appears automatically'}/></label>
      </>}
    <label>Department<select {...field('department')}><option value="">Select department</option>{departments.map(d => <option key={d}>{d}</option>)}</select></label>

    <fieldset><legend>How would you rate your overall canteen experience?</legend>
      <div className="stars">{[1,2,3,4,5].map(n =>
        <button type="button" key={n} aria-label={`${n} stars`} aria-pressed={form.overallRating === n} className={n <= form.overallRating ? 'on' : ''} onClick={() => set('overallRating', n)}><Star size={34}/></button>)}
      </div>
      <span aria-live="polite">{ratings[form.overallRating]}</span>
    </fieldset>

    <fieldset><legend>How was the food quality today?</legend>
      <div className="cards">{Object.entries(quality).map(([q, icon]) =>
        <label key={q}><input type="radio" name="quality" required checked={form.foodQuality === q} onChange={() => set('foodQuality', q)}/><span>{icon}<br/>{q}</span></label>)}
      </div>
    </fieldset>

    <label>Meal Type<select {...field('mealType')}><option value="">Select meal</option>{meals.map(m => <option key={m}>{m}</option>)}</select></label>
    <label>Your Suggestions &amp; Opinions<textarea rows="5" maxLength="2000" value={form.suggestions} onChange={e => set('suggestions', e.target.value)} placeholder="Share your suggestions, opinions, or complaints here. We would love to hear from you..."/></label>

    <label className="upload"><Camera/> {photo ? 'Change photo' : 'Attach a Photo (Optional)'}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={pick}/></label>
    {preview && <figure><img src={preview} alt="Selected upload"/><figcaption>{photo.name} <button type="button" onClick={() => setPhoto(null)}>Remove</button></figcaption></figure>}

    {error && <p className="error" role="alert">{error}</p>}
    <button className="btn" disabled={busy}>{busy ? 'Submitting…' : 'Submit Feedback'}</button>

    {done && <div className="overlay"><div className="modal" role="dialog" aria-modal="true" aria-labelledby="thanks">
      <CheckCircle2 size={72}/>
      <h2 id="thanks">Thank You for Your Feedback!</h2>
      <p>Your feedback has been received. We truly appreciate you taking the time to share your experience. Your suggestions and opinions are valuable to us, and we will work towards making your canteen experience better.</p>
      <p>Thank you for helping us improve!</p>
      <Link className="btn" to="/" autoFocus>Back to Home</Link>
    </div></div>}
  </form>;
}
