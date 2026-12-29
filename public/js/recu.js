(function () {
  "use strict";

  const token = new URLSearchParams(window.location.search).get("c") || "";
  const chargement = document.getElementById("recu-chargement");
  const erreur = document.getElementById("recu-erreur");
  const panneau = document.getElementById("recu");

  function afficherErreur(message) {
    chargement.hidden = true;
    erreur.textContent = message;
    erreur.hidden = false;
  }

  function statutLisible(statut) {
    const libelles = {
      paye: "Paiement confirmé",
      en_attente: "Paiement en attente",
      echec: "Paiement refusé",
      expire: "Commande expirée",
      a_payer_livraison: "Paiement à la livraison"
    };
    return libelles[statut] || "Statut indisponible";
  }

  async function charger() {
    if (!/^[a-f0-9]{32}$/i.test(token)) {
      afficherErreur("Le lien du reçu est invalide. Ouvre le lien reçu après le paiement.");
      return;
    }
    try {
      const reponses = await Promise.all([
        fetch("/api/abonnement/" + encodeURIComponent(token)),
        fetch("/api/produits")
      ]);
      const commande = await reponses[0].json();
      const boutique = await reponses[1].json();
      if (!reponses[0].ok || !reponses[1].ok) throw new Error(commande.erreur || "Impossible de charger le reçu.");
      if (String(commande.categorie || "").toLowerCase() !== "streaming") {
        throw new Error("Ce reçu est réservé aux commandes Streaming.");
      }
      if (commande.statut !== "paye") {
        throw new Error("Le reçu sera disponible après confirmation du paiement Mobile Money.");
      }

      document.title = "Reçu " + commande.reference + " · ONILEX_SHOP";
      document.getElementById("recu-boutique").textContent = boutique.boutique || "ONILEX_SHOP";
      document.getElementById("recu-statut").textContent = statutLisible(commande.statut);
      document.getElementById("recu-reference").textContent = commande.reference;
      document.getElementById("recu-date").textContent = new Intl.DateTimeFormat("fr-CD", { dateStyle: "long", timeStyle: "short" }).format(new Date(commande.creeLe));
      document.getElementById("recu-produit").textContent = commande.produit || "Abonnement Streaming";
      document.getElementById("recu-offre").textContent = commande.option || "—";
      document.getElementById("recu-paiement").textContent = "Mobile Money";
      document.getElementById("recu-telephone").textContent = commande.telephoneMasque || "Non renseigné";
      document.getElementById("recu-montant").textContent = Number(commande.montant).toFixed(2) + " $";

      const lienSuivi = new URL("mon-abonnement.html?c=" + encodeURIComponent(token), window.location.href).href;
      const ancreSuivi = document.getElementById("recu-lien-suivi");
      ancreSuivi.href = lienSuivi;
      ancreSuivi.textContent = lienSuivi;
      document.getElementById("recu-commande").href = lienSuivi;
      if (boutique.whatsapp) {
        const message = "Bonjour, j’ai une question sur le reçu " + commande.reference + ".";
        document.getElementById("recu-contact").href = "https://wa.me/" + boutique.whatsapp + "?text=" + encodeURIComponent(message);
        document.getElementById("recu-contact").target = "_blank";
        document.getElementById("recu-contact").rel = "noopener";
      }
      chargement.hidden = true;
      panneau.hidden = false;
    } catch (e) {
      afficherErreur(e.message || "Le reçu n’a pas pu être chargé.");
    }
  }

  document.getElementById("recu-imprimer").addEventListener("click", function () { window.print(); });
  charger();
})();
