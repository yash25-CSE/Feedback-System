import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import { MessageSquare } from 'lucide-react';
import Feedback from './Feedback.jsx';
import Admin from './Admin.jsx';
import './styles.css';

function Home() {
  return <>
    <section className="hero">
      <div>
        <h1>Your Feedback Makes Every Meal Better!</h1>
        <p>We believe good food and a comfortable dining experience make every workday better. Share your thoughts with us and help us improve our canteen services.</p>
        <Link className="btn" to="/feedback"><MessageSquare size={20}/> Give Your Feedback</Link>
      </div>
      <div className="tray" role="img" aria-label="A canteen lunch tray"><span>🍛</span><span>🥗</span><span>🫓</span><span>🍮</span></div>
    </section>
    <section className="about">
      <h2>About Our Canteen</h2>
      <p>Our company canteen is a place where employees come together to enjoy fresh meals and take a break from their busy schedules. We continuously strive to maintain food quality, hygiene, and employee satisfaction. Your feedback helps us understand what we are doing well and where we can improve.</p>
      <ul><li>🥬 Fresh &amp; Quality Food</li><li>🧼 Clean &amp; Hygienic Environment</li><li>🍽️ Better Dining Experience</li></ul>
    </section>
  </>;
}

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
       <header><Link to="/"><img className="logo" src="/logo.svg" alt="Yash Group of Industries logo"/><span><strong>Yash Group of Industries</strong><small>Employee Canteen Feedback Portal</small></span></Link></header>
    <main><Routes><Route path="/feedback" element={<Feedback/>}/><Route path="/admin" element={<Admin/>}/><Route path="*" element={<Home/>}/></Routes></main>
        <footer>© 2026 Yash Group of Industries and <a href="https://portfolio-self-five-encod0w1lx.vercel.app/" target="_blank" rel="noreferrer">YIS</a>. All rights reserved.</footer>
  </BrowserRouter>
);
