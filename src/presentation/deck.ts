import cover from "./deck/cover.html?raw";
import demande from "./deck/demande.html?raw";
import equipe from "./deck/equipe.html?raw";
import vision from "./deck/vision.html?raw";
import probleme from "./deck/probleme.html?raw";
import clients from "./deck/clients.html?raw";
import solution from "./deck/solution.html?raw";
import parcours from "./deck/parcours.html?raw";
import paiement from "./deck/paiement.html?raw";
import securite from "./deck/securite.html?raw";
import technologie from "./deck/technologie.html?raw";
import modele from "./deck/modele.html?raw";
import concurrence from "./deck/concurrence.html?raw";
import avancement from "./deck/avancement.html?raw";
import capital from "./deck/capital.html?raw";
import emplois from "./deck/emplois.html?raw";
import lancement from "./deck/lancement.html?raw";
import risques from "./deck/risques.html?raw";
import feuille from "./deck/feuille.html?raw";
import conclusion from "./deck/conclusion.html?raw";
import bientot from "./deck/bientot.html?raw";

export type DeckSlideData = {
  html: string;
  /** Colour around the slide when the window is not 16:9. */
  background: string;
  /** Blocks that wait for a click before they show. */
  steps: number;
};

const CREAM = "#F7F6EF";
const slide = (html: string, background = CREAM, steps = 0): DeckSlideData => ({ html, background, steps });

export const deck: DeckSlideData[] = [
  slide(cover),
  slide(demande, "#123D2B"),
  slide(equipe),
  slide(vision, "#123D2B"),
  slide(probleme),
  slide(clients),
  slide(solution),
  slide(parcours),
  slide(paiement),
  slide(securite, "#123D2B"),
  slide(technologie),
  slide(modele),
  slide(concurrence),
  slide(avancement),
  slide(capital),
  slide(emplois),
  slide(lancement),
  slide(risques),
  slide(feuille, CREAM, 1),
  slide(conclusion, "#B5D96B"),
  slide(bientot, "#123D2B"),
];
