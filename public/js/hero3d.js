// Scène 3D de la page d'accueil : un cadeau qui flotte, entouré des produits du catalogue.
// Elle réagit à la souris / au doigt. Elle se met en pause quand on ne la voit pas.
(function () {
  const canvas = document.getElementById("scene3d");
  if (!canvas || typeof THREE === "undefined") return;

  const calme = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true });
  } catch (e) {
    canvas.parentElement.hidden = true;   // pas de WebGL : on cache la scène, le site reste complet
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);

  // ---------- Lumières ----------
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9defa, 1.15));
  const soleil = new THREE.DirectionalLight(0xffffff, 2.4);
  soleil.position.set(4, 7, 6);
  scene.add(soleil);
  const contre = new THREE.DirectionalLight(0xb7a8ff, 1.2);
  contre.position.set(-6, 2, -4);
  scene.add(contre);

  function matiere(couleur) {
    return new THREE.MeshPhysicalMaterial({
      color: couleur, roughness: 0.33, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.15
    });
  }

  // ---------- Le cadeau ----------
  const VIOLET = 0x5b3df5, JAUNE = 0xffc233;
  const cadeau = new THREE.Group();
  const violet = matiere(VIOLET), jaune = matiere(JAUNE);

  function boite(l, h, p, mat, y) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(l, h, p), mat);
    m.position.y = y;
    cadeau.add(m);
  }
  boite(2, 1.4, 2, violet, 0);          // corps
  boite(2.2, 0.4, 2.2, violet, 0.9);    // couvercle
  boite(0.38, 1.42, 2.04, jaune, 0);    // ruban (corps, sens 1)
  boite(2.04, 1.42, 0.38, jaune, 0);    // ruban (corps, sens 2)
  boite(0.38, 0.42, 2.24, jaune, 0.9);  // ruban (couvercle, sens 1)
  boite(2.24, 0.42, 0.38, jaune, 0.9);  // ruban (couvercle, sens 2)

  [-1, 1].forEach(function (cote) {     // le nœud
    const boucle = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.09, 16, 40), jaune);
    boucle.position.set(cote * 0.34, 1.36, 0);
    boucle.rotation.y = Math.PI / 2 * 0;
    boucle.rotation.z = cote * -0.55;
    boucle.scale.set(1, 1.25, 1);
    cadeau.add(boucle);
  });
  const noeud = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 24), jaune);
  noeud.position.y = 1.2;
  cadeau.add(noeud);

  cadeau.rotation.x = 0.22;
  scene.add(cadeau);

  // ---------- Ombre douce sous le cadeau ----------
  const toile = document.createElement("canvas");
  toile.width = toile.height = 128;
  const c = toile.getContext("2d");
  const degrade = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  degrade.addColorStop(0, "rgba(14,19,48,0.28)");
  degrade.addColorStop(1, "rgba(14,19,48,0)");
  c.fillStyle = degrade;
  c.fillRect(0, 0, 128, 128);
  const ombre = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(toile), transparent: true, depthWrite: false })
  );
  ombre.rotation.x = -Math.PI / 2;
  ombre.position.y = -1.42;
  ombre.scale.set(4.2, 4.2, 1);
  scene.add(ombre);

  // ---------- Cartes produits qui orbitent autour du cadeau ----------
  const cartesProduits = [];
  function coinArrondi(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }

  function dessinerCarteProduit(carte) {
    const ctx = carte.ctx, p = carte.produit;
    const streaming = String(p.categorie || "").toLowerCase() === "streaming";
    const couleur = streaming ? "#5b3df5" : "#159b7c";
    ctx.clearRect(0, 0, 512, 640);
    coinArrondi(ctx, 8, 8, 496, 624, 34);
    ctx.fillStyle = "rgba(14,19,48,.2)"; ctx.fill();
    ctx.save();
    coinArrondi(ctx, 8, 8, 496, 624, 34); ctx.clip();
    ctx.fillStyle = "#ffffff"; ctx.fillRect(8, 8, 496, 624);
    const fond = ctx.createLinearGradient(20, 20, 480, 350);
    fond.addColorStop(0, streaming ? "#eeeaff" : "#e2faf3");
    fond.addColorStop(1, streaming ? "#d8d0ff" : "#c7eee1");
    ctx.fillStyle = fond; ctx.fillRect(8, 8, 496, 360);
    if (carte.image && carte.image.complete && carte.image.naturalWidth) {
      const image = carte.image, ratio = Math.max(456 / image.width, 324 / image.height);
      const iw = image.width * ratio, ih = image.height * ratio;
      ctx.save(); coinArrondi(ctx, 28, 28, 456, 320, 22); ctx.clip();
      ctx.drawImage(image, 28 + (456 - iw) / 2, 28 + (320 - ih) / 2, iw, ih); ctx.restore();
    } else {
      ctx.fillStyle = couleur;
      ctx.beginPath(); ctx.arc(256, 184, 82, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 10; ctx.lineCap = "round";
      if (streaming) {
        ctx.beginPath(); ctx.moveTo(238, 142); ctx.lineTo(238, 226); ctx.lineTo(302, 184); ctx.closePath(); ctx.fillStyle = "#fff"; ctx.fill();
      } else {
        coinArrondi(ctx, 220, 126, 72, 116, 16); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(244, 226); ctx.lineTo(268, 226); ctx.stroke();
      }
    }
    ctx.fillStyle = couleur; ctx.font = "800 23px Arial, sans-serif";
    ctx.fillText(String(p.categorie || "Produit").toUpperCase(), 34, 410);
    ctx.fillStyle = "#0e1330"; ctx.font = "700 35px Arial, sans-serif";
    const mots = String(p.nom || "Produit").split(/\s+/), lignes = []; let ligne = "";
    mots.forEach(function (mot) {
      const candidat = ligne ? ligne + " " + mot : mot;
      if (ctx.measureText(candidat).width > 440 && ligne) { lignes.push(ligne); ligne = mot; }
      else ligne = candidat;
    });
    if (ligne) lignes.push(ligne);
    lignes.slice(0, 2).forEach(function (valeur, i) { ctx.fillText(valeur, 34, 456 + i * 42); });
    const prixMin = Array.isArray(p.offres) && p.offres.length ? Math.min.apply(null, p.offres.map(function (o) { return Number(o.prix) || 0; })) : 0;
    ctx.fillStyle = couleur; ctx.font = "800 30px Arial, sans-serif";
    ctx.fillText("À partir de " + prixMin + " $", 34, 574);
    ctx.restore();
    carte.texture.needsUpdate = true;
  }

  function creerCarteProduit(produit, index) {
    const toileCarte = document.createElement("canvas"); toileCarte.width = 512; toileCarte.height = 640;
    const texture = new THREE.CanvasTexture(toileCarte);
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const materiau = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.62), materiau);
    scene.add(mesh);
    const carte = { produit: produit, index: index, mesh: mesh, ctx: toileCarte.getContext("2d"), texture: texture, image: null };
    dessinerCarteProduit(carte);
    const source = String(produit.image || "").trim();
    if (/^(https?:\/\/|\/|\.\/|data:image\/)/i.test(source)) {
      const image = new Image();
      if (/^https?:\/\//i.test(source) && new URL(source, window.location.href).origin !== window.location.origin) image.crossOrigin = "anonymous";
      image.onload = function () { carte.image = image; dessinerCarteProduit(carte); };
      image.src = source;
    }
    return carte;
  }

  function chargerProduitsHero(produits) {
    cartesProduits.forEach(function (carte) { scene.remove(carte.mesh); carte.mesh.geometry.dispose(); carte.mesh.material.map.dispose(); carte.mesh.material.dispose(); });
    cartesProduits.length = 0;
    (Array.isArray(produits) ? produits : []).slice(0, 8).forEach(function (produit, index) {
      cartesProduits.push(creerCarteProduit(produit, index));
    });
    dessiner(temps);
  }
  window.addEventListener("onilex:catalogue", function (event) { chargerProduitsHero(event.detail); });
  // ---------- Taille et pointeur ----------
  let rayonX = 3.3;
  function ajuster() {
    const zone = canvas.parentElement;
    const w = Math.max(zone.clientWidth, 1), h = Math.max(zone.clientHeight, 1);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const z = camera.aspect < 1.1 ? 8.6 + (1.1 - camera.aspect) * 6 : 8.6;
    camera.position.set(0, 1.2, z);
    camera.lookAt(0, 0.2, 0);
    camera.updateProjectionMatrix();
    const demiLargeur = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * z * camera.aspect;
    rayonX = Math.min(3.3, demiLargeur * 0.74);
    dessiner(temps);
  }

  let px = 0, py = 0, cibleX = 0, cibleY = 0;
  window.addEventListener("pointermove", function (e) {
    const r = canvas.getBoundingClientRect();
    cibleX = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (window.innerWidth / 2)));
    cibleY = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (window.innerHeight / 2)));
  }, { passive: true });

  // ---------- Animation ----------
  let temps = 0.8;
  function dessiner(t) {
    px += (cibleX - px) * 0.06;
    py += (cibleY - py) * 0.06;
    cadeau.rotation.y = Math.sin(t * 0.45) * 0.55 + px * 0.6;
    cadeau.rotation.x = 0.22 + py * 0.12;
    cadeau.position.y = Math.sin(t * 0.9) * 0.14;
    cartesProduits.forEach(function (carte, index) {
      const angle = t * 0.24 + index * (Math.PI * 2 / Math.max(cartesProduits.length, 1));
      carte.mesh.position.set(Math.cos(angle) * rayonX, 0.15 + Math.sin(t * 0.7 + index) * 0.55, Math.sin(angle) * 2.15);
      carte.mesh.lookAt(camera.position);
      carte.mesh.rotateZ(Math.sin(t * 0.8 + index) * 0.045);
      const echelle = 0.72 + (Math.sin(angle) + 1) * 0.12;
      carte.mesh.scale.set(echelle, echelle, echelle);
    });

    renderer.render(scene, camera);
  }

  let actif = !calme, visible = true, derniere = 0;
  function boucle(now) {
    if (!actif || !visible || document.hidden) { derniere = 0; return; }
    if (derniere) temps += Math.min((now - derniere) / 1000, 0.1);
    derniere = now;
    dessiner(temps);
    requestAnimationFrame(boucle);
  }
  function relancer() { if (actif && visible && !document.hidden) { derniere = 0; requestAnimationFrame(boucle); } }

  new ResizeObserver(ajuster).observe(canvas.parentElement);
  new IntersectionObserver(function (e) { visible = e[0].isIntersecting; relancer(); }).observe(canvas);
  document.addEventListener("visibilitychange", relancer);
  ajuster();
  relancer();
})();

