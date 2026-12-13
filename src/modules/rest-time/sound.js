// Bunyi notifikasi scan (beep singkat) dan alarm lembur istirahat (mp3, diulang sampai ditindak).
import overtimeUrl from './overtime.mp3';

export function playSound(type) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator(); const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    if (type === 'success') {
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.1);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      osc.start(); osc.stop(ctx.currentTime + 0.25);
    } else if (type === 'warning') {
      osc.type = 'sawtooth'; osc.frequency.setValueAtTime(150, ctx.currentTime);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      osc.start(); osc.stop(ctx.currentTime + 0.4);
    }
  } catch (e) { /* audio diblokir / tidak tersedia */ }
}

// Browser menolak autoplay sebelum ada interaksi, jadi audio "dibuka" sekali saat user pertama kali klik/ketik.
export function createOvertimeAudio() {
  const audio = new Audio(overtimeUrl);
  audio.preload = 'auto';
  let unlocked = false;
  return {
    unlock() {
      if (unlocked) return;
      audio.muted = true;
      const p = audio.play();
      if (p && p.then) p.then(() => { audio.pause(); audio.currentTime = 0; audio.muted = false; unlocked = true; }).catch(() => { audio.muted = false; });
      else { audio.muted = false; }
    },
    loop() {
      try {
        audio.loop = true; audio.currentTime = 0;
        audio.play().catch((e) => console.warn('Sound alert diblokir autoplay browser (klik/ketik dulu di halaman ini buat unlock):', e.message));
      } catch (e) { /* abaikan */ }
    },
    stop() { try { audio.pause(); audio.currentTime = 0; audio.loop = false; } catch (e) { /* abaikan */ } },
  };
}
