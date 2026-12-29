"use strict";
// Serveur du site : sert les pages + envoie les demandes de paiement Mobile Money.
// Aucune dépendance : il suffit d'avoir Node.js (version 18 ou plus). Lancer : node server.js

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

// ---------- 1. Réglages (lus dans le fichier .env) ----------
(function chargerEnv() {
  const fichier = path.join(__dirname, ".env");
  if (!fs.existsSync(fichier)) return;
  fs.readFileSync(fichier, "utf8").split(/\r?\n/).forEach(function (ligne) {
    const m = ligne.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  });
})();

const MODE = process.env.PAYMENT_MODE || "simulation"; // simulation | sandbox | live
const PORT = Number(process.env.PORT || 3000);
const PUBLIC_URL = (process.env.PUBLIC_URL || "http://localhost:" + PORT).replace(/\/+$/, "");
const NUMERO_WHATSAPP = process.env.NUMERO_WHATSAPP || "243000000000";
const MERCHANT = process.env.FLEXPAY_MERCHANT || "";
const TOKEN = process.env.FLEXPAY_TOKEN || "";
const DEVISE = "USD";
const NOM_BOUTIQUE = process.env.NOM_BOUTIQUE || "ONILEX_SHOP";
const MOT_DE_PASSE_ADMIN = process.env.ADMIN_PASSWORD || "";

function genererCodeInterne(codesDejaPris) {
  let code;
  do {
    const base = "20" + Array.from(crypto.randomBytes(10)).map(function (n) { return String(n % 10); }).join("");
    let somme = 0;
    for (let i = 0; i < base.length; i++) somme += Number(base[i]) * (i % 2 ? 3 : 1);
    code = base + String((10 - somme % 10) % 10);
  } while (codesDejaPris.has(code));
  return code;
}
function estAccessoire(produit) {
  return String(produit && produit.categorie || "").trim().toLowerCase() === "accessoires";
}

// Adresses de l'API FlexPay (relevées dans une bibliothèque open source ; vérifie-les
// avec la documentation que FlexPay te donne une fois ton compte validé).
const URL_PAIEMENT = MODE === "live"
  ? "https://corporateapi.flexpay.cd/api/rest/v1"
  : (process.env.FLEXPAY_SANDBOX_URL || "").replace(/\/+$/, "");
const URL_CHECK = MODE === "live"
  ? "https://apicheck.flexpaie.com/api/rest/v1"
  : URL_PAIEMENT;

if (MODE !== "simulation" && (!MERCHANT || !TOKEN || !URL_PAIEMENT)) {
  console.error("Mode " + MODE + " : renseigne FLEXPAY_MERCHANT, FLEXPAY_TOKEN (et FLEXPAY_SANDBOX_URL en sandbox) dans .env");
  process.exit(1);
}

// ---------- 2. Données ----------
const DOSSIER_PUBLIC = path.join(__dirname, "public");
const FICHIER_COMMANDES = path.join(__dirname, "commandes.json");
const FICHIER_PRODUITS = path.join(__dirname, "produits.json");
const DOSSIER_IMAGES = path.join(DOSSIER_PUBLIC, "uploads");
fs.mkdirSync(DOSSIER_IMAGES, { recursive: true });

// Anciennes versions : une offre avait « duree » au lieu de « libelle »
let produits = JSON.parse(fs.readFileSync(FICHIER_PRODUITS, "utf8")).map(function (p) {
  p.offres = p.offres.map(function (o) { const offre = { libelle: o.libelle || o.duree, prix: o.prix };
    if (o.jours) offre.jours = o.jours;
    if (estAccessoire(p) && o.code) offre.code = String(o.code).trim().toUpperCase();
    return offre; });
  return p;
});

// Chaque variante garde un code EAN stable (EAN fourni ou EAN interne généré).
const codesVariantes = new Set();
let produitsModifiesAuDemarrage = false;
produits.forEach(function (p) {
  p.offres.forEach(function (o) {
    if (!estAccessoire(p) && o.code) {
      delete o.code;
      produitsModifiesAuDemarrage = true;
    } else if (estAccessoire(p) && !o.code) {
      const code = genererCodeInterne(codesVariantes);
      o.code = code;
      produitsModifiesAuDemarrage = true;
    }
    if (estAccessoire(p)) {
      if (codesVariantes.has(o.code)) throw new Error("Code de variante en double : " + o.code);
      codesVariantes.add(o.code);
    }
  });
});
if (produitsModifiesAuDemarrage) fs.writeFileSync(FICHIER_PRODUITS, JSON.stringify(produits, null, 2));

// Les commandes sont gardées en mémoire et sauvegardées dans commandes.json
const commandes = new Map();
if (fs.existsSync(FICHIER_COMMANDES)) {
  JSON.parse(fs.readFileSync(FICHIER_COMMANDES, "utf8")).forEach(function (c) { commandes.set(c.reference, c); });
}
let commandesModifieesAuDemarrage = false;
commandes.forEach(function (c) {
  const p = produits.find(function (item) { return item.nom === c.produit; });
  if (p && c.categorie !== p.categorie) { c.categorie = p.categorie; commandesModifieesAuDemarrage = true; }
  if (!c.modePaiement) { c.modePaiement = "mobile_money"; commandesModifieesAuDemarrage = true; }
  if (!estAccessoire(p)) {
    if (c.codeVariante) { delete c.codeVariante; commandesModifieesAuDemarrage = true; }
    return;
  }
  if (c.codeVariante) return;
  const o = p.offres.find(function (item) { return item.libelle === (c.option || c.duree); });
  if (o) { c.codeVariante = o.code; commandesModifieesAuDemarrage = true; }
});
function sauvegarder() {
  fs.writeFileSync(FICHIER_COMMANDES, JSON.stringify(Array.from(commandes.values()), null, 2));
}
if (commandesModifieesAuDemarrage) sauvegarder();

// Journal idempotent des scans reçus (utile quand un agent renvoie sa file hors-ligne).
const FICHIER_SCANS = path.join(__dirname, "scans.json");
const scansTraites = new Map();
if (fs.existsSync(FICHIER_SCANS)) {
  JSON.parse(fs.readFileSync(FICHIER_SCANS, "utf8")).forEach(function (s) { scansTraites.set(s.id, s.resultat); });
}
function sauvegarderScans() {
  fs.writeFileSync(FICHIER_SCANS, JSON.stringify(Array.from(scansTraites, function (entree) {
    return { id: entree[0], resultat: entree[1] };
  }), null, 2));
}

// ---------- 3. Outils ----------
// Transforme 0991234567 / +243991234567 / 991234567 en 243991234567 (ou null si invalide)
function normaliserTelephone(texte) {
  const chiffres = String(texte || "").replace(/\D/g, "");
  let n = null;
  if (/^243\d{9}$/.test(chiffres)) n = chiffres;
  else if (/^0\d{9}$/.test(chiffres)) n = "243" + chiffres.slice(1);
  else if (/^\d{9}$/.test(chiffres)) n = "243" + chiffres;
  return n;
}

// Limite anti-abus : empêche d'envoyer des demandes de paiement en boucle à un numéro
const essais = new Map();
function tropDEssais(cle, max) {
  const maintenant = Date.now();
  const liste = (essais.get(cle) || []).filter(function (t) { return maintenant - t < 10 * 60 * 1000; });
  if (liste.length >= max) { essais.set(cle, liste); return true; }
  liste.push(maintenant);
  essais.set(cle, liste);
  return false;
}

function repondre(res, code, donnees) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(donnees));
}

function lireCorps(req, max) {
  max = max || 10000;
  return new Promise(function (resolve, reject) {
    let texte = "";
    req.on("data", function (morceau) {
      texte += morceau;
      if (texte.length > max) { reject(new Error("trop gros")); req.destroy(); }
    });
    req.on("end", function () {
      try { resolve(texte ? JSON.parse(texte) : {}); } catch (e) { reject(e); }
    });
  });
}

// ---------- 3b. Administration (créer ses produits et ses prix) ----------
const sessionsAdmin = new Map(); // jeton -> date d'expiration

function hash(texte) { return crypto.createHash("sha256").update(String(texte)).digest(); }

function estAdmin(req) {
  const entete = req.headers["authorization"] || "";
  const jeton = entete.replace(/^Bearer\s+/i, "");
  const expire = sessionsAdmin.get(jeton);
  if (!expire || expire < Date.now()) { sessionsAdmin.delete(jeton); return false; }
  return true;
}

// Vérifie la liste envoyée par la page admin et la nettoie
function validerProduits(liste) {
  if (!Array.isArray(liste) || liste.length > 100) return { erreur: "Liste de produits invalide." };
  let prochainId = produits.reduce(function (max, p) { return Math.max(max, p.id); }, 0) + 1;
  const resultat = [];
  const ids = new Set();
  const codes = new Set();
  function estEANValide(code) {
    if (!/^\d{8}$|^\d{13}$/.test(code)) return false;
    const chiffres = code.split("").map(Number);
    const controle = chiffres.pop();
    let somme = 0;
    chiffres.reverse().forEach(function (n, i) { somme += n * (i % 2 === 0 ? 3 : 1); });
    return (10 - somme % 10) % 10 === controle;
  }
  for (const p of liste) {
    const nom = String(p.nom || "").trim();
    const type = String(p.type || "").trim();
    const categorie = String(p.categorie || "").trim();
    if (!nom || nom.length > 50) return { erreur: "Chaque produit doit avoir un nom (50 lettres maximum)." };
    if (type.length > 90) return { erreur: "La description de « " + nom + " » est trop longue (90 lettres maximum)." };
    if (!categorie || categorie.length > 24) return { erreur: "« " + nom + " » doit avoir une catégorie (24 lettres maximum)." };
    if (!Array.isArray(p.offres) || p.offres.length < 1 || p.offres.length > 10) {
      return { erreur: "« " + nom + " » doit avoir entre 1 et 10 options." };
    }
    let image = "";
    if (p.image) {
      if (!/^\/uploads\/[a-f0-9]{16}\.(jpg|png|webp)$/.test(p.image)) return { erreur: "Image invalide pour « " + nom + " »." };
      image = p.image;
    }
    const offres = [];
    for (const o of p.offres) {
      const libelle = String(o.libelle || "").trim();
      const prix = Math.round(Number(o.prix) * 100) / 100;
      let code = String(o.code || "").trim().toUpperCase();
      if (!libelle || libelle.length > 30) return { erreur: "Option invalide pour « " + nom + " » (30 lettres maximum)." };
      if (!(prix > 0 && prix <= 5000)) return { erreur: "Prix invalide pour « " + nom + " » (entre 0,01 et 5000 $)." };
      const offre = { libelle: libelle, prix: prix };
      if (categorie.toLowerCase() === "accessoires") {
        if (!code) code = genererCodeInterne(codes);
        if (!estEANValide(code)) return { erreur: "Code invalide pour « " + nom + " / " + libelle + " ». Utilise un code EAN-8 ou EAN-13 valide." };
        if (codes.has(code)) return { erreur: "Chaque option Accessoires doit avoir un code unique : " + code + "." };
        codes.add(code);
        offre.code = code;
      }
      if (o.jours !== undefined && o.jours !== null && String(o.jours).trim() !== "") {
        const jours = Math.round(Number(o.jours));
        if (!(jours >= 1 && jours <= 3650)) return { erreur: "Nombre de jours invalide pour « " + nom + " » (de 1 à 3650)." };
        offre.jours = jours;
      }
      offres.push(offre);
    }
    const id = Number.isInteger(p.id) && p.id > 0 ? p.id : prochainId++;
    if (ids.has(id)) return { erreur: "Deux produits ne peuvent pas avoir le même identifiant." };
    ids.add(id);
    resultat.push({ id: id, nom: nom, categorie: categorie, type: type, image: image, offres: offres });
  }
  return { produits: resultat };
}

function lireBinaire(req, max) {
  return new Promise(function (resolve, reject) {
    const morceaux = [];
    let taille = 0;
    req.on("data", function (m) {
      taille += m.length;
      if (taille > max) { reject(new Error("trop gros")); req.destroy(); return; }
      morceaux.push(m);
    });
    req.on("end", function () { resolve(Buffer.concat(morceaux)); });
    req.on("error", reject);
  });
}

// Reconnaît le vrai format d'une image d'après ses premiers octets (jamais d'après le nom)
function extensionImage(buf) {
  if (buf.length > 12 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length > 12 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.length > 12 && buf.slice(0, 4).toString() === "RIFF" && buf.slice(8, 12).toString() === "WEBP") return "webp";
  return null;
}

// ---------- 4. Paiement ----------
async function appelFlexpay(methode, url, corps) {
  const reponse = await fetch(url, {
    method: methode,
    headers: {
      "Accept": "application/json",
      "Content-Type": "application/json",
      "Authorization": "Bearer " + TOKEN
    },
    body: methode === "POST" ? JSON.stringify(Object.assign({ merchant: MERCHANT }, corps)) : undefined,
    signal: AbortSignal.timeout(30000)
  });
  return reponse.json();
}

// Envoie la demande de paiement sur le téléphone du client
async function lancerPaiement(cmd) {
  if (MODE === "simulation") {
    // Faux paiement : confirmé après 8 secondes (échec si le numéro finit par 00)
    setTimeout(function () {
      cmd.statut = cmd.telephone.endsWith("00") ? "echec" : "paye";
      cmd.message = cmd.statut === "paye" ? "Paiement simulé" : "Paiement refusé (simulation)";
      sauvegarder();
    }, 8000);
    return;
  }
  const donnees = await appelFlexpay("POST", URL_PAIEMENT + "/paymentService", {
    type: "1",
    amount: cmd.montant,
    currency: DEVISE,
    phone: cmd.telephone,
    reference: cmd.reference,
    callback_url: PUBLIC_URL + "/api/callback"
  });
  if (Number(donnees.code) === 0) {
    cmd.orderNumber = donnees.orderNumber;
    cmd.message = "Demande envoyée";
  } else {
    cmd.statut = "echec";
    cmd.message = donnees.message || "Demande refusée";
  }
  sauvegarder();
}

// Demande à FlexPay l'état réel de la transaction (on ne croit jamais le client)
async function verifier(cmd) {
  if (cmd.statut !== "en_attente" || MODE === "simulation" || !cmd.orderNumber) return;
  const donnees = await appelFlexpay("GET", URL_CHECK + "/check/" + encodeURIComponent(cmd.orderNumber));
  const tx = donnees && donnees.transaction;
  if (Number(donnees.code) === 0 && tx) {
    const etat = Number(tx.status);
    if (etat === 0) { cmd.statut = "paye"; cmd.message = "Paiement confirmé"; }
    else if (etat === 1) { cmd.statut = "echec"; cmd.message = "Paiement refusé ou annulé"; }
    sauvegarder();
  }
}

// Met une commande à jour (vérifie le paiement, expire les demandes trop anciennes)
async function actualiser(cmd) {
  try { await verifier(cmd); } catch (e) { /* on réessaiera au prochain appel */ }
  if (cmd.statut === "en_attente" && Date.now() - cmd.creeLe > 10 * 60 * 1000) {
    cmd.statut = "expire";
    cmd.message = "Aucune confirmation reçue.";
    sauvegarder();
  }
}

// Ce que le client voit de sa commande. Les accès ne sortent QUE si le paiement est confirmé.
function vueAbonnement(cmd) {
  const paye = cmd.statut === "paye";
  const vue = {
    reference: cmd.reference, produit: cmd.produit, option: cmd.option || cmd.duree,
    telephoneMasque: cmd.telephone ? String(cmd.telephone).replace(/\d(?=\d{4})/g, "•") : "",
    montant: cmd.montant, statut: cmd.statut, creeLe: cmd.creeLe,
    categorie: cmd.categorie || "", modePaiement: cmd.modePaiement || "mobile_money",
    livraisonConfirmee: !!cmd.livraisonConfirmee,
    livre: !!cmd.livre && paye, debutLe: cmd.debutLe || null, finLe: cmd.finLe || null
  };
  if (vue.livre && cmd.finLe) {
    const reste = cmd.finLe - Date.now();
    vue.expire = reste <= 0;
    // La date de fin est comprise : « 30 jours » le jour de la livraison, « Dernier jour » le jour de la fin
    vue.joursRestants = Math.max(0, Math.floor(reste / 86400000));
    vue.dernierJour = !vue.expire && vue.joursRestants === 0;
    vue.joursTotal = cmd.debutLe ? Math.max(1, Math.floor((cmd.finLe - cmd.debutLe) / 86400000)) : null;
  }
  if (vue.livre && cmd.acces) vue.acces = cmd.acces;
  return vue;
}

// Ce que l'administrateur voit d'une commande
function vueAdminCommande(c) {
  return {
    reference: c.reference, produit: c.produit, option: c.option || c.duree, montant: c.montant,
    telephone: c.telephone, statut: c.statut, creeLe: c.creeLe, categorie: c.categorie || "",
    modePaiement: c.modePaiement || "mobile_money",
    jours: c.jours || null, livre: !!c.livre, finLe: c.finLe || null, acces: c.acces || {},
    suivi: c.suivi, codeVariante: c.codeVariante || null,
    articleVerifie: !!c.articleVerifie, livraisonConfirmee: !!c.livraisonConfirmee
  };
}

function traiterScan(evenement) {
  const ancien = scansTraites.get(evenement.id);
  if (ancien) return ancien;
  let resultat;
  const cmd = commandes.get(String(evenement.reference || "").toUpperCase());
  if (!cmd) resultat = { id: evenement.id, ok: false, erreur: "Commande introuvable." };
  else if (!estAccessoire({ categorie: cmd.categorie })) resultat = { id: evenement.id, ok: false, erreur: "Le scan de livraison est réservé aux commandes Accessoires." };
  else if (evenement.action === "verifier" && !["paye", "a_payer_livraison"].includes(cmd.statut)) resultat = { id: evenement.id, ok: false, erreur: "La commande n'est pas payable ou livrable." };
  else if (evenement.action === "livrer" && cmd.modePaiement !== "livraison" && cmd.statut !== "paye") resultat = { id: evenement.id, ok: false, erreur: "La commande doit être payée avant la livraison." };
  else if (evenement.action === "verifier") {
    if (!cmd.codeVariante || String(evenement.code || "").trim().toUpperCase() !== cmd.codeVariante) {
      resultat = { id: evenement.id, ok: false, erreur: "Le code ne correspond pas au variant de cette commande." };
    } else {
      cmd.articleVerifie = true;
      cmd.articleVerifieLe = Number(evenement.date) || Date.now();
      sauvegarder();
      resultat = { id: evenement.id, ok: true, action: "verifier", reference: cmd.reference };
    }
  } else if (evenement.action === "livrer") {
    if (!cmd.articleVerifie) resultat = { id: evenement.id, ok: false, erreur: "Scanne d'abord le code du variant commandé." };
    else {
      if (cmd.modePaiement === "livraison") {
        cmd.statut = "paye";
        cmd.message = "Paiement à la livraison confirmé.";
      }
      cmd.livraisonConfirmee = true;
      cmd.livraisonConfirmeeLe = Number(evenement.date) || Date.now();
      sauvegarder();
      resultat = { id: evenement.id, ok: true, action: "livrer", reference: cmd.reference };
    }
  } else resultat = { id: evenement.id, ok: false, erreur: "Action de scan inconnue." };
  scansTraites.set(evenement.id, resultat);
  sauvegarderScans();
  return resultat;
}

// ---------- 5. Routes de l'API ----------
async function api(req, res, url) {
  // Liste des produits (les prix viennent d'ici, jamais du navigateur)
  if (req.method === "GET" && url.pathname === "/api/produits") {
    return repondre(res, 200, { mode: MODE, whatsapp: NUMERO_WHATSAPP, boutique: NOM_BOUTIQUE, produits: produits });
  }

  // Nouvelle commande + demande de paiement
  if (req.method === "POST" && url.pathname === "/api/commande") {
    const corps = await lireCorps(req);
    const produit = produits.find(function (p) { return p.id === corps.produitId; });
    const offre = produit && produit.offres[corps.offre];
    const telephone = normaliserTelephone(corps.telephone);
    if (!offre) return repondre(res, 400, { erreur: "Offre introuvable." });
    if (!telephone) return repondre(res, 400, { erreur: "Numéro invalide. Exemple : 0991234567" });

    const ip = req.socket.remoteAddress;
    if (tropDEssais("ip:" + ip, 6) || tropDEssais("tel:" + telephone, 3)) {
      return repondre(res, 429, { erreur: "Trop d'essais. Réessaie dans quelques minutes." });
    }

    const modePaiement = estAccessoire(produit) ? "livraison" : "mobile_money";
    const cmd = {
      reference: "CMD-" + Date.now().toString(36).toUpperCase() + "-" + crypto.randomBytes(4).toString("hex").toUpperCase(),
      produit: produit.nom,
      categorie: produit.categorie,
      option: offre.libelle,
      montant: offre.prix,
      jours: offre.jours || null,
      codeVariante: estAccessoire(produit) ? offre.code : null,
      modePaiement: modePaiement,
      suivi: crypto.randomBytes(16).toString("hex"),   // lien secret du client (jamais révélé par la référence)
      livre: false,
      telephone: telephone,
      statut: modePaiement === "livraison" ? "a_payer_livraison" : "en_attente",
      message: modePaiement === "livraison" ? "Paiement à remettre à l'agent lors de la livraison." : "",
      creeLe: Date.now()
    };
    commandes.set(cmd.reference, cmd);
    sauvegarder();

    if (modePaiement === "mobile_money") {
      try {
        await lancerPaiement(cmd);
      } catch (e) {
        cmd.statut = "echec";
        cmd.message = "Le service de paiement ne répond pas. Réessaie.";
        sauvegarder();
      }
    }
    return repondre(res, 200, { reference: cmd.reference, statut: cmd.statut, message: cmd.message, suivi: cmd.suivi, modePaiement: cmd.modePaiement });
  }

  // État d'une commande (le navigateur la demande toutes les 3 secondes)
  const m = url.pathname.match(/^\/api\/commande\/([A-Z0-9-]+)$/);
  if (req.method === "GET" && m) {
    const cmd = commandes.get(m[1]);
    if (!cmd) return repondre(res, 404, { erreur: "Commande introuvable." });
    await actualiser(cmd);
    return repondre(res, 200, {
      reference: cmd.reference, statut: cmd.statut, message: cmd.message,
      produit: cmd.produit, categorie: cmd.categorie || "", modePaiement: cmd.modePaiement || "mobile_money",
      livraisonConfirmee: !!cmd.livraisonConfirmee, option: cmd.option || cmd.duree, montant: cmd.montant
    });
  }

  // Page « Mes commandes » : le client ouvre son lien secret
  const ab = url.pathname.match(/^\/api\/abonnement\/([a-f0-9]{32})$/);
  if (req.method === "GET" && ab) {
    const cmd = Array.from(commandes.values()).find(function (c) { return c.suivi === ab[1]; });
    if (!cmd) return repondre(res, 404, { erreur: "Commande introuvable." });
    await actualiser(cmd);
    return repondre(res, 200, vueAbonnement(cmd));
  }

  // Retrouver sa commande depuis un autre appareil : référence + numéro Mobile Money
  if (req.method === "POST" && url.pathname === "/api/abonnement/retrouver") {
    const corps = await lireCorps(req);
    const telephone = normaliserTelephone(corps.telephone);
    const reference = String(corps.reference || "").trim().toUpperCase();
    if (tropDEssais("ret-ip:" + req.socket.remoteAddress, 8) || (telephone && tropDEssais("ret-tel:" + telephone, 6))) {
      return repondre(res, 429, { erreur: "Trop d'essais. Réessaie dans quelques minutes." });
    }
    const cmd = telephone && commandes.get(reference);
    if (!cmd || cmd.telephone !== telephone) {
      return repondre(res, 404, { erreur: "Aucune commande trouvée avec ces informations." });
    }
    return repondre(res, 200, { suivi: cmd.suivi });
  }

  // Confirmation envoyée par FlexPay. Elle n'est PAS fiable seule : on revérifie auprès de FlexPay.
  if (req.method === "POST" && url.pathname === "/api/callback") {
    const corps = await lireCorps(req).catch(function () { return {}; });
    const cmd = commandes.get(corps.reference) ||
      Array.from(commandes.values()).find(function (c) { return c.orderNumber && c.orderNumber === corps.orderNumber; });
    if (cmd) { try { await verifier(cmd); } catch (e) { /* ignoré */ } }
    return repondre(res, 200, { ok: true });
  }

  // ----- Administration -----
  if (url.pathname.startsWith("/api/admin/")) {
    if (MOT_DE_PASSE_ADMIN.length < 8) {
      return repondre(res, 503, { erreur: "Administration désactivée : définis ADMIN_PASSWORD (8 caractères minimum) dans .env." });
    }

    if (req.method === "POST" && url.pathname === "/api/admin/login") {
      if (tropDEssais("login:" + req.socket.remoteAddress, 8)) {
        return repondre(res, 429, { erreur: "Trop d'essais. Réessaie dans quelques minutes." });
      }
      const corps = await lireCorps(req);
      if (!crypto.timingSafeEqual(hash(corps.motDePasse), hash(MOT_DE_PASSE_ADMIN))) {
        return repondre(res, 401, { erreur: "Mot de passe incorrect." });
      }
      const jeton = crypto.randomBytes(24).toString("hex");
      sessionsAdmin.set(jeton, Date.now() + 12 * 3600 * 1000);
      return repondre(res, 200, { jeton: jeton });
    }

    if (!estAdmin(req)) return repondre(res, 401, { erreur: "Connexion requise." });

    if (req.method === "GET" && url.pathname === "/api/admin/produits") {
      return repondre(res, 200, { produits: produits });
    }

    if (req.method === "PUT" && url.pathname === "/api/admin/produits") {
      const corps = await lireCorps(req, 100000);
      const verif = validerProduits(corps.produits);
      if (verif.erreur) return repondre(res, 400, { erreur: verif.erreur });
      produits = verif.produits;
      fs.writeFileSync(FICHIER_PRODUITS, JSON.stringify(produits, null, 2));
      return repondre(res, 200, { produits: produits });
    }

    if (req.method === "POST" && url.pathname === "/api/admin/image") {
      let image;
      try { image = await lireBinaire(req, 1500000); } catch (e) { return repondre(res, 413, { erreur: "Image trop lourde (1,5 Mo maximum)." }); }
      const extension = extensionImage(image);
      if (!extension) return repondre(res, 400, { erreur: "Format non accepté. Utilise une image JPEG, PNG ou WebP." });
      const nom = crypto.randomBytes(8).toString("hex") + "." + extension;
      fs.writeFileSync(path.join(DOSSIER_IMAGES, nom), image);
      return repondre(res, 200, { url: "/uploads/" + nom });
    }

    if (req.method === "GET" && url.pathname === "/api/admin/commandes") {
      const recentes = Array.from(commandes.values())
        .sort(function (a, b) { return b.creeLe - a.creeLe; })
        .slice(0, 50)
        .map(vueAdminCommande);
      return repondre(res, 200, { commandes: recentes });
    }

    if (req.method === "POST" && url.pathname === "/api/admin/scans/synchroniser") {
      const corps = await lireCorps(req, 100000);
      if (!Array.isArray(corps.evenements) || corps.evenements.length > 200) {
        return repondre(res, 400, { erreur: "Lot de scans invalide (200 événements maximum)." });
      }
      const resultats = [];
      for (const ev of corps.evenements) {
        if (!ev || typeof ev.id !== "string" || !/^[a-f0-9-]{16,80}$/i.test(ev.id)) {
          resultats.push({ id: ev && ev.id || "", ok: false, erreur: "Identifiant de scan invalide." });
          continue;
        }
        resultats.push(traiterScan(ev));
      }
      return repondre(res, 200, { resultats: resultats });
    }

    // Livrer / activer une commande payée : accès du client + date de fin
    const act = url.pathname.match(/^\/api\/admin\/commandes\/([A-Z0-9-]+)$/);
    if (req.method === "PUT" && act) {
      const cmd = commandes.get(act[1]);
      if (!cmd) return repondre(res, 404, { erreur: "Commande introuvable." });
      if (cmd.statut !== "paye") return repondre(res, 400, { erreur: "Cette commande n'est pas encore payée." });
      const corps = await lireCorps(req);
      const champs = ["identifiant", "profil", "pin", "note"];
      const acces = {};
      for (const nom of champs) {
        const valeur = String(corps[nom] || "").trim();
        if (valeur.length > 120) return repondre(res, 400, { erreur: "Un champ est trop long (120 caractères maximum)." });
        if (valeur) acces[nom] = valeur;
      }
      let finLe = null;
      if (corps.finLe) {
        const date = String(corps.finLe);
        const morceaux = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
        const verification = morceaux && new Date(Date.UTC(Number(morceaux[1]), Number(morceaux[2]) - 1, Number(morceaux[3])));
        if (!morceaux || verification.getUTCFullYear() !== Number(morceaux[1]) ||
            verification.getUTCMonth() + 1 !== Number(morceaux[2]) || verification.getUTCDate() !== Number(morceaux[3])) {
          return repondre(res, 400, { erreur: "Date de fin invalide." });
        }
        finLe = new Date(date + "T23:59:59").getTime();
      }
      cmd.acces = acces;
      cmd.finLe = finLe;
      if (!cmd.livre) { cmd.livre = true; cmd.livreLe = Date.now(); }
      if (finLe && !cmd.debutLe) cmd.debutLe = Date.now();
      if (!finLe) cmd.debutLe = null;
      sauvegarder();
      return repondre(res, 200, vueAdminCommande(cmd));
    }
  }

  return repondre(res, 404, { erreur: "Introuvable." });
}

// ---------- 6. Fichiers du site (uniquement le dossier public) ----------
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".woff2": "font/woff2",
  ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".ico": "image/x-icon"
};
function fichierStatique(res, chemin) {
  const demande = chemin === "/" ? "/index.html" : chemin;
  const complet = path.normalize(path.join(DOSSIER_PUBLIC, decodeURIComponent(demande)));
  if (!complet.startsWith(DOSSIER_PUBLIC + path.sep)) { res.writeHead(403); return res.end("Interdit"); }
  fs.readFile(complet, function (erreur, contenu) {
    if (erreur) { res.writeHead(404); return res.end("Page introuvable"); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(complet)] || "application/octet-stream" });
    res.end(contenu);
  });
}

// ---------- 7. Démarrage ----------
http.createServer(async function (req, res) {
  const url = new URL(req.url, "http://localhost");
  try {
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    fichierStatique(res, url.pathname);
  } catch (e) {
    console.error(e);
    repondre(res, 500, { erreur: "Erreur du serveur." });
  }
}).listen(PORT, function () {
  console.log("Site : http://localhost:" + PORT + "  (mode : " + MODE + ")");
});

