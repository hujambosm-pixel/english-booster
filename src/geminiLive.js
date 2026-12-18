// V15.05: real-time voice conversation with the Gemini Live API, straight from the browser.
//
// Audio in:  microphone -> AudioWorklet -> downsample to 16 kHz -> 16-bit PCM -> base64 -> WebSocket
// Audio out: WebSocket -> base64 24 kHz 16-bit PCM -> AudioBuffer queue (gapless)
// The session also asks for a TEXT transcript of both sides. The app uses the transcript of the
// user's turns, not the model's opinion, to evaluate vocabulary afterwards.

export const GEMINI_LIVE_MODEL = 'gemini-4-live';

const WS_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
const INPUT_RATE = 16000;
const OUTPUT_RATE = 24000;
const CHUNK_MS = 100;
const MAX_RECONNECTS = 3;

// Inline worklet: forwards raw mic frames to the main thread.
const WORKLET_SOURCE = `
class MicForwarder extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor('mic-forwarder', MicForwarder);
`;

function downsample(float32, fromRate, toRate) {
    if (fromRate === toRate) return float32;
    const ratio = fromRate / toRate;
    const outLength = Math.floor(float32.length / ratio);
    const out = new Float32Array(outLength);
    for (let i = 0; i < outLength; i++) {
        // average the input samples that fall into this output sample (cheap low-pass)
        const start = Math.floor(i * ratio);
        const end = Math.min(Math.floor((i + 1) * ratio), float32.length);
        let sum = 0;
        for (let j = start; j < end; j++) sum += float32[j];
        out[i] = sum / Math.max(1, end - start);
    }
    return out;
}

function floatToPcm16Base64(float32) {
    const bytes = new Uint8Array(float32.length * 2);
    const view = new DataView(bytes.buffer);
    for (let i = 0; i < float32.length; i++) {
        const s = Math.max(-1, Math.min(1, float32[i]));
        view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
}

function pcm16Base64ToFloat(b64) {
    const binary = atob(b64);
    const len = binary.length >> 1;
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
        let v = binary.charCodeAt(i * 2) | (binary.charCodeAt(i * 2 + 1) << 8);
        if (v >= 0x8000) v -= 0x10000;
        out[i] = v / 0x8000;
    }
    return out;
}

/**
 * Usage:
 *   const s = new GeminiLiveSession({ apiKey, systemPrompt, voiceName, onStatus, onTranscript, onError });
 *   await s.start();   // asks for the microphone, connects, model speaks first
 *   s.stop();          // returns the final transcript [{role:'user'|'assistant', text}]
 */
export class GeminiLiveSession {
    constructor({ apiKey, systemPrompt, voiceName = '', model = GEMINI_LIVE_MODEL, openingText = 'Start the session now.', micEnabled = true, onTurnComplete, onStatus, onTranscript, onError }) {
        this.apiKey = apiKey;
        this.systemPrompt = systemPrompt;
        this.voiceName = voiceName.trim();
        this.model = model;
        this.openingText = openingText;
        this.onStatus = onStatus || (() => {});
        this.onTranscript = onTranscript || (() => {});
        this.onError = onError || (() => {});
        this.micEnabled = micEnabled; // V15.13: false = playback only (voice test)
        this.onTurnComplete = onTurnComplete || (() => {});

        this.ws = null;
        this.ready = false;
        this.stopped = false;
        this.greeted = false;
        this.resumeHandle = null;
        this.reconnects = 0;

        this.audioCtx = null;
        this.micStream = null;
        this.micNode = null;
        this.micSource = null;
        this.pending = [];
        this.pendingLength = 0;

        this.nextPlayTime = 0;
        this.playing = new Set();

        this.transcript = [];      // finished and current turns
        this.nextId = 1;           // V15.16: stable ids so the UI can replay a turn
        this.paused = false;       // V15.16: paused = the microphone is not sent
        this.replaying = 0;        // V15.16: mic is muted while a turn is replayed
        this.statusTimer = null;
    }

    // ---------- public ----------

    async start() {
        this.onStatus('connecting');
        this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (this.audioCtx.state === 'suspended') await this.audioCtx.resume();

        if (!this.micEnabled) { this._connect(); this.statusTimer = setInterval(() => this._refreshStatus(), 250); return; }
        try {
            this.micStream = await navigator.mediaDevices.getUserMedia({
                audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
            });
        } catch (e) {
            this._fail('Microphone access was denied. Allow the microphone for this site and try again.');
            return;
        }

        const workletUrl = URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: 'application/javascript' }));
        await this.audioCtx.audioWorklet.addModule(workletUrl);
        URL.revokeObjectURL(workletUrl);

        this.micSource = this.audioCtx.createMediaStreamSource(this.micStream);
        this.micNode = new AudioWorkletNode(this.audioCtx, 'mic-forwarder');
        this.micNode.port.onmessage = e => this._onMicFrame(e.data);
        // connect through a muted gain so the graph runs without echoing the mic to the speakers
        const mute = this.audioCtx.createGain();
        mute.gain.value = 0;
        this.micSource.connect(this.micNode).connect(mute).connect(this.audioCtx.destination);

        this._connect();
        this.statusTimer = setInterval(() => this._refreshStatus(), 250);
    }

    stop() {
        this.stopped = true;
        clearInterval(this.statusTimer);
        this._stopPlayback();
        try { if (this.ws && this.ws.readyState <= 1) this.ws.close(1000, 'user stopped'); } catch (e) {}
        try { this.micNode && this.micNode.disconnect(); } catch (e) {}
        try { this.micSource && this.micSource.disconnect(); } catch (e) {}
        if (this.micStream) this.micStream.getTracks().forEach(t => t.stop());
        try { this.audioCtx && this.audioCtx.close(); } catch (e) {}
        this.onStatus('idle');
        return this.getTranscript();
    }

    // V15.16: pause / resume listening (the tutor stops hearing you)
    setPaused(paused) {
        this.paused = paused;
        // While paused we keep streaming SILENCE instead of nothing: the server closes a session
        // that receives no input for a while ("client inactivity").
    }

    // V15.16: typed message instead of speaking
    sendText(text) {
        const clean = (text || '').trim();
        if (!clean || !this.ready) return false;
        const last = this.transcript[this.transcript.length - 1];
        if (last) last.closed = true;
        this.transcript.push({ id: this.nextId++, role: 'user', text: clean, closed: true });
        this.onTranscript(this.getTranscript());
        this._send({ realtimeInput: { text: clean } });
        return true;
    }

    // V17.01: a note from the app to the tutor — not shown, not part of the transcript.
    // respond=false only adds it to the context; respond=true makes the tutor answer now.
    sendNote(text, respond = false) {
        if (!this.ready || !text) return false;
        this._send({ clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: !!respond } });
        return true;
    }

    // V15.16: play a tutor turn again with the same voice
    replay(id) {
        const turn = this.transcript.find(t => t.id === id);
        if (!turn || !turn.audio || !turn.audio.length || !this.audioCtx || this.audioCtx.state === 'closed') return false;
        this._stopPlayback();
        let at = this.audioCtx.currentTime + 0.05;
        for (const samples of turn.audio) {
            const buffer = this.audioCtx.createBuffer(1, samples.length, OUTPUT_RATE);
            buffer.copyToChannel(samples, 0);
            const src = this.audioCtx.createBufferSource();
            src.buffer = buffer;
            src.connect(this.audioCtx.destination);
            src.start(at);
            at += buffer.duration;
            this.playing.add(src);
            src.onended = () => this.playing.delete(src);
        }
        this.nextPlayTime = at;
        // don't let the microphone pick up the replay and interrupt the tutor
        this.replaying++;
        setTimeout(() => { this.replaying = Math.max(0, this.replaying - 1); }, (at - this.audioCtx.currentTime) * 1000 + 200);
        return true;
    }

    getTranscript() {
        return this.transcript
            .map(t => ({ id: t.id, role: t.role, text: t.text.replace(/\s+/g, ' ').trim(), hasAudio: !!(t.audio && t.audio.length) }))
            .filter(t => t.text);
    }

    // ---------- connection ----------

    _connect() {
        this.ready = false;
        const ws = new WebSocket(`${WS_URL}?key=${encodeURIComponent(this.apiKey)}`);
        this.ws = ws;

        ws.onopen = () => {
            const setup = {
                model: `models/${this.model}`,
                generationConfig: { responseModalities: ['AUDIO'] },
                systemInstruction: { parts: [{ text: this.systemPrompt }] },
                inputAudioTranscription: {},
                outputAudioTranscription: {},
                // sliding-window compression lets a session run past the ~15 min audio limit
                contextWindowCompression: { slidingWindow: {} },
                // resumption lets us reconnect after the ~10 min connection limit without losing context
                sessionResumption: this.resumeHandle ? { handle: this.resumeHandle } : {}
            };
            if (this.voiceName) {
                setup.generationConfig.speechConfig = { voiceConfig: { prebuiltVoiceConfig: { voiceName: this.voiceName } } };
            }
            ws.send(JSON.stringify({ setup }));
        };

        ws.onmessage = async evt => {
            let msg;
            try {
                const raw = typeof evt.data === 'string' ? evt.data : await evt.data.text();
                msg = JSON.parse(raw);
            } catch (e) {
                console.warn('[Gemini Live] unparseable message', e);
                return;
            }
            this._onServerMessage(msg);
        };

        ws.onerror = () => console.warn('[Gemini Live] WebSocket error');

        ws.onclose = evt => {
            if (this.ws !== ws) return; // an older socket closing after a reconnect
            this.ready = false;
            if (this.stopped) return;
            console.warn('[Gemini Live] closed', evt.code, evt.reason);
            // 1000 = normal; 1007/1008 = bad request / policy (wrong key, model, quota): don't retry
            const fatal = [1007, 1008].includes(evt.code) || /api key|permission|quota|not found|invalid/i.test(evt.reason || '');
            if (!fatal && this.resumeHandle && this.reconnects < MAX_RECONNECTS) {
                this.reconnects++;
                this.onStatus('reconnecting');
                setTimeout(() => !this.stopped && this._connect(), 500);
                return;
            }
            this._fail(evt.reason
                ? `Gemini Live closed the connection: ${evt.reason}`
                : `Gemini Live closed the connection (code ${evt.code}).`);
        };
    }

    _onServerMessage(msg) {
        if (msg.setupComplete) {
            this.ready = true;
            this.reconnects = 0;
            if (!this.greeted) {
                this.greeted = true;
                // the tutor opens the conversation
                this._send({ realtimeInput: { text: this.openingText } });
            }
            this._refreshStatus();
            return;
        }

        if (msg.sessionResumptionUpdate) {
            const u = msg.sessionResumptionUpdate;
            if (u.resumable && u.newHandle) this.resumeHandle = u.newHandle;
            return;
        }

        if (msg.goAway) {
            // the server is about to close this connection; reconnect with the latest handle
            if (this.resumeHandle && !this.stopped) {
                const old = this.ws;
                this.ws = null;
                try { old.close(1000, 'goAway'); } catch (e) {}
                this.onStatus('reconnecting');
                this._connect();
            }
            return;
        }

        const sc = msg.serverContent;
        if (!sc) return;

        if (sc.interrupted) this._stopPlayback();

        if (sc.inputTranscription && sc.inputTranscription.text) {
            this._appendTranscript('user', sc.inputTranscription.text);
        }
        if (sc.outputTranscription && sc.outputTranscription.text) {
            this._appendTranscript('assistant', sc.outputTranscription.text);
        }

        const parts = (sc.modelTurn && sc.modelTurn.parts) || [];
        for (const p of parts) {
            if (p.inlineData && p.inlineData.data && /audio/.test(p.inlineData.mimeType || 'audio')) {
                this._enqueueAudio(p.inlineData.data);
            }
        }

        if (sc.turnComplete) {
            this._closeTurn();
            // ms of audio still queued, so a caller can stop after playback ends
            const left = this.audioCtx ? Math.max(0, (this.nextPlayTime - this.audioCtx.currentTime) * 1000) : 0;
            this.onTurnComplete(left);
        }
    }

    _send(obj) {
        if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj));
    }

    _fail(message) {
        this.onError(message);
        this.stop();
    }

    // ---------- microphone ----------

    _onMicFrame(frame) {
        if (!this.ready) return;
        // paused or replaying: send silence so the tutor hears nothing but the session stays alive
        if (this.paused || this.replaying) frame = new Float32Array(frame.length);
        this.pending.push(frame);
        this.pendingLength += frame.length;
        const needed = (this.audioCtx.sampleRate * CHUNK_MS) / 1000;
        if (this.pendingLength < needed) return;

        const merged = new Float32Array(this.pendingLength);
        let offset = 0;
        for (const f of this.pending) { merged.set(f, offset); offset += f.length; }
        this.pending = [];
        this.pendingLength = 0;

        const pcm = floatToPcm16Base64(downsample(merged, this.audioCtx.sampleRate, INPUT_RATE));
        this._send({ realtimeInput: { audio: { data: pcm, mimeType: `audio/pcm;rate=${INPUT_RATE}` } } });
    }

    // ---------- playback ----------

    _enqueueAudio(b64) {
        const samples = pcm16Base64ToFloat(b64);
        if (!samples.length || !this.audioCtx || this.audioCtx.state === 'closed') return;
        this._assistantTurn().audio.push(samples);
        const buffer = this.audioCtx.createBuffer(1, samples.length, OUTPUT_RATE);
        buffer.copyToChannel(samples, 0);
        const src = this.audioCtx.createBufferSource();
        src.buffer = buffer;
        src.connect(this.audioCtx.destination);
        const startAt = Math.max(this.audioCtx.currentTime + 0.02, this.nextPlayTime);
        src.start(startAt);
        this.nextPlayTime = startAt + buffer.duration;
        this.playing.add(src);
        src.onended = () => this.playing.delete(src);
    }

    _stopPlayback() {
        for (const src of this.playing) { try { src.stop(); } catch (e) {} }
        this.playing.clear();
        this.nextPlayTime = 0;
    }

    _refreshStatus() {
        if (this.stopped || !this.ready) return;
        const speaking = this.audioCtx && this.nextPlayTime > this.audioCtx.currentTime;
        this.onStatus(speaking ? 'speaking' : 'listening');
    }

    // ---------- transcript ----------

    // the open assistant turn (created if audio arrives before its transcription)
    _assistantTurn() {
        const last = this.transcript[this.transcript.length - 1];
        if (last && last.role === 'assistant' && !last.closed) { last.audio = last.audio || []; return last; }
        if (last) last.closed = true;
        const turn = { id: this.nextId++, role: 'assistant', text: '', closed: false, audio: [] };
        this.transcript.push(turn);
        return turn;
    }

    _appendTranscript(role, text) {
        const last = this.transcript[this.transcript.length - 1];
        if (last && last.role === role && !last.closed) {
            last.text += text;
        } else {
            if (last) last.closed = true;
            this.transcript.push({ id: this.nextId++, role, text, closed: false, audio: role === 'assistant' ? [] : undefined });
        }
        this.onTranscript(this.getTranscript());
    }

    _closeTurn() {
        const last = this.transcript[this.transcript.length - 1];
        if (last && last.role === 'assistant') last.closed = true;
    }
}
