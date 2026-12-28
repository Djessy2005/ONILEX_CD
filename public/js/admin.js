// ---------- État de la page ----------
let jeton = sessionStorage.getItem("jeton-admin") || "";
let produits = [];         // copie modifiable de la liste des produits
let modifie = false;       // des changements ne sont pas encore enregistrés

const el = function (id) { return document.getElementById(id); };

// Appel du serveur avec le jeton de connexion
async function appel(methode, url, corps) {
  const reponse = await fetch(url, {
    method: methode,
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + jeton },
    body: corps ? JSON.stringify(corps) : undefined
  });
  const donnees = await reponse.json();
  if (reponse.status === 401 && url !== "/api/admin/login") { deconnecter(); }
  if (!reponse.ok) throw new Error(donnees.erreur || "Erreur.");
  return donnees;
}

function deconnecter() {
  jeton = "";
  sessionStorage.removeItem("jeton-admin");
  el("editeur").hidden = true;
  el("barre").hidden = true;
  el("btn-deconnexion").hidden = true;
  el("connexion").hidden = false;
}
el("btn-deconnexion").addEventListener("click", deconnecter);

function message(texte, classe) {
  const etat = el("etat");
  etat.textContent = texte;
  etat.className = classe || "";
}

// ---------- Connexion ----------
async function seConnecter() {
  el("erreur-connexion").textContent = "";
  el("btn-connexion").disabled = true;
  try {
    const donnees = await appel("POST", "/api/admin/login", { motDePasse: el("mdp").value });
    jeton = donnees.jeton;
    sessionStorage.setItem("jeton-admin", jeton);
    el("mdp").value = "";
    await ouvrirEditeur();
  } catch (e) {
    el("erreur-connexion").textContent = e.message;
  } finally {
    el("btn-connexion").disabled = false;
  }
}
el("btn-connexion").addEventListener("click", seConnecter);
el("mdp").addEventListener("keydown", function (e) { if (e.key === "Enter") seConnecter(); });

async function ouvrirEditeur() {
  const donnees = await appel("GET", "/api/admin/produits");
  produits = donnees.produits;
  modifie = false;
  el("connexion").hidden = true;
  el("editeur").hidden = false;
  el("barre").hidden = false;
  el("btn-deconnexion").hidden = false;
  message("");
  dessiner();
  chargerCommandes();
}

// ---------- Dessin de la liste de produits ----------
function champ(valeur, placeholder, onchange, extra) {
  const c = document.createElement("input");
  c.className = "champ" + (extra ? " " + extra : "");
  c.value = valeur;
  c.placeholder = placeholder;
  c.addEventListener("input", function () { onchange(c.value); signalerChangement(); });
  return c;
}

function signalerChangement() {
  modifie = true;
  message("Changements non enregistrés", "");
}

function dessiner() {
  const liste = el("liste");
  liste.innerHTML = "";
  produits.forEach(function (p, i) { liste.append(carteProduit(p, i)); });
  mettreAJourCategories();
}

// Suggestions de catégories déjà utilisées
function mettreAJourCategories() {
  let d = el("liste-categories");
  if (!d) { d = document.createElement("datalist"); d.id = "liste-categories"; document.body.append(d); }
  d.innerHTML = "";
  const vues = [];
  produits.forEach(function (p) {
    const c = (p.categorie || "").trim();
    if (c && !vues.includes(c)) vues.push(c);
  });
  vues.forEach(function (c) { const o = document.createElement("option"); o.value = c; d.append(o); });
}

function sousTitre(texte) {
  const t = document.createElement("p");
  t.className = "sous-titre";
  t.textContent = texte;
  return t;
}

// Réduit la photo dans le navigateur (900 px max) avant l'envoi : plus rapide et plus léger
function reduireImage(fichier) {
  return new Promise(function (resolve, reject) {
    const url = URL.createObjectURL(fichier);
    const img = new Image();
    img.onload = function () {
      const max = 900;
      const echelle = Math.min(1, max / Math.max(img.width, img.height));
      const toile = document.createElement("canvas");
      toile.width = Math.round(img.width * echelle);
      toile.height = Math.round(img.height * echelle);
      const ctx = toile.getContext("2d");
      ctx.fillStyle = "#fff";                       // fond blanc pour les PNG transparents
      ctx.fillRect(0, 0, toile.width, toile.height);
      ctx.drawImage(img, 0, 0, toile.width, toile.height);
      URL.revokeObjectURL(url);
      toile.toBlob(function (blob) { blob ? resolve(blob) : reject(new Error("Image illisible.")); }, "image/jpeg", 0.85);
    };
    img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("Ce fichier n'est pas une image lisible.")); };
    img.src = url;
  });
}

async function envoyerImage(fichier) {
  const blob = await reduireImage(fichier);
  const reponse = await fetch("/api/admin/image", {
    method: "POST",
    headers: { "Content-Type": "image/jpeg", "Authorization": "Bearer " + jeton },
    body: blob
  });
  const donnees = await reponse.json();
  if (!reponse.ok) throw new Error(donnees.erreur || "Envoi impossible.");
  return donnees.url;
}

function carteProduit(p, i) {
  const carte = document.createElement("article");
  carte.className = "bloc produit";

  // ----- Photo -----
  const photo = document.createElement("div");
  photo.className = "photo";
  const apercu = document.createElement("div");
  apercu.className = "apercu";
  if (p.image) {
    const img = document.createElement("img");
    img.src = p.image;
    img.alt = "";
    apercu.append(img);
  } else {
    apercu.textContent = "Pas de photo";
  }
  const fichier = document.createElement("input");
  fichier.type = "file";
  fichier.accept = "image/*";
  fichier.hidden = true;
  fichier.addEventListener("change", async function () {
    if (!fichier.files[0]) return;
    message("Envoi de la photo…", "");
    try {
      p.image = await envoyerImage(fichier.files[0]);
      signalerChangement();
      dessiner();
    } catch (e) {
      message(e.message, "ko");
    }
  });
  const choisir = document.createElement("button");
  choisir.className = "petit";
  choisir.textContent = p.image ? "Changer la photo" : "Ajouter une photo";
  choisir.addEventListener("click", function () { fichier.click(); });
  photo.append(apercu, choisir, fichier);
  if (p.image) {
    const retirerPhoto = document.createElement("button");
    retirerPhoto.className = "petit";
    retirerPhoto.textContent = "Retirer la photo";
    retirerPhoto.addEventListener("click", function () { p.image = ""; signalerChangement(); dessiner(); });
    photo.append(retirerPhoto);
  }

  // ----- Champs -----
  const champs = document.createElement("div");
  champs.className = "champs";

  const haut = document.createElement("div");
  haut.className = "ligne-haut";
  haut.append(champ(p.nom, "Nom du produit", function (v) { p.nom = v; }, "nom"));
  const categorie = champ(p.categorie, "Catégorie (ex : Accessoires)", function (v) { p.categorie = v; });
  categorie.setAttribute("list", "liste-categories");
  haut.append(categorie);

  const description = champ(p.type, "Description courte (facultatif)", function (v) { p.type = v; });

  // ----- Options et prix -----
  const options = document.createElement("div");
  options.className = "options-admin";
  p.offres.forEach(function (o, j) {
    const ligne = document.createElement("div");
    ligne.className = "offre-admin";
    ligne.append(champ(o.libelle, "Option (ex : 1 mois, Noir, Taille M)", function (v) { o.libelle = v; }));

    const zonePrix = document.createElement("div");
    zonePrix.className = "prix-champ";
    const prix = champ(o.prix, "Prix", function (v) { o.prix = v.replace(",", "."); });
    prix.setAttribute("inputmode", "decimal");
    const dollar = document.createElement("span");
    dollar.textContent = "$";
    zonePrix.append(prix, dollar);
    ligne.append(zonePrix);

    const jours = champ(o.jours || "", "Jours", function (v) { o.jours = v; });
    jours.setAttribute("inputmode", "numeric");
    jours.title = "Durée en jours (facultatif). Sert au compte à rebours que le client voit. Ex : 30 pour un mois.";
    ligne.append(jours);

    const retirer = document.createElement("button");
    retirer.className = "petit";
    retirer.textContent = "Retirer";
    retirer.setAttribute("aria-label", "Retirer l’option " + (o.libelle || ""));
    retirer.addEventListener("click", function () {
      if (p.offres.length === 1) { message("Un produit doit garder au moins une option.", "ko"); return; }
      p.offres.splice(j, 1);
      signalerChangement();
      dessiner();
    });
    ligne.append(retirer);
    options.append(ligne);
  });

  // ----- Boutons du produit -----
  const actions = document.createElement("div");
  actions.className = "actions-produit";
  const ajouterOption = document.createElement("button");
  ajouterOption.className = "petit";
  ajouterOption.textContent = "+ Ajouter une option";
  ajouterOption.addEventListener("click", function () {
    if (p.offres.length >= 10) { message("10 options maximum par produit.", "ko"); return; }
    p.offres.push({ libelle: "", prix: "", jours: "" });
    signalerChangement();
    dessiner();
  });
  const supprimer = document.createElement("button");
  supprimer.className = "petit danger";
  supprimer.textContent = "Supprimer ce produit";
  supprimer.addEventListener("click", function () {
    if (!confirm("Supprimer « " + (p.nom || "ce produit") + " » ?")) return;
    produits.splice(i, 1);
    signalerChangement();
    dessiner();
  });
  actions.append(ajouterOption, supprimer);

  champs.append(haut, description, sousTitre("Options, prix et durée en jours (pour le compte à rebours)"), options, actions);
  carte.append(photo, champs);
  return carte;
}

el("btn-ajout").addEventListener("click", function () {
  const derniere = produits.length ? produits[produits.length - 1].categorie : "";
  produits.push({ nom: "", categorie: derniere || "", type: "", image: "", offres: [{ libelle: "", prix: "" }] });
  signalerChangement();
  dessiner();
  const champs = document.querySelectorAll(".produit .nom");
  champs[champs.length - 1].focus();
});

// ---------- Enregistrement ----------
el("btn-enregistrer").addEventListener("click", async function () {
  el("btn-enregistrer").disabled = true;
  message("Enregistrement…", "");
  try {
    const donnees = await appel("PUT", "/api/admin/produits", { produits: produits });
    produits = donnees.produits;
    modifie = false;
    dessiner();
    message("Enregistré. Le site est à jour.", "ok");
  } catch (e) {
    message(e.message, "ko");
  } finally {
    el("btn-enregistrer").disabled = false;
  }
});

window.addEventListener("beforeunload", function (e) {
  if (modifie) { e.preventDefault(); e.returnValue = ""; }
});

// ---------- Dernières commandes ----------
const NOMS_STATUTS = { en_attente: "En attente", paye: "Payé", echec: "Échec", expire: "Expiré" };
let commandesAdmin = [];

function joursRestants(finLe) {
  return Math.floor((finLe - Date.now()) / 86400000);   // la date de fin est comprise
}

async function chargerCommandes() {
  let table = el("table-commandes");
  if (!table) { table = document.createElement("table"); table.id = "table-commandes"; document.querySelector(".defile").append(table); document.querySelector(".commandes .vide")?.remove(); }
  table.innerHTML = "";
  try {
    const donnees = await appel("GET", "/api/admin/commandes");
    commandesAdmin = donnees.commandes;
    const aLivrer = commandesAdmin.filter(function (c) { return c.statut === "paye" && !c.livre; }).length;
    el("a-livrer").hidden = aLivrer === 0;
    el("a-livrer").textContent = aLivrer + " à livrer";

    if (commandesAdmin.length === 0) {
      const p = document.createElement("p");
      p.className = "vide";
      p.textContent = "Aucune commande pour le moment.";
      table.replaceWith(p);
      return;
    }
    const entete = table.insertRow();
    ["Date", "Référence", "Produit", "Option", "Montant", "Téléphone", "Statut", "Reste", ""].forEach(function (t) {
      const th = document.createElement("th");
      th.textContent = t;
      entete.append(th);
    });
    commandesAdmin.forEach(function (c) {
      const l = table.insertRow();
      const date = new Date(c.creeLe).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
      [date, c.reference, c.produit, c.option, c.montant + " $", "+" + c.telephone].forEach(function (t) {
        l.insertCell().textContent = t;
      });
      const st = l.insertCell();
      st.textContent = NOMS_STATUTS[c.statut] || c.statut;
      st.className = c.statut;

      const reste = l.insertCell();
      if (c.statut !== "paye") reste.textContent = "";
      else if (!c.livre) { reste.textContent = "À livrer"; reste.className = "a-livrer-txt"; }
      else if (c.finLe) {
        const j = joursRestants(c.finLe);
        const fini = c.finLe <= Date.now();
        reste.textContent = fini ? "Expiré" : (j > 0 ? j + " j" : "Dernier jour");
        if (j <= 3) reste.className = "a-livrer-txt";
      } else reste.textContent = "Livré";

      const action = l.insertCell();
      if (c.statut === "paye") {
        const b = document.createElement("button");
        b.className = "petit" + (c.livre ? "" : " plein");
        b.textContent = c.livre ? "Modifier" : "Livrer";
        b.addEventListener("click", function () { ouvrirLivraison(c); });
        action.append(b);
      }
    });
  } catch (e) { /* ignoré */ }
}

// ---------- Livrer une commande ----------
const dlg = el("livraison");
let commandeEnCours = null;

function ouvrirLivraison(c) {
  commandeEnCours = c;
  el("l-titre").textContent = c.livre ? "Modifier la livraison" : "Livrer la commande";
  el("l-resume").textContent = c.produit + ", " + c.option + " • +" + c.telephone + " • " + c.reference;
  el("l-identifiant").value = c.acces.identifiant || "";
  el("l-profil").value = c.acces.profil || "";
  el("l-pin").value = c.acces.pin || "";
  el("l-note").value = c.acces.note || "";
  // date de fin : celle enregistrée, sinon aujourd'hui + nombre de jours de l'offre
  let fin = c.finLe ? new Date(c.finLe) : (c.jours ? new Date(Date.now() + c.jours * 86400000) : null);
  el("l-fin").value = fin ? fin.getFullYear() + "-" + String(fin.getMonth() + 1).padStart(2, "0") + "-" + String(fin.getDate()).padStart(2, "0") : "";
  el("l-erreur").textContent = "";
  el("l-ok").textContent = c.livre ? "Enregistrer" : "Enregistrer et livrer";
  dlg.showModal();
}
el("l-fermer").addEventListener("click", function () { dlg.close(); });

el("l-ok").addEventListener("click", async function () {
  el("l-erreur").textContent = "";
  el("l-ok").disabled = true;
  try {
    await appel("PUT", "/api/admin/commandes/" + encodeURIComponent(commandeEnCours.reference), {
      identifiant: el("l-identifiant").value,
      profil: el("l-profil").value,
      pin: el("l-pin").value,
      note: el("l-note").value,
      finLe: el("l-fin").value
    });
    dlg.close();
    chargerCommandes();
  } catch (e) {
    el("l-erreur").textContent = e.message;
  } finally {
    el("l-ok").disabled = false;
  }
});

el("l-lien").addEventListener("click", function () {
  const lien = location.origin + "/mon-abonnement.html?c=" + commandeEnCours.suivi;
  const fini = function () { el("l-lien").textContent = "Lien copié"; setTimeout(function () { el("l-lien").textContent = "Copier le lien du client"; }, 1500); };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(lien).then(fini);
  else { window.prompt("Copie ce lien :", lien); }
});

// ---------- Démarrage ----------
if (jeton) { ouvrirEditeur().catch(deconnecter); }
