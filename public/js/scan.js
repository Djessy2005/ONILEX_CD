"use strict";
const token = sessionStorage.getItem("jeton-admin") || "";
const el = id => document.getElementById(id);
let commandes = [];
let scanner = null;
let cameraActive = false;
let scanEnCours = false;
let dernierCodeDetecte = "";
let derniereDetection = 0;
let base = null;

function ouvrirBase() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("onilex-scanner", 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("events")) db.createObjectStore("events", { keyPath: "id" });
      if (!db.objectStoreNames.contains("orders")) db.createObjectStore("orders", { keyPath: "reference" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function transaction(store, mode, action) {
  return new Promise((resolve, reject) => {
    const tx = base.transaction(store, mode);
    const req = action(tx.objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
const tous = store => transaction(store, "readonly", s => s.getAll());
const stocker = (store, value) => transaction(store, "readwrite", s => s.put(value));
const retirer = (store, key) => transaction(store, "readwrite", s => s.delete(key));

async function appel(url, options) {
  options = options || {};
  options.headers = Object.assign({}, options.headers, { Authorization: "Bearer " + token });
  const reponse = await fetch(url, options);
  const data = await reponse.json();
  if (reponse.status === 401) {
    sessionStorage.removeItem("jeton-admin");
    location.href = "admin.html";
    throw new Error("Connexion admin expirée.");
  }
  if (!reponse.ok) throw new Error(data.erreur || "Erreur serveur.");
  return data;
}
function commandeChoisie() { return commandes.find(c => c.reference === el("commande").value); }
function afficherCommande() {
  const c = commandeChoisie();
  el("variant-attendu").textContent = c ? `À vérifier : ${c.produit} — ${c.option} · code ${c.codeVariante || "non défini"}` : "";
  el("confirmer-livraison").disabled = !c || !c.articleVerifie || c.livraisonConfirmee;
  if (c && c.livraisonConfirmee) message("Livraison déjà confirmée.", true);
}
function message(txt, ok) {
  el("resultat").textContent = txt;
  el("resultat").className = "resultat " + (ok ? "ok" : "ko");
}
function appliquerEvenementsLocaux(events) {
  events.sort((a, b) => (a.ordre || a.date || 0) - (b.ordre || b.date || 0));
  for (const e of events) {
    const c = commandes.find(item => item.reference === e.reference);
    if (!c) continue;
    if (e.action === "verifier" && e.code === c.codeVariante) c.articleVerifie = true;
    if (e.action === "livrer" && c.articleVerifie) c.livraisonConfirmee = true;
  }
}
async function chargerCommandes() {
  let liste;
  try {
    const data = await appel("/api/admin/commandes");
    liste = data.commandes.filter(c => ["paye", "a_payer_livraison"].includes(c.statut) && String(c.categorie || "").trim().toLowerCase() === "accessoires").map(c => ({
      reference: c.reference, produit: c.produit, option: c.option, categorie: c.categorie, statut: c.statut,
      codeVariante: c.codeVariante, articleVerifie: !!c.articleVerifie,
      livraisonConfirmee: !!c.livraisonConfirmee
    }));
    for (const c of liste) await stocker("orders", c);
    el("etat-reseau").textContent = "Connecté";
    el("etat-reseau").classList.remove("hors-ligne");
  } catch (e) {
    liste = (await tous("orders")).filter(c => ["paye", "a_payer_livraison"].includes(c.statut) && String(c.categorie || "").trim().toLowerCase() === "accessoires");
    el("etat-reseau").textContent = "Hors-ligne · commandes en cache";
    el("etat-reseau").classList.add("hors-ligne");
  }
  commandes = liste;
  appliquerEvenementsLocaux(await tous("events"));
  const select = el("commande");
  select.replaceChildren();
  if (!liste.length) {
    const option = document.createElement("option"); option.textContent = "Aucune commande payée disponible"; option.value = ""; select.append(option);
  } else {
    liste.forEach(c => {
      const option = document.createElement("option");
      option.value = c.reference;
      option.textContent = `${c.reference} · ${c.produit} — ${c.option}`;
      select.append(option);
    });
  }
  const referenceDemandee = new URLSearchParams(location.search).get("reference");
  if (referenceDemandee && liste.some(c => c.reference === referenceDemandee)) select.value = referenceDemandee;
  afficherCommande();
  await afficherFile();
}
async function ajouterEvenement(action, code) {
  const c = commandeChoisie();
  if (!c) { message("Choisis une commande payée.", false); return false; }
  if (action === "verifier" && code !== c.codeVariante) { message("Ce code ne correspond pas au variant commandé.", false); return false; }
  if (action === "livrer" && !c.articleVerifie) { message("Vérifie d’abord le code du variant.", false); return false; }
  const event = { id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`, reference: c.reference, action, code: code || "", date: Date.now(), ordre: performance.timeOrigin + performance.now() };
  await stocker("events", event);
  appliquerEvenementsLocaux([event]);
  afficherCommande();
  message(action === "verifier" ? "Variant reconnu. Scan enregistré." : "Livraison enregistrée.", true);
  await afficherFile();
  if (navigator.onLine) await synchroniser();
  return true;
}
async function afficherFile() {
  const events = (await tous("events")).sort((a, b) => (a.ordre || a.date || 0) - (b.ordre || b.date || 0));
  el("file-info").textContent = events.length ? `${events.length} action(s) en attente de synchronisation.` : "Aucun scan en attente.";
}
async function synchroniser() {
  if (!navigator.onLine) { el("etat-reseau").textContent = "Hors-ligne · scans conservés sur cet appareil"; el("etat-reseau").classList.add("hors-ligne"); return; }
  const events = await tous("events");
  if (!events.length) { await afficherFile(); return; }
  try {
    const erreurs = [];
    let nombreResultats = 0;
    for (let i = 0; i < events.length; i += 200) {
      const data = await appel("/api/admin/scans/synchroniser", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ evenements: events.slice(i, i + 200) }) });
      nombreResultats += data.resultats.length;
      for (const result of data.resultats) {
        await retirer("events", result.id);
        if (!result.ok) erreurs.push(result.erreur);
      }
    }
    el("etat-reseau").textContent = "Connecté · synchronisation terminée";
    el("etat-reseau").classList.remove("hors-ligne");
    await chargerCommandes();
    if (erreurs.length) message(erreurs[0], false);
    else if (nombreResultats) message("Scans synchronisés et validés par le serveur.", true);
  } catch (e) {
    el("etat-reseau").textContent = "Synchronisation en attente";
    el("etat-reseau").classList.add("hors-ligne");
    message("Connexion indisponible : les scans restent enregistrés sur cet appareil.", false);
  }
  await afficherFile();
}
async function verifierCode(code) {
  const c = commandeChoisie();
  if (!c) { message("Choisis une commande payée.", false); return false; }
  return ajouterEvenement("verifier", String(code).trim());
}
async function arreterCamera() {
  if (scanner && cameraActive) {
    try { await scanner.stop(); } catch (_) { /* la caméra peut déjà être arrêtée */ }
  }
  if (scanner) {
    try { scanner.clear(); } catch (_) { /* l'élément peut avoir été vidé */ }
  }
  scanner = null;
  cameraActive = false;
  scanEnCours = false;
  el("reader").replaceChildren();
  el("reader").hidden = true;
  el("camera-aide").hidden = false;
  el("lancer-camera").textContent = "Démarrer la caméra";
}
async function lancerCamera() {
  if (cameraActive) return arreterCamera();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return message("Caméra indisponible. Utilise la saisie manuelle.", false);
  if (!window.Html5Qrcode) return message("Le décodeur local n'est pas chargé. Recharge la page quand tu as du réseau.", false);
  try {
    const formats = Html5QrcodeSupportedFormats;
    scanner = new Html5Qrcode("reader", { verbose: false, useBarCodeDetectorIfSupported: true, formatsToSupport: [
      formats.QR_CODE, formats.EAN_13, formats.EAN_8
    ] });
    el("reader").hidden = false;
    el("camera-aide").hidden = true;
    await scanner.start(
      { facingMode: "environment" },
      { fps: 10 },
      async texte => {
        const maintenant = Date.now();
        if (scanEnCours || (texte === dernierCodeDetecte && maintenant - derniereDetection < 1200)) return;
        dernierCodeDetecte = texte;
        derniereDetection = maintenant;
        scanEnCours = true;
        if (await verifierCode(texte)) await arreterCamera();
        else scanEnCours = false;
      },
      () => {}
    );
    cameraActive = true;
    el("lancer-camera").textContent = "Arrêter la caméra";
  } catch (e) {
    await arreterCamera();
    message("Impossible d’ouvrir la caméra. Vérifie la permission et la connexion HTTPS.", false);
  }
}

el("commande").addEventListener("change", afficherCommande);
el("valider-code").addEventListener("click", () => verifierCode(el("code-saisi").value.trim()));
el("code-saisi").addEventListener("keydown", e => { if (e.key === "Enter") verifierCode(el("code-saisi").value.trim()); });
el("lancer-camera").addEventListener("click", lancerCamera);
el("confirmer-livraison").addEventListener("click", () => ajouterEvenement("livrer", ""));
el("synchroniser").addEventListener("click", synchroniser);
window.addEventListener("online", synchroniser);
window.addEventListener("offline", () => { el("etat-reseau").textContent = "Hors-ligne · scans conservés sur cet appareil"; el("etat-reseau").classList.add("hors-ligne"); });

(async function demarrer() {
  if (!token) { location.href = "admin.html"; return; }
  try { base = await ouvrirBase(); await chargerCommandes(); }
  catch (_) { message("Stockage local indisponible sur cet appareil.", false); }
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("sw.js").catch(() => {});
  if (navigator.onLine && base) synchroniser();
})();
