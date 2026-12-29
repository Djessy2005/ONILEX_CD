// ---------- 1. Données reçues du serveur ----------
let produits = [];
let numeroWhatsapp = "";
let categorieActive = "tous";
let texteRecherche = "";

const conteneur = document.getElementById("catalogue");
let categoriesConnues = [];

// Une couleur douce par catégorie, pour les produits qui n'ont pas encore de photo
const PALETTE = [
  { fond: "#efeaff", trait: "#5b3df5" },
  { fond: "#ffe9e3", trait: "#e8502d" },
  { fond: "#dff7f1", trait: "#14937a" },
  { fond: "#fff3d1", trait: "#b98200" },
  { fond: "#e0f4fd", trait: "#1b8fb8" }
];
const ICONE_COLIS =
  '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M6 15 24 6l18 9v20L24 44 6 35z"/><path d="M6 15l18 9 18-9M24 24v20"/></svg>';

// ---------- 2. Fabriquer une carte de produit ----------
function estAccessoire(produit) {
  return String(produit.categorie || '').trim().toLowerCase() === 'accessoires';
}

function libellePaiement(produit) {
  return estAccessoire(produit) ? 'Paiement à la livraison' : 'Paiement Mobile Money';
}
let panier = lirePanier();
let commandeStreamingEnCours = panier.some(function (item) { return item.enCours === true && Boolean(item.reference); });
let panierElementActif = "";

function lirePanier() {
  try {
    const valeur = JSON.parse(localStorage.getItem("onilex-panier") || "[]");
    return Array.isArray(valeur) ? valeur.filter(function (item) { return item && item.cle && item.produitId; }) : [];
  } catch (e) { return []; }
}

function enregistrerPanier() {
  try { localStorage.setItem("onilex-panier", JSON.stringify(panier)); } catch (e) { /* le panier reste utilisable pendant cette visite */ }
  afficherPanier();
}

function ajouterAuPanier(produit, index) {
  panier.push({ cle: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), produitId: produit.id, offre: index, enCours: false });
  enregistrerPanier();
  const bouton = document.getElementById("ouvrir-panier");
  bouton.classList.add("panier-ajoute");
  setTimeout(function () { bouton.classList.remove("panier-ajoute"); }, 600);
}

function retirerDuPanier(cle) {
  panier = panier.filter(function (item) { return item.cle !== cle; });
  enregistrerPanier();
}

function afficherPanier() {
  const accessoires = document.getElementById("panier-accessoires");
  const streaming = document.getElementById("panier-streaming");
  if (!accessoires || !streaming) return;
  accessoires.innerHTML = "";
  streaming.innerHTML = "";
  let totalAccessoires = 0;
  let totalStreaming = 0;
  let lignesAccessoires = 0;
  let lignesStreaming = 0;
  panier.forEach(function (item) {
    const produit = produits.find(function (p) { return String(p.id) === String(item.produitId); });
    const offre = produit && produit.offres[item.offre];
    if (!produit || !offre) return;
    const physique = estAccessoire(produit);
    const destination = physique ? accessoires : streaming;
    const ligne = document.createElement("div");
    ligne.className = "ligne-panier";
    const detail = document.createElement("div");
    detail.className = "ligne-panier-detail";
    const nom = document.createElement("strong");
    nom.textContent = produit.nom + " · " + offre.libelle;
    const prix = document.createElement("span");
    prix.textContent = offre.prix + " $";
    detail.append(nom, prix);
    const actions = document.createElement("div");
    actions.className = "ligne-panier-actions";
    const commander = document.createElement("button");
    commander.type = "button";
    commander.className = "petit-panier plein";
    commander.textContent = item.enCours ? "Paiement en cours…" : "Commander";
    commander.disabled = Boolean(item.enCours || commandeStreamingEnCours);
    commander.addEventListener("click", function () { ouvrirPaiement(produit, item.offre, item.cle); });
    const supprimer = document.createElement("button");
    supprimer.type = "button";
    supprimer.className = "petit-panier";
    supprimer.textContent = "Retirer";
    supprimer.addEventListener("click", function () { retirerDuPanier(item.cle); });
    actions.append(commander, supprimer);
    ligne.append(detail, actions);
    destination.append(ligne);
    if (physique) { totalAccessoires += Number(offre.prix) || 0; lignesAccessoires++; }
    else { totalStreaming += Number(offre.prix) || 0; lignesStreaming++; }
  });
  document.getElementById("panier-compteur").textContent = String(panier.length);
  document.getElementById("panier-vide").hidden = panier.length > 0;
  document.getElementById("panier-total-accessoires").textContent = lignesAccessoires ? "Sous-total : " + totalAccessoires + " $" : "Aucun accessoire";
  document.getElementById("panier-total-streaming").textContent = lignesStreaming ? "Sous-total : " + totalStreaming + " $" : "Aucun abonnement";
}
function economieOffre(produit, offre) {
  if (String(produit.categorie || "").trim().toLowerCase() !== "streaming") return 0;
  const mensuelle = produit.offres.find(function (candidate) { return Number(candidate.jours) === 30; });
  const mois = Number(offre.jours) / 30;
  if (!mensuelle || !Number.isFinite(mois) || mois <= 1) return 0;
  return Math.max(0, Math.round((Number(mensuelle.prix) * mois - Number(offre.prix)) * 100) / 100);
}
function creerCarte(produit, position) {
  const carte = document.createElement("article");
  carte.className = "carte";
  carte.style.setProperty("--i", Math.min(position, 12));

  const visuel = document.createElement("div");
  visuel.className = "visuel";
  const couleur = PALETTE[categoriesConnues.indexOf(produit.categorie) % PALETTE.length];
  visuel.style.background = couleur.fond;
  visuel.style.color = couleur.trait;
  if (produit.image) {
    const img = document.createElement("img");
    img.src = produit.image;
    img.alt = produit.nom;
    img.loading = "lazy";
    img.addEventListener("error", function () { img.remove(); visuel.innerHTML = ICONE_COLIS; });
    visuel.append(img);
  } else {
    visuel.innerHTML = ICONE_COLIS;
  }

  const etiquette = document.createElement("p");
  etiquette.className = "etiquette";
  etiquette.textContent = produit.categorie;

  const titre = document.createElement("h2");
  titre.textContent = produit.nom;

  carte.append(visuel, etiquette, titre);

  if (produit.type) {
    const description = document.createElement("p");
    description.className = "description";
    description.textContent = produit.type;
    carte.append(description);
  }

  const options = document.createElement("div");
  options.className = "options";
  produit.offres.forEach(function (offre, index) {
    const bouton = document.createElement("button");
    bouton.className = "option";
    const petit = document.createElement("small");
    petit.textContent = offre.libelle;
    const prix = document.createElement("strong");
    prix.textContent = offre.prix + " $";
    const paiement = document.createElement("span");
    paiement.className = "methode-paiement";
    paiement.textContent = libellePaiement(produit);
    const action = document.createElement("span");
    action.className = "action-panier-option";
    action.textContent = "Ajouter au panier";
    bouton.append(petit, prix, paiement);
    const economie = economieOffre(produit, offre);
    if (economie > 0) {
      const badgeEconomie = document.createElement("span");
      badgeEconomie.className = "badge-economie";
      badgeEconomie.textContent = "Économise " + economie + " $";
      bouton.append(badgeEconomie);
    }
    bouton.append(action);
    bouton.addEventListener("click", function () { ajouterAuPanier(produit, index); });
    options.append(bouton);
  });
  carte.append(options);

  const lienWhatsApp = document.createElement("a");
  lienWhatsApp.className = "wa-produit";
  lienWhatsApp.target = "_blank";
  lienWhatsApp.rel = "noopener";
  const offresTexte = produit.offres.map(function (offre) { return offre.libelle + " : " + offre.prix + " $"; }).join(" / ");
  lienWhatsApp.href = "https://wa.me/" + numeroWhatsapp + "?text=" + encodeURIComponent("Bonjour, je souhaite des informations sur " + produit.nom + " (" + offresTexte + ").");
  lienWhatsApp.textContent = "Commander via WhatsApp";
  carte.append(lienWhatsApp);

  // Inclinaison 3D qui suit la souris (pas au toucher, pour ne pas gêner le défilement)
  carte.addEventListener("pointermove", function (e) {
    if (e.pointerType === "touch") return;
    const r = carte.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    carte.classList.add("survol");
    carte.style.setProperty("--ry", (x * 12) + "deg");
    carte.style.setProperty("--rx", (-y * 12) + "deg");
  });
  carte.addEventListener("pointerleave", function () {
    carte.classList.remove("survol");
    carte.style.setProperty("--ry", "0deg");
    carte.style.setProperty("--rx", "0deg");
  });
  return carte;
}

// ---------- 3. Affichage, filtres et recherche ----------
function afficher() {
  conteneur.innerHTML = "";
  const recherche = texteRecherche.trim().toLowerCase();
  const visibles = produits.filter(function (p) {
    const bonneCategorie = categorieActive === "tous" || p.categorie === categorieActive;
    const bonneRecherche = !recherche || (p.nom + " " + p.type + " " + p.categorie).toLowerCase().includes(recherche);
    return bonneCategorie && bonneRecherche;
  });
  visibles.forEach(function (p, i) { conteneur.append(creerCarte(p, i)); });
  document.getElementById("aucun").hidden = visibles.length > 0;
}

function choisirCategorie(cat) {
  categorieActive = cat;
  document.querySelectorAll(".filtre, .categorie-menu-bouton").forEach(function (bouton) {
    const actif = bouton.dataset.categorie === cat;
    bouton.classList.toggle("actif", actif);
    if (bouton.matches("button")) bouton.setAttribute("aria-pressed", String(actif));
  });
  afficher();
}

function construireFiltres() {
  const barre = document.getElementById("filtres");
  const menu = document.getElementById("menu-categories");
  barre.innerHTML = "";
  menu.innerHTML = "";
  const categories = ["tous"];
  produits.forEach(function (p) { if (!categories.includes(p.categorie)) categories.push(p.categorie); });
  barre.hidden = categories.length < 3;

  categories.forEach(function (cat) {
    const libelle = cat === "tous" ? "Tout" : cat;
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = "filtre" + (cat === categorieActive ? " actif" : "");
    bouton.dataset.categorie = cat;
    bouton.setAttribute("aria-pressed", String(cat === categorieActive));
    bouton.textContent = libelle;
    bouton.addEventListener("click", function () { choisirCategorie(cat); });
    barre.append(bouton);

    const lien = document.createElement("button");
    lien.type = "button";
    lien.className = "categorie-menu-bouton" + (cat === categorieActive ? " actif" : "");
    lien.dataset.categorie = cat;
    lien.setAttribute("aria-pressed", String(cat === categorieActive));
    lien.textContent = libelle;
    lien.addEventListener("click", function () {
      choisirCategorie(cat);
      document.querySelector(".menu-produits").open = false;
      document.getElementById("produits").scrollIntoView({ behavior: "smooth" });
    });
    menu.append(lien);
  });
}
document.getElementById("recherche").addEventListener("input", function (e) {
  texteRecherche = e.target.value;
  afficher();
});

// ---------- 4. Fenêtre de paiement ----------
const modale = document.getElementById("modale");
const champTel = document.getElementById("m-tel");
const boutonPayer = document.getElementById("m-payer");
const zoneErreur = document.getElementById("m-erreur");
const ecrans = ["m-saisie", "m-attente", "m-succes", "m-echec"];

let choix = null;      // { produit, index }
let minuteur = null;   // vérification toutes les 3 secondes
let suiviEnCours = ""; // lien secret de la commande en cours

function montrer(idEcran) {
  ecrans.forEach(function (id) { document.getElementById(id).hidden = (id !== idEcran); });
}

function arreterVerification() {
  clearInterval(minuteur);
  minuteur = null;
}

function ouvrirPaiement(produit, index, panierCle) {
  choix = { produit: produit, index: index };
  const elementPanier = panierCle ? panier.find(function (item) { return item.cle === panierCle; }) : null;
  const panierDialog = document.getElementById("panier");
  if (panierDialog.open) panierDialog.close();
  panierElementActif = elementPanier ? elementPanier.cle : "";
  document.getElementById("m-recu").hidden = true;
  const offre = produit.offres[index];
  const accessoires = estAccessoire(produit);
  document.getElementById("m-titre").textContent = produit.nom;
  document.getElementById("m-resume").textContent = offre.libelle + " : " + offre.prix + " $";
  document.getElementById("m-tel-label").textContent = accessoires ? "Téléphone de contact pour la livraison" : "Numéro Mobile Money";
  document.getElementById("m-tel").placeholder = accessoires ? "Ex : 0991234567" : "Ex : 0991234567";
  document.getElementById("m-saisie-aide").textContent = accessoires
    ? "Tu paieras l’agent à la livraison. Ce numéro sert à te contacter pour remettre la commande."
    : "Tu recevras une demande de paiement Mobile Money sur ce numéro. Valide-la avec ton code PIN.";
  document.getElementById("m-attente-titre").textContent = accessoires ? "Commande enregistrée" : "Regarde ton téléphone";
  document.getElementById("m-attente-aide").textContent = accessoires
    ? "Le paiement se fera à la livraison. La page se mettra à jour après confirmation de l’agent."
    : "Une demande Mobile Money vient d’être envoyée. Saisis ton code PIN pour confirmer. Cette fenêtre se met à jour toute seule.";
  document.querySelector("#m-attente .rond").hidden = accessoires;
  boutonPayer.textContent = accessoires ? "Commander · payer à la livraison" : "Payer " + offre.prix + " $ par Mobile Money";
  zoneErreur.textContent = "";
  montrer("m-saisie");
  modale.showModal();
  champTel.focus();
}

function fermerPaiement() {
  if (commandeStreamingEnCours) return;
  arreterVerification();
  modale.close();
}
document.getElementById("m-fermer").addEventListener("click", fermerPaiement);
modale.addEventListener("cancel", function (event) { if (commandeStreamingEnCours) event.preventDefault(); });
modale.addEventListener("close", arreterVerification);
document.getElementById("m-retour").addEventListener("click", function () { montrer("m-saisie"); });

document.getElementById("ouvrir-panier").addEventListener("click", function () {
  afficherPanier();
  document.getElementById("panier").showModal();
});
document.getElementById("fermer-panier").addEventListener("click", function () { document.getElementById("panier").close(); });

boutonPayer.addEventListener("click", async function () {
  zoneErreur.textContent = "";
  boutonPayer.disabled = true;
  try {
    const reponse = await fetch("/api/commande", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ produitId: choix.produit.id, offre: choix.index, telephone: champTel.value })
    });
    const donnees = await reponse.json();
    if (!reponse.ok) {
      zoneErreur.textContent = donnees.erreur || "Une erreur est survenue.";
      return;
    }
    if (donnees.statut === "echec") {
      afficherEchec(donnees.message);
      return;
    }
    suiviEnCours = donnees.suivi;
    memoriserCommande(donnees.suivi);
    const accessoires = estAccessoire(choix.produit);
    if (accessoires) {
      if (panierElementActif) retirerDuPanier(panierElementActif);
      panierElementActif = "";
      document.getElementById("m-ref").textContent = donnees.reference;
      document.getElementById("m-succes-titre").textContent = "Commande enregistrée";
      document.getElementById("m-succes-aide").textContent = "Le paiement de cet accessoire se fera à la livraison. Tu peux poursuivre avec un autre article dans le panier.";
      document.getElementById("m-suivi").href = "mon-abonnement.html?c=" + donnees.suivi;
      document.getElementById("m-whatsapp").href = "https://wa.me/" + numeroWhatsapp + "?text=" + encodeURIComponent("Bonjour, je viens de commander " + choix.produit.nom + " · " + choix.produit.offres[choix.index].libelle + ". Référence : " + donnees.reference + ".");
      montrer("m-succes");
      return;
    }
    const item = panier.find(function (entree) { return entree.cle === panierElementActif; });
    commandeStreamingEnCours = true;
    if (item) {
      item.enCours = true;
      item.reference = donnees.reference;
      item.suivi = donnees.suivi;
      enregistrerPanier();
    }
    montrer("m-attente");
    surveiller(donnees.reference, panierElementActif);
  } catch (e) {
    zoneErreur.textContent = "Impossible de joindre le serveur. Vérifie ta connexion.";
  } finally {
    boutonPayer.disabled = false;
  }
});
// Garde la commande sur cet appareil pour la retrouver dans « Mes commandes »
function memoriserCommande(suivi) {
  try {
    const liste = JSON.parse(localStorage.getItem("mes-commandes") || "[]");
    liste.unshift({ suivi: suivi });
    localStorage.setItem("mes-commandes", JSON.stringify(liste));
  } catch (e) { /* stockage bloqué : le lien du bouton suffira */ }
}

function afficherEchec(message) {
  document.getElementById("m-echec-msg").textContent = message || "Le paiement n’a pas abouti. Tu peux réessayer.";
  montrer("m-echec");
}

function terminerCommandeStreaming(cle, payee) {
  commandeStreamingEnCours = false;
  if (!cle) { afficherPanier(); return; }
  const item = panier.find(function (entree) { return entree.cle === cle; });
  if (!item) { afficherPanier(); return; }
  if (payee) {
    panier = panier.filter(function (entree) { return entree.cle !== cle; });
  } else {
    item.enCours = false;
    delete item.reference;
    delete item.suivi;
  }
  enregistrerPanier();
}
function surveiller(reference, panierCle) {
  arreterVerification();
  minuteur = setInterval(async function () {
    try {
      const reponse = await fetch("/api/commande/" + encodeURIComponent(reference));
      const cmd = await reponse.json();
      if (cmd.statut === "paye") {
        arreterVerification();
        terminerCommandeStreaming(panierCle, true);
        document.getElementById("m-ref").textContent = cmd.reference;
        const paiementLivraison = cmd.modePaiement === "livraison";
        document.getElementById("m-succes-titre").textContent = paiementLivraison ? "Livraison confirmée" : "Paiement confirmé";
        document.getElementById("m-succes-aide").textContent = paiementLivraison
          ? "Le paiement à la livraison et la remise de ta commande ont été confirmés. Tu peux consulter le suivi ci-dessous."
          : "Suis ta commande, tes accès et le nombre de jours restants sur la page « Mes commandes ».";
        document.getElementById("m-suivi").href = "mon-abonnement.html?c=" + suiviEnCours;
        const lienRecu = document.getElementById("m-recu");
        lienRecu.href = "recu.html?c=" + encodeURIComponent(suiviEnCours);
        lienRecu.hidden = cmd.modePaiement !== "mobile_money";
        const message = paiementLivraison
          ? "Bonjour, le paiement à la livraison a été confirmé pour la commande " + cmd.reference + " : " + cmd.produit + ", " + cmd.option + " (" + cmd.montant + " $)."
          : "Bonjour, j’ai payé la commande " + cmd.reference + " : " + cmd.produit + ", " + cmd.option + " (" + cmd.montant + " $).";
        document.getElementById("m-whatsapp").href =
          "https://wa.me/" + numeroWhatsapp + "?text=" + encodeURIComponent(message);
        if (!modale.open) modale.showModal();
        montrer("m-succes");
      } else if (cmd.statut === "echec" || cmd.statut === "expire") {
        arreterVerification();
        terminerCommandeStreaming(panierCle, false);
        if (!modale.open) modale.showModal();
        afficherEchec(cmd.statut === "expire"
          ? "Aucune confirmation reçue. Si tu as été débité, contacte-nous avec ta référence : " + cmd.reference
          : cmd.message);
      }
    } catch (e) { /* problème réseau passager : on réessaie */ }
  }, 3000);
}

// ---------- 5. Chargement de la page ----------
async function demarrer() {
  try {
    const reponse = await fetch("/api/produits");
    const donnees = await reponse.json();
    produits = donnees.produits;
    window.dispatchEvent(new CustomEvent("onilex:catalogue", { detail: produits }));
    numeroWhatsapp = donnees.whatsapp;

    document.title = donnees.boutique;
    document.getElementById("marque-nom").textContent = donnees.boutique;
    document.getElementById("marque").setAttribute("aria-label", donnees.boutique + ", accueil");
    document.getElementById("marque-pied").textContent = donnees.boutique;
    document.getElementById("lien-whatsapp").href = "https://wa.me/" + donnees.whatsapp;
    document.getElementById("bandeau-test").hidden = (donnees.mode !== "simulation");

    produits.forEach(function (p) { if (!categoriesConnues.includes(p.categorie)) categoriesConnues.push(p.categorie); });
    construireFiltres();
    afficher();
    afficherPanier();
    const enCours = panier.find(function (item) { return item.enCours && item.reference && item.suivi; });
    if (enCours) {
      suiviEnCours = enCours.suivi;
      document.getElementById("m-attente-titre").textContent = "Vérification du paiement";
      document.getElementById("m-attente-aide").textContent = "La commande streaming est encore en cours de confirmation.";
      montrer("m-attente");
      modale.showModal();
      surveiller(enCours.reference, enCours.cle);
    }
  } catch (e) {
    conteneur.textContent = "Le serveur ne répond pas. Lance-le avec : node server.js";
  }
}
demarrer();

function animerFondsHero() {
  const hero = document.querySelector(".hero");
  const fonds = hero ? Array.from(hero.querySelectorAll(".hero-fond")) : [];
  if (fonds.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let actif = 0;
  window.setInterval(function () {
    fonds[actif].classList.remove("actif");
    actif = (actif + 1) % fonds.length;
    fonds[actif].classList.add("actif");
    hero.classList.toggle("hero-texte-clair", actif === 4);
  }, 3500);
}
animerFondsHero();
