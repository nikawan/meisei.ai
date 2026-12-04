import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import './style.css';

function Avatar({ speaking, mood, enabled }) {
  const mountRef = useRef(null);
  const vrmRef = useRef(null);
  const speakingRef = useRef(speaking);
  const moodRef = useRef(mood);
  useEffect(() => { speakingRef.current = speaking; }, [speaking]);
  useEffect(() => { moodRef.current = mood; }, [mood]);
  useEffect(() => {
    if (!enabled || !mountRef.current) return;
    const host = mountRef.current;
    const scene = new THREE.Scene();
    scene.background = null;
    const camera = new THREE.PerspectiveCamera(30, host.clientWidth / host.clientHeight, 0.1, 100);
    camera.position.set(0, 1.35, 3.2);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8b91b5, 1.8));
    const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(1, 2, 3); scene.add(key);
    const loader = new GLTFLoader(); loader.register(parser => new VRMLoaderPlugin(parser));
    let alive = true;
loader.load(`${import.meta.env.BASE_URL}models/meisei.vrm`, gltf => {
      if (!alive) return;
      const vrm = gltf.userData.vrm; vrmRef.current = vrm;
      const loading = host.querySelector('.avatar-loading'); if (loading) loading.remove();
      VRMUtils.rotateVRM0(vrm);
      scene.add(vrm.scene);
      vrm.scene.position.set(0, -0.95, 0);
      vrm.scene.rotation.y = 0;
      camera.lookAt(0, 1.05, 0);
    }, undefined, err => console.error('VRMの読み込みに失敗しました', err));
    const clock = new THREE.Clock();
    let raf;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const delta = Math.min(clock.getDelta(), 0.05);
      const vrm = vrmRef.current;
      if (vrm) {
        vrm.update(delta);
        const em = vrm.expressionManager;
        if (em) {
          const talking = speakingRef.current;
          em.setValue('aa', talking ? 0.28 + Math.abs(Math.sin(clock.elapsedTime * 12)) * 0.42 : 0);
          em.setValue('ih', talking ? Math.abs(Math.sin(clock.elapsedTime * 9 + 1)) * 0.16 : 0);
          em.setValue('happy', moodRef.current === 'happy' ? 0.75 : 0);
          em.setValue('sad', moodRef.current === 'sad' ? 0.65 : 0);
          em.setValue('surprised', moodRef.current === 'surprised' ? 0.6 : 0);
          em.setValue('angry', moodRef.current === 'angry' ? 0.5 : 0);
        }
        vrm.scene.rotation.y = Math.sin(clock.elapsedTime * 0.45) * 0.08;
      }
      renderer.render(scene, camera);
    };
    animate();
    const resize = () => { if (!host.clientWidth) return; camera.aspect = host.clientWidth / host.clientHeight; camera.updateProjectionMatrix(); renderer.setSize(host.clientWidth, host.clientHeight); };
    const ro = new ResizeObserver(resize); ro.observe(host);
    return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); renderer.dispose(); renderer.domElement.remove(); vrmRef.current = null; };
  }, [enabled]);
  return <div className="avatar" ref={mountRef}><div className="avatar-loading">めいせいを準備中…</div></div>;
}

function App() {
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([{ role: 'assistant', content: 'こんにちは！めいせいだよ。気になることを何でも質問してね。' }]);
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [mood, setMood] = useState('happy');
  const [error, setError] = useState('');
  const [serverMode, setServerMode] = useState('checking');
  const bottomRef = useRef(null);
  useEffect(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), [messages]);
  useEffect(() => { fetch('/api/health').then(r => r.json()).then(d => setServerMode(d.mode || 'demo')).catch(() => setServerMode('offline')); }, []);

  function speak(text) {
    if (!voiceOn || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'ja-JP'; utter.rate = 1.02; utter.pitch = 1.08;
    const voices = window.speechSynthesis.getVoices();
    const ja = voices.find(v => v.lang.toLowerCase().startsWith('ja'));
    if (ja) utter.voice = ja;
    utter.onstart = () => setSpeaking(true);
    utter.onend = utter.onerror = () => { setSpeaking(false); };
    window.speechSynthesis.speak(utter);
  }
  async function send(e) {
    e?.preventDefault();
    const q = question.trim(); if (!q || busy) return;
    setQuestion(''); setError(''); setBusy(true); setMood('surprised');
    const next = [...messages, { role: 'user', content: q }]; setMessages(next);
    try {
      const res = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: next.slice(-12) }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '回答を取得できませんでした');
      const answer = data.answer || 'ごめんね、うまく答えられなかったよ。';
      if (data.mode) setServerMode(data.mode);
      setMessages(m => [...m, { role: 'assistant', content: answer }]);
      setMood(/嬉|よかった|すごい|ありがとう|好き/.test(answer) ? 'happy' : /ごめん|難し|わから/.test(answer) ? 'sad' : 'happy');
      speak(answer);
    } catch (err) {
      setError(err.message + '。APIキーを設定してサーバーを起動しているか確認してください。');
      setMood('sad');
    } finally { setBusy(false); }
  }
  return <main className="app-shell">
    <header className="topbar"><div className="brand-mark">M</div><div><div className="brand">めいせい AI</div><div className="tagline">あなたの質問に、めいせいが答えます</div></div><button className={'voice-toggle ' + (voiceOn ? 'active' : '')} onClick={() => { setVoiceOn(v => !v); if (voiceOn) { window.speechSynthesis?.cancel(); setSpeaking(false); } }}>{voiceOn ? '🔊 音声 ON' : '🔇 音声 OFF'}</button></header>
    <section className="workspace">
      <aside className="character-panel"><div className="panel-label">YOUR AI PARTNER</div><Avatar speaking={speaking} mood={mood} enabled={true}/><div className="character-caption"><span className="status-dot"/>{speaking ? 'お話し中…' : busy ? '考え中…' : 'いつでも質問してね'}</div><div className="character-name">めいせい</div><div className="character-sub">AI アシスタント</div><div className="chips"><span>日本語対応</span><span>音声会話</span><span>3Dアバター</span></div></aside>
      <section className="chat-panel"><div className="chat-heading"><div><h1>何でも聞いてね。</h1><p>知りたいことを入力すると、めいせいが回答します。</p></div><span className={'online-pill ' + (serverMode === 'demo' ? 'demo-pill' : '')}>{serverMode === 'ai' ? '● AI ONLINE' : serverMode === 'demo' ? '● DEMO MODE' : serverMode === 'offline' ? '● SERVER OFFLINE' : '● CONNECTING'}</span></div>
        <div className="messages">{messages.map((m,i)=><div className={'message-row ' + m.role} key={i}>{m.role === 'assistant' && <div className="mini-avatar">M</div>}<div className="bubble"><div className="bubble-label">{m.role === 'assistant' ? 'めいせい' : 'あなた'}</div><div>{m.content}</div>{m.role === 'assistant' && <button className="replay" onClick={() => speak(m.content)} disabled={!voiceOn}>▶ もう一度聞く</button>}</div></div>)}{busy && <div className="message-row assistant"><div className="mini-avatar">M</div><div className="bubble typing"><span/><span/><span/></div></div>}<div ref={bottomRef}/></div>
        {error && <div className="error">{error}</div>}
        <form className="composer" onSubmit={send}><input value={question} onChange={e => setQuestion(e.target.value)} placeholder="めいせいに質問してみよう…" maxLength={2000}/><button type="submit" disabled={busy || !question.trim()}>{busy ? '…' : '送信 ➤'}</button></form><div className="disclaimer">AIの回答は間違うことがあります。大切な情報は必ず確認してください。</div>
      </section>
    </section>
    <footer>© めいせい AI <span>Made with curiosity</span></footer>
  </main>;
}

createRoot(document.getElementById('root')).render(<App/>);
