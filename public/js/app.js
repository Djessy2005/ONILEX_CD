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
    bouton.append(petit, prix);
    bouton.addEventListener("click", function () { ouvrirPaiement(produit, index); });
    options.append(bouton);
  });
  carte.append(options);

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

function construireFiltres() {
  const barre = document.getElementById("filtres");
  barre.innerHTML = "";
  const categories = ["tous"];
  produits.forEach(function (p) { if (!categories.includes(p.categorie)) categories.push(p.categorie); });
  barre.hidden = categories.length < 3;   // inutile s'il n'y a qu'une seule catégorie

  categories.forEach(function (cat) {
    const bouton = document.createElement("button");
    bouton.className = "filtre" + (cat === categorieActive ? " actif" : "");
    bouton.textContent = cat === "tous" ? "Tout" : cat;
    bouton.addEventListener("click", function () {
      categorieActive = cat;
      barre.querySelectorAll(".filtre").forEach(function (b) { b.classList.remove("actif"); });
      bouton.classList.add("actif");
      afficher();
    });
    barre.append(bouton);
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

function ouvrirPaiement(produit, index) {
  choix = { produit: produit, index: index };
  const offre = produit.offres[index];
  const accessoires = String(produit.categorie || "").trim().toLowerCase() === "accessoires";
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
  arreterVerification();
  modale.close();
}
document.getElementById("m-fermer").addEventListener("click", fermerPaiement);
modale.addEventListener("close", arreterVerification);
document.getElementById("m-retour").addEventListener("click", function () { montrer("m-saisie"); });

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
    montrer("m-attente");
    surveiller(donnees.reference);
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

function surveiller(reference) {
  arreterVerification();
  minuteur = setInterval(async function () {
    try {
      const reponse = await fetch("/api/commande/" + encodeURIComponent(reference));
      const cmd = await reponse.json();
      if (cmd.statut === "paye") {
        arreterVerification();
        document.getElementById("m-ref").textContent = cmd.reference;
        const paiementLivraison = cmd.modePaiement === "livraison";
        document.getElementById("m-succes-titre").textContent = paiementLivraison ? "Livraison confirmée" : "Paiement confirmé";
        document.getElementById("m-succes-aide").textContent = paiementLivraison
          ? "Le paiement à la livraison et la remise de ta commande ont été confirmés. Tu peux consulter le suivi ci-dessous."
          : "Suis ta commande, tes accès et le nombre de jours restants sur la page « Mes commandes ».";
        document.getElementById("m-suivi").href = "mon-abonnement.html?c=" + suiviEnCours;
        const message = paiementLivraison
          ? "Bonjour, le paiement à la livraison a été confirmé pour la commande " + cmd.reference + " : " + cmd.produit + ", " + cmd.option + " (" + cmd.montant + " $)."
          : "Bonjour, j’ai payé la commande " + cmd.reference + " : " + cmd.produit + ", " + cmd.option + " (" + cmd.montant + " $).";
        document.getElementById("m-whatsapp").href =
          "https://wa.me/" + numeroWhatsapp + "?text=" + encodeURIComponent(message);
        montrer("m-succes");
      } else if (cmd.statut === "echec" || cmd.statut === "expire") {
        arreterVerification();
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
    numeroWhatsapp = donnees.whatsapp;

    document.title = donnees.boutique;
    document.getElementById("marque").textContent = donnees.boutique;
    document.getElementById("marque-pied").textContent = donnees.boutique;
    document.getElementById("lien-whatsapp").href = "https://wa.me/" + donnees.whatsapp;
    document.getElementById("bandeau-test").hidden = (donnees.mode !== "simulation");

    produits.forEach(function (p) { if (!categoriesConnues.includes(p.categorie)) categoriesConnues.push(p.categorie); });
    construireFiltres();
    afficher();
  } catch (e) {
    conteneur.textContent = "Le serveur ne répond pas. Lance-le avec : node server.js";
  }
}
demarrer();
