// Crée dist/404.html à partir de dist/index.html.
// Vercel sert ce fichier, avec le code HTTP 404, pour toute adresse qui ne correspond à aucune page :
// l'application React s'y charge et affiche la page « introuvable » (NotFoundPage).
import { readFileSync, writeFileSync } from "node:fs";

const html = readFileSync("dist/index.html", "utf8");
const marker = '<meta name="viewport"';
if (!html.includes(marker)) {
  throw new Error("make-404: balise viewport introuvable dans dist/index.html");
}
const out = html.replace(marker, '<meta name="robots" content="noindex" />\n    ' + marker);
writeFileSync("dist/404.html", out);
console.log("make-404: dist/404.html créé");
