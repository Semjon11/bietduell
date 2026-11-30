/* Live-Raum für Spiele auf mehreren Handys (ein Durable Object pro Raum-Code).
   Der Raum entscheidet selbst, wer Imposter ist und welches Wort kommt – so weiß es auch das Handy der Spielleitung nicht.
   Jedes Handy bekommt nur seine eigene Karte. Räume löschen sich nach 8 Stunden ohne Aktivität. */
const MAX_PLAYERS = 20;
const clean = (s, n) => String(s || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export class Room {
  constructor(state, env) { this.state = state; this.env = env; this.s = null; }

  async fetch(req) {
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Nur WebSocket", { status: 426 });
    const pair = new WebSocketPair(), [client, server] = Object.values(pair);
    this.state.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async load() {
    if (!this.s) this.s = (await this.state.storage.get("s")) || { players: [], host: null, phase: "lobby", round: 0, opts: { imp: 1, hint: true } };
    return this.s;
  }
  async save() { await this.state.storage.put("s", this.s); await this.state.storage.setAlarm(Date.now() + 8 * 3600e3); }
  async alarm() { await this.state.storage.deleteAll(); this.s = null; }

  sockets() { return this.state.getWebSockets(); }
  pidOf(ws) { try { return (ws.deserializeAttachment() || {}).pid; } catch { return null; } }
  send(ws, m) { try { ws.send(JSON.stringify(m)); } catch {} }
  online() { const set = new Set(); for (const ws of this.sockets()) { const p = this.pidOf(ws); if (p) set.add(p); } return set; }

  publicState() {
    const s = this.s, on = this.online();
    const st = { t: "state", players: s.players.map(p => ({ id: p.id, name: p.name, online: on.has(p.id) })), host: s.host, phase: s.phase, round: s.round, opts: s.opts };
    if (s.phase === "play" || s.phase === "reveal") { st.starter = s.starter; st.voted = Object.keys(s.votes || {}); st.cat = s.word.cat; }
    if (s.phase === "reveal") st.result = { imps: s.imps, word: s.word.w, hint: s.word.h, votes: s.votes };
    return st;
  }
  broadcast() { const st = this.publicState(); for (const ws of this.sockets()) this.send(ws, st); }
  cardFor(pid) {
    const s = this.s; if (s.phase !== "play" && s.phase !== "reveal") return null;
    if (!s.players.some(p => p.id === pid)) return { t: "card", spectator: true };
    const imp = s.imps.includes(pid);
    return { t: "card", round: s.round, imp, cat: s.word.cat, word: imp ? null : s.word.w, hint: imp && s.opts.hint ? (s.word.h || null) : null,
      nImp: s.opts.imp === "rnd" ? null : s.imps.length };
  }
  sendCards() { for (const ws of this.sockets()) { const c = this.cardFor(this.pidOf(ws)); if (c) this.send(ws, c); } }

  async webSocketMessage(ws, raw) {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (typeof raw === "string" && raw.length > 20000) return;
    const s = await this.load();
    const pid = this.pidOf(ws), isHost = pid && pid === s.host;

    if (m.t === "join") {
      const id = clean(m.pid, 24), name = clean(m.name, 16) || "Gast";
      if (!/^[a-z0-9]{6,24}$/i.test(id)) return this.send(ws, { t: "error", msg: "Ungültige Kennung." });
      let p = s.players.find(x => x.id === id);
      if (!p) {
        if (s.players.length >= MAX_PLAYERS) return this.send(ws, { t: "error", msg: "Der Raum ist voll." });
        if (s.phase !== "lobby") return this.send(ws, { t: "error", msg: "Die Runde läuft gerade – warte, bis sie fertig ist, und tritt dann bei." , retry: true });
        p = { id, name }; s.players.push(p);
      } else p.name = name;
      if (!s.host || !s.players.some(x => x.id === s.host)) s.host = id;
      ws.serializeAttachment({ pid: id });
      await this.save();
      this.send(ws, { t: "you", pid: id });
      this.broadcast();
      const c = this.cardFor(id); if (c) this.send(ws, c);
      return;
    }
    if (!pid) return;

    if (m.t === "opts" && isHost && s.phase === "lobby") {
      s.opts = { imp: m.imp === "rnd" ? "rnd" : Math.max(1, Math.min(5, parseInt(m.imp) || 1)), hint: !!m.hint };
      await this.save(); return this.broadcast();
    }
    if (m.t === "start" && isHost && (s.phase === "lobby" || s.phase === "reveal")) {
      const n = s.players.length;
      if (n < 3) return this.send(ws, { t: "error", msg: "Ihr braucht mindestens 3 Personen im Raum." });
      const cands = (Array.isArray(m.cands) ? m.cands : []).slice(0, 60).map(c => ({ w: clean(c.w, 40), h: clean(c.h, 40), cat: clean(c.cat, 40) })).filter(c => c.w);
      if (!cands.length) return this.send(ws, { t: "error", msg: "Keine Begriffe ausgewählt." });
      const maxImp = Math.max(1, Math.floor((n - 1) / 2));
      const cnt = s.opts.imp === "rnd" ? (Math.random() < .12 ? 0 : 1 + Math.floor(Math.random() * maxImp)) : Math.min(s.opts.imp, maxImp);
      const order = shuffle(s.players.map(p => p.id));
      s.imps = order.slice(0, cnt);
      s.word = cands[Math.floor(Math.random() * cands.length)];
      const crew = s.players.filter(p => !s.imps.includes(p.id));
      const pool = crew.length && Math.random() < .8 ? crew : s.players;
      s.starter = pool[Math.floor(Math.random() * pool.length)].id;
      s.votes = {}; s.phase = "play"; s.round++;
      await this.save(); this.broadcast(); return this.sendCards();
    }
    if (m.t === "vote" && s.phase === "play" && s.players.some(p => p.id === pid)) {
      const target = clean(m.target, 24);
      if (target !== "none" && !s.players.some(p => p.id === target)) return;
      s.votes[pid] = target;
      if (Object.keys(s.votes).length >= s.players.length) s.phase = "reveal";
      await this.save(); return this.broadcast();
    }
    if (m.t === "reveal" && isHost && s.phase === "play") { s.phase = "reveal"; await this.save(); return this.broadcast(); }
    if (m.t === "lobby" && isHost) { s.phase = "lobby"; s.votes = {}; await this.save(); return this.broadcast(); }
    if (m.t === "kick" && isHost && m.target !== s.host) {
      s.players = s.players.filter(p => p.id !== m.target);
      for (const w of this.sockets()) if (this.pidOf(w) === m.target) { this.send(w, { t: "kicked" }); try { w.close(1000, "kick"); } catch {} }
      await this.save(); return this.broadcast();
    }
    if (m.t === "leave") {
      s.players = s.players.filter(p => p.id !== pid);
      if (s.host === pid) s.host = s.players[0]?.id || null;
      if (s.phase !== "lobby" && s.players.length < 3) s.phase = "lobby";
      await this.save(); this.broadcast(); try { ws.close(1000, "leave"); } catch {}
      return;
    }
    if (m.t === "ping") return this.send(ws, { t: "pong" });
  }

  async webSocketClose(ws) { await this.load(); this.broadcastSoon(); }
  async webSocketError(ws) { await this.load(); this.broadcastSoon(); }
  broadcastSoon() { try { this.broadcast(); } catch {} }
}
