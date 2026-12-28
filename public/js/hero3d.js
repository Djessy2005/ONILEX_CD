// Scène 3D de la page d'accueil : un cadeau qui flotte, entouré de formes colorées.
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

  // ---------- Formes qui tournent autour ----------
  const formes = [
    { geo: new THREE.SphereGeometry(0.46, 32, 32), couleur: 0xff6b4a, vitesse: 0.42, phase: 0.0, haut: 0.9 },
    { geo: new THREE.TorusGeometry(0.4, 0.15, 20, 40), couleur: 0x1fbf9f, vitesse: 0.36, phase: 1.1, haut: -0.2 },
    { geo: new THREE.OctahedronGeometry(0.5), couleur: 0x4cc9f0, vitesse: 0.3, phase: 2.2, haut: 1.5 },
    { geo: new THREE.IcosahedronGeometry(0.42), couleur: 0xffc233, vitesse: 0.4, phase: 3.3, haut: 0.3 },
    { geo: new THREE.CylinderGeometry(0.28, 0.28, 0.72, 32), couleur: 0xa38bff, vitesse: 0.33, phase: 4.4, haut: 1.1 },
    { geo: new THREE.SphereGeometry(0.24, 24, 24), couleur: 0x1fbf9f, vitesse: 0.48, phase: 5.5, haut: -0.7 }
  ].map(function (f) {
    const mesh = new THREE.Mesh(f.geo, matiere(f.couleur));
    scene.add(mesh);
    f.mesh = mesh;
    return f;
  });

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
    formes.forEach(function (f) {
      const a = t * f.vitesse + f.phase;
      f.mesh.position.set(Math.cos(a) * rayonX + px * 0.3, f.haut + Math.sin(t * 0.9 + f.phase) * 0.22, Math.sin(a) * 2.1);
      f.mesh.rotation.x = t * 0.5 + f.phase;
      f.mesh.rotation.y = t * 0.7;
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
