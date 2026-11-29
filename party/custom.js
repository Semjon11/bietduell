// Eigene Kategorien mit eigenen Begriffen – für Imposter, Begriffe erklären, Stirnraten und Zeichnen & Raten.
// Gespeichert nur auf diesem Handy (localStorage); per Link an Freund:innen teilbar.
const CUSTOM_KEY = "pz_custom";
const WORD_GAMES = ["imposter", "erklaeren", "stirn", "mal"];
const CUSTOM_EMOJIS = ["⭐", "🔥", "🎓", "🏠", "⚽", "🎮", "🍕", "🐶", "🎵", "😂", "🌶️", "🏫", "👨‍👩‍👧", "🎉", "🌍", "💡"];

function customLoad() { try { return JSON.parse(localStorage.getItem(CUSTOM_KEY) || "[]"); } catch { return []; } }
function customStore(list) { try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(list)); } catch {} }
function customApply() { // eigene Kategorien vorne in die Wortlisten einhängen
  for (let i = WORD_CATS.length - 1; i >= 0; i--) if (WORD_CATS[i].custom) WORD_CATS.splice(i, 1);
  customLoad().slice().reverse().forEach(c => WORD_CATS.unshift({ ...c, custom: true }));
}
customApply();

// Text ↔ Begriffe: eine Zeile pro Begriff, optional „Begriff = Hinweis für den Imposter“
function parseWords(txt) {
  const seen = new Set();
  return txt.split(/\n|;/).map(l => l.trim()).filter(Boolean).map(l => {
    const [w, ...h] = l.split("="); return [w.trim().slice(0, 40), (h.join("=").trim() || "").slice(0, 40)];
  }).filter(([w]) => w && !seen.has(w.toLowerCase()) && seen.add(w.toLowerCase()));
}
const wordsToText = ws => ws.map(([w, h]) => h ? `${w} = ${h}` : w).join("\n");

let customBack = null;
function customEditor(id) {
  customBack = S.id || null;
  const c = customLoad().find(x => x.id === id) || { id: "", name: "", emoji: "⭐", words: [] };
  view(`<div class="top"><button class="back" onclick="customClose()">←</button><h1>${id ? "✎ Kategorie bearbeiten" : "⭐ Eigene Kategorie"}</h1></div>
    <div class="box">
      <div class="lbl" style="margin-top:0">Name der Kategorie</div>
      <input id="cName" maxlength="30" placeholder="z. B. Unsere Klasse, Insider, Lehrer:innen" value="${esc(c.name)}">
      <div class="lbl">Symbol</div><div class="packs" id="cEmo">${CUSTOM_EMOJIS.map(e => `<button class="pack ${e === c.emoji ? "sel" : ""}" onclick="document.querySelectorAll('#cEmo .pack').forEach(b=>b.classList.toggle('sel',b===this))">${e}</button>`).join("")}</div>
      <div class="lbl"><span>Begriffe – einer pro Zeile</span><span id="cCount"></span></div>
      <textarea id="cWords" rows="10" placeholder="Pizza = Italien&#10;Maturaball = Tanz&#10;Herr Huber&#10;…">${esc(wordsToText(c.words))}</textarea>
      <p class="note">Tipp: Mit <b>=</b> kannst du einen <b>Hinweis für den Imposter</b> dazuschreiben, z. B. „Pizza = Italien“. Ohne Hinweis zeigt die App nur die Kategorie. Mindestens 3 Begriffe.</p>
      <button class="go" onclick="customSave('${c.id}')">Speichern</button>
      ${id ? `<div class="btns" style="margin-top:10px"><button class="alt" onclick="customShare('${c.id}')">🔗 Teilen</button><button class="alt" style="color:var(--bad)" onclick="customDelete('${c.id}')">🗑 Löschen</button></div>` : ""}
    </div>`);
  const ta = $("#cWords"), cnt = () => { $("#cCount").textContent = parseWords(ta.value).length + " Begriffe"; };
  ta.oninput = cnt; cnt(); if (!id) $("#cName").focus();
}
function customClose() { if (customBack) setup(customBack); else home(); }
function customSave(id) {
  const name = $("#cName").value.trim(), words = parseWords($("#cWords").value), emoji = (document.querySelector("#cEmo .pack.sel") || {}).textContent || "⭐";
  if (!name) { alert("Gib der Kategorie einen Namen."); return; }
  if (words.length < 3) { alert("Bitte mindestens 3 Begriffe eintragen."); return; }
  const list = customLoad(); const nid = id || "c_" + Date.now().toString(36);
  const item = { id: nid, name, emoji, words };
  const i = list.findIndex(x => x.id === nid); if (i >= 0) list[i] = item; else list.unshift(item);
  customStore(list); customApply();
  if (!id) WORD_GAMES.forEach(g => { const sel = store.get("sel_" + g, null); if (sel) { sel.push(nid); store.set("sel_" + g, sel); } });
  beep(1100, .1); customClose();
}
function customDelete(id) {
  if (!confirm("Diese Kategorie wirklich löschen?")) return;
  customStore(customLoad().filter(x => x.id !== id)); customApply(); customClose();
}
// Teilen per Link: Die Kategorie steckt komplett im Link (#k=…), es wird nichts hochgeladen.
const b64e = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64d = s => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))));
async function customShare(id) {
  const c = customLoad().find(x => x.id === id); if (!c) return;
  const url = location.origin + location.pathname + "#k=" + b64e(JSON.stringify({ n: c.name, e: c.emoji, w: c.words }));
  const text = `Meine Kategorie „${c.name}“ für die Partyspiele:`;
  try { if (navigator.share) { await navigator.share({ title: c.name, text, url }); return; } } catch { return; }
  try { await navigator.clipboard.writeText(url); alert("Link kopiert! Schick ihn deinen Freund:innen – beim Öffnen wird die Kategorie hinzugefügt."); }
  catch { prompt("Diesen Link kopieren und teilen:", url); }
}
function customImportFromLink() {
  const m = location.hash.match(/^#k=([\w-]+)/); if (!m) return;
  history.replaceState(null, "", location.pathname);
  try {
    const d = JSON.parse(b64d(m[1])), words = parseWords(wordsToText((d.w || []).map(x => [String(x[0] || ""), String(x[1] || "")])));
    if (!d.n || words.length < 3) throw 0;
    if (!confirm(`Kategorie „${d.n}“ mit ${words.length} Begriffen zu deinen Kategorien hinzufügen?`)) return;
    const list = customLoad(); list.unshift({ id: "c_" + Date.now().toString(36), name: String(d.n).slice(0, 30), emoji: CUSTOM_EMOJIS.includes(d.e) ? d.e : "⭐", words });
    customStore(list); customApply(); alert("Hinzugefügt! Du findest sie bei Imposter, Begriffe erklären, Stirnraten und Zeichnen & Raten.");
  } catch { alert("Dieser Link enthält leider keine gültige Kategorie."); }
}
