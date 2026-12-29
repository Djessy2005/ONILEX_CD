"use strict";
const gauche = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const gauche2 = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
const droite = ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001000", "1110100"];
const parite = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];
function bitsEAN(code) {
  const n = code.split("").map(Number);
  let bits = "101";
  if (code.length === 13) {
    const mode = parite[n[0]];
    for (let i = 1; i <= 6; i++) bits += mode[i - 1] === "L" ? gauche[n[i]] : gauche2[n[i]];
    bits += "01010";
    for (let i = 7; i < 13; i++) bits += droite[n[i]];
  } else {
    for (let i = 0; i < 4; i++) bits += gauche[n[i]];
    bits += "01010";
    for (let i = 4; i < 8; i++) bits += droite[n[i]];
  }
  return bits + "101";
}
function eanValide(code) {
  if (!/^\d{8}$|^\d{13}$/.test(code)) return false;
  const digits = code.split("").map(Number); const check = digits.pop(); let sum = 0;
  digits.reverse().forEach((n, i) => { sum += n * (i % 2 ? 1 : 3); });
  return (10 - sum % 10) % 10 === check;
}
function codeSvg(code) {
  const bits = bitsEAN(code); const unit = 2; const width = bits.length * unit; const parts = [];
  for (let i = 0; i < bits.length; i++) if (bits[i] === "1") parts.push(`<rect x="${i * unit}" y="0" width="${unit}" height="55"/>`);
  parts.push(`<text x="${width / 2}" y="72" text-anchor="middle" font-family="monospace" font-size="14" letter-spacing="2">${code}</text>`);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${width} 78`); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", `Code-barres ${code}`);
  const group = document.createElementNS("http://www.w3.org/2000/svg", "g"); group.setAttribute("fill", "#111");
  group.innerHTML = parts.join(""); svg.append(group); return svg;
}
async function charger() {
  try {
    const response = await fetch("/api/produits", { cache: "no-store" });
    const data = await response.json(); if (!response.ok) throw new Error("Impossible de charger les variantes.");
    const liste = document.getElementById("liste");
    data.produits.filter(p => String(p.categorie || "").trim().toLowerCase() === "accessoires").forEach(p => p.offres.forEach(o => {
      const card = document.createElement("article"); card.className = "etiquette";
      const title = document.createElement("h2"); title.textContent = p.nom;
      const option = document.createElement("p"); option.textContent = o.libelle;
      card.append(title, option);
      if (eanValide(String(o.code || ""))) card.append(codeSvg(String(o.code)));
      else { const info = document.createElement("p"); info.textContent = `Code invalide : ${o.code || "absent"}`; card.append(info); }
      liste.append(card);
    }));
  } catch (e) { document.getElementById("erreur").textContent = e.message; }
}
document.getElementById("imprimer").addEventListener("click", () => window.print());
charger();
