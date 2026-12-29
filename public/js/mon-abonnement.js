// Page « Mes commandes » : affiche les jours restants et les accès de chaque commande.
const CLE = "mes-commandes";
let numeroWhatsapp = "";

// ---------- Commandes mémorisées sur cet appareil ----------
function lireMemoire() {
  try { return JSON.parse(localStorage.getItem(CLE) || "[]"); } catch (e) { return []; }
}
function ecrireMemoire(liste) {
  try { localStorage.setItem(CLE, JSON.stringify(liste)); } catch (e) { /* stockage bloqué */ }
}
function memoriser(suivi) {
  const liste = lireMemoire();
  if (!liste.some(function (c) { return c.suivi === suivi; })) {
    liste.unshift({ suivi: suivi });
    ecrireMemoire(liste);
  }
}

// Lien reçu par WhatsApp ou après paiement : ?c=...
const params = new URLSearchParams(location.search);
if (/^[a-f0-9]{32}$/.test(params.get("c") || "")) {
  memoriser(params.get("c"));
  history.replaceState(null, "", location.pathname);   // on retire le code secret de la barre d'adresse
}

// ---------- Outils d'affichage ----------
function el(tag, classe, texte) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texte !== undefined) e.textContent = texte;
  return e;
}
function dateLongue(ms) {
  return new Date(ms).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}
function pluriel(n, mot) { return n + " " + mot + (n > 1 ? "s" : ""); }

function copierTexte(texte, bouton) {
  const fini = function () {
    bouton.textContent = "Copié";
    setTimeout(function () { bouton.textContent = "Copier"; }, 1500);
  };
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(texte).then(fini);
  } else {
    const zone = document.createElement("textarea");
    zone.value = texte;
    document.body.append(zone);
    zone.select();
    document.execCommand("copy");
    zone.remove();
    fini();
  }
}

// ---------- Une carte de commande ----------
function creerCarte(a) {
  const carte = el("article", "abo");

  // En-tête : nom + badge d'état
  const haut = el("div", "abo-haut");
  const titres = el("div");
  titres.append(el("h2", "", a.produit), el("p", "abo-detail", a.option + " • " + a.montant + " $ • " + a.reference));

  let badge = el("span", "badge", "");
  const payee = a.statut === "paye";
  let classeCompte = "";
  if (a.statut === "a_payer_livraison") { badge.textContent = "Paiement à la livraison"; badge.classList.add("attente"); }
  else if (a.statut === "en_attente") { badge.textContent = "Paiement Mobile Money en attente"; badge.classList.add("attente"); }
  else if (!payee) { badge.textContent = "Paiement non abouti"; badge.classList.add("fini"); }
  else if (a.categorie === "Accessoires" && a.livraisonConfirmee) { badge.textContent = "Livré"; badge.classList.add("actif"); }
  else if (!a.livre) { badge.textContent = "En préparation"; badge.classList.add("attente"); }
  else if (a.finLe && a.expire) { badge.textContent = "Expiré"; badge.classList.add("fini"); classeCompte = "fini"; }
  else if (a.finLe && a.joursRestants <= 3) { badge.textContent = "Expire bientôt"; badge.classList.add("bientot"); classeCompte = "bientot"; }
  else if (a.finLe) { badge.textContent = "Actif"; badge.classList.add("actif"); }
  else { badge.textContent = "Livré"; badge.classList.add("actif"); }
  haut.append(titres, badge);
  carte.append(haut);

  // Compte à rebours
  if (payee && a.livre && a.finLe) {
    const compte = el("div", "compte " + classeCompte);
    const chiffre = el("div", "compte-chiffre");
    if (a.expire) {
      chiffre.append(el("strong", "", "0"), el("span", "", "jour restant"));
    } else if (a.dernierJour) {
      chiffre.append(el("strong", "", "Dernier"), el("span", "", "jour"));
    } else {
      chiffre.append(el("strong", "", String(a.joursRestants)), el("span", "", a.joursRestants > 1 ? "jours restants" : "jour restant"));
    }
    const barre = el("div", "barre-jours");
    const rempli = el("i");
    const total = a.joursTotal || Math.max(a.joursRestants, 1);
    rempli.style.width = Math.max(0, Math.min(100, (a.joursRestants / total) * 100)) + "%";
    barre.append(rempli);
    compte.append(chiffre, barre, el("p", "compte-fin", (a.expire ? "Terminé le " : "Fin le ") + dateLongue(a.finLe)));
    carte.append(compte);
  }

  // Accès
  if (payee && a.livre && a.acces && Object.keys(a.acces).length) {
    const bloc = el("div", "acces");
    [["identifiant", "Email / identifiant"], ["profil", "Ton profil"], ["pin", "Code PIN / mot de passe"], ["note", "Note"]].forEach(function (c) {
      if (!a.acces[c[0]]) return;
      const ligne = el("div", "acces-ligne");
      const texte = el("div");
      texte.append(el("small", "", c[1]), el("strong", "", a.acces[c[0]]));
      ligne.append(texte);
      if (c[0] !== "note") {
        const copier = el("button", "copier", "Copier");
        copier.addEventListener("click", function () { copierTexte(a.acces[c[0]], copier); });
        ligne.append(copier);
      }
      bloc.append(ligne);
    });
    carte.append(bloc);
  }

  // Messages et actions
  const actions = el("div", "abo-actions");
  const lienWa = function (texte, classe, message) {
    const l = el("a", "payer " + classe, texte);
    l.href = "https://wa.me/" + numeroWhatsapp + "?text=" + encodeURIComponent(message);
    l.target = "_blank";
    l.rel = "noopener";
    return l;
  };
  if (a.statut === "a_payer_livraison") {
    carte.append(el("p", "message", "Commande enregistrée. Prévois " + a.montant + " $ à remettre à l’agent lors de la livraison."));
  } else if (a.statut === "en_attente") {
    carte.append(el("p", "message", "Valide la demande de paiement reçue sur ton téléphone. Cette page se met à jour toute seule."));
  } else if (!payee) {
    carte.append(el("p", "message", "Le paiement n’a pas abouti. Tu peux recommencer depuis la boutique."));
    const r = el("a", "payer", "Retourner à la boutique");
    r.href = "/#produits";
    actions.append(r);
  } else if (a.categorie === "Accessoires" && a.livraisonConfirmee) {
    carte.append(el("p", "message", "Paiement reçu à la livraison et remise de la commande confirmés."));
    actions.append(lienWa("Besoin d’aide ?", "contour", "Bonjour, j’ai une question sur ma commande " + a.reference + "."));
  } else if (!a.livre) {
    carte.append(el("p", "message", "Paiement reçu, merci ! Ta commande est en préparation. On te prévient sur WhatsApp dès qu’elle est prête."));
    actions.append(lienWa("Nous écrire sur WhatsApp", "contour", "Bonjour, ma commande " + a.reference + " est-elle prête ?"));
  } else {
    if (a.expire) {
      const r = el("a", "payer", "Renouveler");
      r.href = "/#produits";
      actions.append(r);
    }
    actions.append(lienWa("Besoin d’aide ?", "contour", "Bonjour, j’ai besoin d’aide pour ma commande " + a.reference + "."));
  }
  if (actions.children.length) carte.append(actions);
  return carte;
}

// ---------- Chargement ----------
let minuteur = null;
async function charger() {
  const liste = document.getElementById("liste");
  const memoire = lireMemoire();
  document.getElementById("vide").hidden = memoire.length > 0;

  const resultats = await Promise.all(memoire.map(function (c) {
    return fetch("/api/abonnement/" + c.suivi)
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return undefined; });
  }));

  liste.innerHTML = "";
  let enAttente = false;
  const gardees = [];
  resultats.forEach(function (a, i) {
    if (a === null) return;                       // commande inconnue : on l'oublie
    gardees.push(memoire[i]);
    if (a === undefined) return;                  // réseau coupé : on garde sans afficher
    if (a.statut === "en_attente") enAttente = true;
    liste.append(creerCarte(a));
  });
  if (gardees.length !== memoire.length) {
    ecrireMemoire(gardees);
    document.getElementById("vide").hidden = gardees.length > 0;
  }
  clearTimeout(minuteur);
  if (enAttente) minuteur = setTimeout(charger, 5000);
}

// ---------- Retrouver une commande ----------
document.getElementById("r-ok").addEventListener("click", async function () {
  const erreur = document.getElementById("r-erreur");
  erreur.textContent = "";
  try {
    const reponse = await fetch("/api/abonnement/retrouver", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reference: document.getElementById("r-ref").value, telephone: document.getElementById("r-tel").value })
    });
    const donnees = await reponse.json();
    if (!reponse.ok) { erreur.textContent = donnees.erreur || "Erreur."; return; }
    memoriser(donnees.suivi);
    document.getElementById("r-ref").value = "";
    document.getElementById("r-tel").value = "";
    charger();
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (e) {
    erreur.textContent = "Impossible de joindre le serveur.";
  }
});

(async function demarrer() {
  try {
    const r = await fetch("/api/produits");
    const d = await r.json();
    numeroWhatsapp = d.whatsapp;
    document.title = "Mes commandes · " + d.boutique;
  } catch (e) { /* ignoré */ }
  charger();
})();
