import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { sendPasswordResetEmail, signInWithEmailAndPassword, signOut, updatePassword } from 'firebase/auth';
import { auth } from '../lib/firebase.js';
import { useAuth } from '../auth/AuthProvider.jsx';
import { LockIcon, UserIcon } from '../components/icons.jsx';
import illustration from '../assets/img/login-illustration.jpg';
import '../styles/login.css';

// Hanya terima path internal (cegah open-redirect lewat ?redirect=https://...)
function safeRedirect(raw) {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/login')) return '/';
  return raw;
}

const isBadCred = (c) => c === 'auth/invalid-credential' || c === 'auth/wrong-password' || c === 'auth/user-not-found';

export default function LoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { status } = useAuth();
  const redirectTarget = safeRedirect(params.get('redirect'));

  const [step, setStep] = useState('login'); // 'login' | 'forgot' | 'change'
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginSuccess, setLoginSuccess] = useState('');

  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotError, setForgotError] = useState('');
  const [forgotSuccess, setForgotSuccess] = useState('');
  const [forgotBusy, setForgotBusy] = useState(false);

  const [changeEmail, setChangeEmail] = useState('');
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [newPw2, setNewPw2] = useState('');
  const [changeError, setChangeError] = useState('');
  const [changeBusy, setChangeBusy] = useState(false);

  // Saat ganti password kita sengaja login sebentar buat verifikasi password lama:
  // jangan sampai kebawa redirect ke dashboard.
  const changingRef = useRef(false);

  useEffect(() => {
    document.title = 'Login - Dashboard Internal Palangka Raya DC';
    return () => { document.title = 'Internal Palangka Raya DC'; };
  }, []);

  // Sudah login (atau baru berhasil login) -> ke dashboard
  useEffect(() => {
    if (status === 'in' && !changingRef.current) navigate(redirectTarget, { replace: true });
  }, [status, navigate, redirectTarget]);

  function goStep(next) {
    setLoginError(''); setLoginSuccess(''); setForgotError(''); setForgotSuccess(''); setChangeError('');
    if (next === 'forgot' && loginEmail.trim()) setForgotEmail(loginEmail.trim());
    if (next === 'change' && loginEmail.trim()) setChangeEmail(loginEmail.trim());
    setStep(next);
  }

  async function doLogin(e) {
    e.preventDefault();
    setLoginError('');
    const email = loginEmail.trim();
    if (!email || !loginPassword) { setLoginError('Isi email & password dulu bro.'); return; }
    try {
      await signInWithEmailAndPassword(auth, email, loginPassword);
      // redirect ditangani effect di atas begitu status jadi 'in'
    } catch (err) {
      if (isBadCred(err.code)) setLoginError('❌ Email atau password salah.');
      else if (err.code === 'auth/too-many-requests') setLoginError('❌ Kebanyakan percobaan gagal, coba lagi beberapa menit lagi.');
      else setLoginError('❌ Gagal login: ' + err.message);
    }
  }

  async function doForgotPassword(e) {
    e.preventDefault();
    setForgotError(''); setForgotSuccess('');
    const email = forgotEmail.trim();
    if (!email) { setForgotError('Isi email dulu bro.'); return; }
    setForgotBusy(true);
    const okMsg = '✅ Kalau email itu kedaftar, link reset password udah dikirim. Cek inbox (atau folder spam) ya.';
    try {
      await sendPasswordResetEmail(auth, email);
      setForgotSuccess(okMsg);
    } catch (err) {
      if (err.code === 'auth/invalid-email') setForgotError('❌ Format email gak valid.');
      else if (err.code === 'auth/too-many-requests') setForgotError('❌ Kebanyakan percobaan, coba lagi beberapa menit lagi.');
      // auth/user-not-found sengaja disamakan dengan sukses (tidak bocorin email terdaftar)
      else setForgotSuccess(okMsg);
    } finally {
      setForgotBusy(false);
    }
  }

  async function doChangePassword(e) {
    e.preventDefault();
    setChangeError('');
    const email = changeEmail.trim();
    if (!email || !oldPw || !newPw || !newPw2) { setChangeError('Isi semua kolom dulu bro.'); return; }
    if (newPw.length < 6) { setChangeError('❌ Password baru minimal 6 karakter.'); return; }
    if (newPw !== newPw2) { setChangeError('❌ Password baru dan ulangannya gak sama.'); return; }
    if (newPw === oldPw) { setChangeError('❌ Password baru harus beda dari password lama.'); return; }

    setChangeBusy(true);
    changingRef.current = true;
    try {
      const cred = await signInWithEmailAndPassword(auth, email, oldPw);
      await updatePassword(cred.user, newPw);
      await signOut(auth);
      setOldPw(''); setNewPw(''); setNewPw2(''); setLoginPassword('');
      setLoginEmail(email);
      setStep('login');
      setLoginSuccess('✅ Password berhasil diganti. Silakan login pakai password baru.');
    } catch (err) {
      if (isBadCred(err.code)) setChangeError('❌ Email atau password lama salah.');
      else if (err.code === 'auth/weak-password') setChangeError('❌ Password baru terlalu lemah, pakai minimal 6 karakter.');
      else if (err.code === 'auth/too-many-requests') setChangeError('❌ Kebanyakan percobaan gagal, coba lagi beberapa menit lagi.');
      else setChangeError('❌ Gagal ganti password: ' + err.message);
      if (auth.currentUser) signOut(auth); // sempat ke-login tapi updatePassword gagal
    } finally {
      changingRef.current = false;
      setChangeBusy(false);
    }
  }

  return (
    <div className="login-page">
      <div className="frame">
        <div className="navbar">
          <div className="logo">PALANGKA RAYA DC</div>
          <div className="navlinks">
            <span>Beranda</span>
            <span>Tentang</span>
            <span>Layanan</span>
            <span className="active-pill">Masuk</span>
          </div>
        </div>

        <div className="content">
          <div className="illus-wrap">
            <img src={illustration} alt="Login illustration" />
          </div>

          <div className="form-wrap">
            <h1>LOGIN PENGGUNA</h1>

            {step === 'login' && (
              <form onSubmit={doLogin}>
                <div className="field">
                  <div className="input-icon">
                    <UserIcon />
                    <input type="email" placeholder="Email" autoComplete="username" value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} />
                  </div>
                </div>
                <div className="field">
                  <div className="input-icon">
                    <LockIcon />
                    <input type="password" placeholder="Password" autoComplete="current-password" value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} />
                  </div>
                </div>

                <div className="error-msg">{loginError}</div>
                <div className="success-msg">{loginSuccess}</div>

                <div className="row-between">
                  <label className="remember"><input type="checkbox" />Ingat saya</label>
                  <a className="forgot" href="#" onClick={(e) => { e.preventDefault(); goStep('forgot'); }}>Lupa password?</a>
                </div>

                <button type="submit" className="login-btn">MASUK</button>

                <p className="hint" style={{ textAlign: 'center', marginBottom: 0 }}>
                  <a className="forgot" href="#" onClick={(e) => { e.preventDefault(); goStep('change'); }}>🔑 Ganti password (pakai password lama)</a>
                </p>

                <p className="hint">Belum punya akun? Minta admin nambahin email lu di<br />Firebase Console → Authentication → Users.</p>
              </form>
            )}

            {step === 'forgot' && (
              <form onSubmit={doForgotPassword}>
                <p className="hint" style={{ marginTop: 0, marginBottom: 16 }}>Masukin email akun lu, nanti kita kirimin link buat bikin password baru.</p>
                <div className="field">
                  <div className="input-icon">
                    <UserIcon />
                    <input type="email" placeholder="Email" autoComplete="username" autoFocus value={forgotEmail} onChange={(e) => setForgotEmail(e.target.value)} />
                  </div>
                </div>

                <div className="error-msg">{forgotError}</div>
                <div className="success-msg">{forgotSuccess}</div>

                <button type="submit" className="login-btn" disabled={forgotBusy}>{forgotBusy ? 'MENGIRIM...' : 'KIRIM LINK RESET'}</button>

                <p className="hint" style={{ textAlign: 'center' }}>
                  <a className="forgot" href="#" onClick={(e) => { e.preventDefault(); goStep('login'); }}>← Balik ke login</a>
                </p>
              </form>
            )}

            {step === 'change' && (
              <form onSubmit={doChangePassword}>
                <p className="hint" style={{ marginTop: 0, marginBottom: 16 }}>Isi email, password lama, lalu password baru. Kalau lupa password lama, balik ke login terus pilih "Lupa password?".</p>
                <div className="field">
                  <div className="input-icon">
                    <UserIcon />
                    <input type="email" placeholder="Email" autoComplete="username" autoFocus={!changeEmail} value={changeEmail} onChange={(e) => setChangeEmail(e.target.value)} />
                  </div>
                </div>
                <div className="field">
                  <div className="input-icon">
                    <LockIcon />
                    <input type="password" placeholder="Password lama" autoComplete="current-password" autoFocus={!!changeEmail} value={oldPw} onChange={(e) => setOldPw(e.target.value)} />
                  </div>
                </div>
                <div className="field">
                  <div className="input-icon">
                    <LockIcon />
                    <input type="password" placeholder="Password baru (min. 6 karakter)" autoComplete="new-password" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
                  </div>
                </div>
                <div className="field">
                  <div className="input-icon">
                    <LockIcon />
                    <input type="password" placeholder="Ulangi password baru" autoComplete="new-password" value={newPw2} onChange={(e) => setNewPw2(e.target.value)} />
                  </div>
                </div>

                <div className="error-msg">{changeError}</div>

                <button type="submit" className="login-btn" disabled={changeBusy}>{changeBusy ? 'MEMPROSES...' : 'GANTI PASSWORD'}</button>

                <p className="hint" style={{ textAlign: 'center' }}>
                  <a className="forgot" href="#" onClick={(e) => { e.preventDefault(); goStep('login'); }}>← Balik ke login</a>
                </p>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
