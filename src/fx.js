// 🆕 V17.06: small feedback effects for exercise components (sound + confetti), same style as the rest of the app
let ctx = null;
export function tone(kind = 'tap') {
    try {
        if (localStorage.getItem('session_sound') === 'off') return;
        ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
        if (ctx.state === 'suspended') ctx.resume();
        const seq = {
            good: [[523, 0, 0.12], [659, 0.1, 0.12], [784, 0.2, 0.25]],
            half: [[523, 0, 0.12], [587, 0.12, 0.2]],
            bad: [[330, 0, 0.14], [262, 0.13, 0.25]],
            done: [[523, 0, 0.12], [659, 0.11, 0.12], [784, 0.22, 0.12], [1047, 0.33, 0.45]],
            tap: [[660, 0, 0.06]]
        }[kind] || [[660, 0, 0.06]];
        const t0 = ctx.currentTime + 0.01;
        for (const [f, at, dur] of seq) {
            const o = ctx.createOscillator(), g = ctx.createGain();
            o.type = kind === 'bad' ? 'triangle' : 'sine'; o.frequency.value = f;
            g.gain.setValueAtTime(0.0001, t0 + at);
            g.gain.exponentialRampToValueAtTime(0.12, t0 + at + 0.015);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
            o.connect(g).connect(ctx.destination); o.start(t0 + at); o.stop(t0 + at + dur + 0.02);
        }
    } catch (e) {}
}

export function confetti(amount = 40) {
    if (typeof document === 'undefined') return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const colors = ['#2dd4bf', '#818cf8', '#facc15', '#f472b6', '#4ade80'];
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:400;overflow:hidden';
    for (let i = 0; i < amount; i++) {
        const p = document.createElement('i');
        const x = 50 + (Math.random() - 0.5) * 40, dx = (Math.random() - 0.5) * 70, rot = Math.random() * 720;
        p.style.cssText = `position:absolute;left:${x}%;top:38%;width:8px;height:12px;border-radius:2px;background:${colors[i % colors.length]};opacity:1`;
        p.animate([{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: `translate(${dx}vw, ${40 + Math.random() * 40}vh) rotate(${rot}deg)`, opacity: 0 }],
            { duration: 1100 + Math.random() * 700, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' });
        box.appendChild(p);
    }
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 2000);
}
