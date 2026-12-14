import { useEffect, useState } from 'react';
import photo from '../assets/img/welcome-photo.jpg';
import { WELCOME_SHOWN_KEY } from '../lib/modules.js';
import '../styles/overlay.css';

const FADE_MS = 2000;
const HOLD_MS = 1500;

export default function WelcomeScreen({ name, onDone }) {
  const [boxVisible, setBoxVisible] = useState(false);
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    sessionStorage.setItem(WELCOME_SHOWN_KEY, '1');
    const t0 = setTimeout(() => setBoxVisible(true), 30);
    const t1 = setTimeout(() => setFadingOut(true), FADE_MS + HOLD_MS);
    const t2 = setTimeout(onDone, FADE_MS * 2 + HOLD_MS);
    return () => { clearTimeout(t0); clearTimeout(t1); clearTimeout(t2); };
  }, []);

  return (
    <div className="auth-overlay is-welcome" style={{ opacity: fadingOut ? 0 : 1, transition: `opacity ${FADE_MS}ms ease` }}>
      <div className="welcome-box" style={{ opacity: boxVisible ? 1 : 0, transition: `opacity ${FADE_MS}ms ease` }}>
        <img className="welcome-photo" src={photo} alt="" />
        <div className="welcome-greeting">Selamat Datang, {name}!</div>
      </div>
    </div>
  );
}
