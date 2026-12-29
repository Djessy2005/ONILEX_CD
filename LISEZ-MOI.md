# Boutique en ligne : Streaming par Mobile Money, Accessoires à la livraison

## Lancer le site (mode test, sans compte ni argent)
1. Installe Node.js (version 18 ou plus) : https://nodejs.org
2. Copie `.env.example` en `.env` (garde `PAYMENT_MODE=simulation`) et choisis ton mot de passe
   admin : `ADMIN_PASSWORD=` (8 caractères minimum).
3. Dans le dossier, lance : `node server.js`
4. Ouvre http://localhost:3000

En mode test, le paiement est confirmé au bout de 8 secondes.
Un numéro qui finit par `00` simule un paiement refusé.

## Passer aux vrais paiements
1. Ouvre un compte marchand chez un agrégateur de paiement de la RDC (par exemple FlexPay,
   https://flexpay.cd). Il te donne un code marchand (`merchant`) et un jeton (`token`).
2. Dans `.env` : `PAYMENT_MODE=live`, puis `FLEXPAY_MERCHANT` et `FLEXPAY_TOKEN`.
3. Mets le site en ligne sur une adresse publique en https et renseigne-la dans `PUBLIC_URL`.
   FlexPay y envoie la confirmation de paiement.
4. Vérifie les adresses de l'API dans `server.js` avec la documentation FlexPay.

## Ce que voit ton client
- Après le paiement, un bouton **Voir ma commande** ouvre la page « Mes commandes ».
- Il y trouve ses accès (email, profil, code PIN, avec bouton Copier) et le **nombre de jours restants**.
- La commande reste enregistrée sur son téléphone. S'il change d'appareil, il la retrouve avec sa référence et le numéro de téléphone donné lors de la commande.

## Livrer une commande payée (admin)
1. Sur `/admin.html`, en bas, la pastille « 1 à livrer » indique les commandes payées.
2. Clique **Livrer** : saisis l'email/identifiant, le profil, le code PIN, et la date de fin.
   La date de fin est proposée automatiquement (aujourd'hui + les jours de l'offre).
3. Le client voit ses accès et son compte à rebours. Tu peux copier son lien personnel pour l'envoyer sur WhatsApp.
4. Pour **prolonger**, clique **Modifier** et choisis une date de fin plus lointaine.
La colonne « Reste » te montre les abonnements qui se terminent bientôt.

## Créer et modifier tes prix
Ouvre http://localhost:3000/admin.html, entre ton mot de passe, puis :
- modifie un nom, une catégorie, une photo ou un prix directement dans les cases
- **Jours** : durée de chaque option (30 pour un mois) ; laisse vide pour un produit physique
- **+ Nouveau produit** et **+ Ajouter une durée** pour en créer
- **Enregistrer** : le site public est mis à jour tout de suite
Tu y vois aussi les 50 dernières commandes et leur statut.

## Modes de paiement
- **Streaming** : paiement Mobile Money FlexPay, confirmé avant la livraison des accès.
- **Accessoires** : paiement à l’agent au moment de la livraison. L’agent scanne l’EAN de la variante commandée puis confirme la remise; cette confirmation enregistre le paiement.

## Reçu électronique pour le Streaming
Après confirmation Mobile Money d’une commande Streaming, le bouton **Afficher le reçu électronique** ouvre un reçu privé avec la référence, la date, le service, l’offre, le montant, le téléphone masqué et le lien de suivi de la commande. Le client peut l’imprimer ou choisir **Enregistrer en PDF** dans la fenêtre d’impression. Le lien utilise le jeton privé de suivi de la commande.
## Panier et commandes par catégorie
- Le panier garde ses articles dans le navigateur et affiche deux groupes : **Accessoires** et **Streaming**.
- Chaque article crée une commande distincte. Les accessoires restent au paiement à la livraison; le Streaming passe par Mobile Money.
- La commande streaming suivante reste désactivée pendant la confirmation du paiement en cours. Le panier reprend le suivi après un rechargement de la page.
## Vérifier un article et confirmer une livraison par scan
1. Dans l'administration, chaque option de la catégorie **Accessoires** possède un code EAN-8 ou EAN-13 distinct. Les offres Streaming ne sont pas concernées. Laisse le champ vide pour générer un code EAN interne automatiquement.
2. Ouvre **Imprimer les codes-barres** pour imprimer une étiquette par variante.
3. Ouvre **Ouvrir le scanner des commandes**, choisis une commande Accessoires à livrer et scanne l'étiquette du produit avec la caméra du téléphone. Le code doit correspondre à l'option commandée. Les commandes Streaming ne figurent pas dans le scanner.
4. Après la vérification, appuie sur **Confirmer la livraison**. Le serveur vérifie de nouveau les deux actions.
5. Si le réseau coupe, les scans sont gardés dans le stockage local du navigateur puis synchronisés au retour de la connexion. Ouvre le scanner une première fois en ligne sur cet appareil pour mettre en cache l'écran et les commandes récentes.

La caméra demande HTTPS. Le décodeur QR/EAN `html5-qrcode 2.3.9` est inclus localement au site, donc il reste disponible hors-ligne après le premier chargement. La saisie manuelle reste disponible si la caméra ou le navigateur ne l'est pas. La bibliothèque est sous licence Apache 2.0; son texte est dans `public/vendor/HTML5-QRCODE-LICENSE.txt`.

## À modifier ailleurs
- Nom de la boutique : `NOM_BOUTIQUE` dans `.env`
- Numéro WhatsApp : `NUMERO_WHATSAPP` dans `.env`
- Commandes enregistrées : `commandes.json`

## Règles de sécurité
- Choisis un mot de passe admin long et unique. Ne partage jamais `.env` (il contient tes clés).
- Les prix sont lus par le serveur : le navigateur ne peut pas les changer.
- Une confirmation de paiement est toujours revérifiée auprès de FlexPay avant d'être acceptée.

