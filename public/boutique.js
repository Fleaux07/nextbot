// Fenêtre de la boutique du patron : une fiche par objet, avec la photo de son modèle 3D.
import { CAR } from './car.js';
import { makeBomb } from './destruction.js';
import { RAID } from './events.js';
import { makeBoots, makeCar, makePlane, snapshot } from './models.js';
import { BOOTS, CAR_PRICE, NUKE_PRICE, RAID_PRICE } from './shop.js';

// order : message envoyé au serveur ; model : objet photographié, vu depuis from ;
// taken : raison pour laquelle l'objet n'est pas en vente en ce moment, ou rien.
const ITEMS = [
  {
    order: 'order', name: 'La banana car', price: CAR_PRICE, from: [-1, 0.45, -1], model: () => makeCar().group,
    text: `${CAR.hp} points de vie, parfaite pour écraser les autres. Tu démarres dehors, directement au volant.`,
  },
  {
    order: 'buy', name: 'Bottes boostées', price: BOOTS.price, from: [-0.9, 0.6, -1], model: makeBoots,
    text: `Tu cours ${Math.round((BOOTS.speed - 1) * 100)} % plus vite et tu sautes par-dessus les murs. À toi pour toute la partie.`,
    taken: (s) => s.boots && 'Déjà à tes pieds',
  },
  {
    order: 'raid', name: 'Tir depuis les airs', price: RAID_PRICE, from: [1, 0.3, 1], model: makePlane,
    text: `Monte dans le ciel, repère chaque joueur et lâche ${RAID.missiles} missiles en ${RAID.time / 1000} s. Touché, c’est mort.`,
    taken: (s) => s.nuke && 'Nuke en route',
  },
  {
    order: 'nuke', name: 'Une nuke', price: NUKE_PRICE, from: [0.7, 0.25, 1], model: () => { const b = makeBomb(); b.rotation.z = -0.5; return b; },
    text: 'Rase toute la map pendant 2 minutes et tue tout le monde, sauf toi.',
    taken: (s) => (s.nuke ? 'Déjà en route' : s.razed && 'Plus rien à raser'),
  },
];

// buy(order) : achat demandé ; leave() : le joueur veut quitter.
export function createShop({ buy, leave }) {
  const root = document.getElementById('shop'), coins = document.getElementById('shopCoins');
  const cards = ITEMS.map((item) => {
    const li = document.createElement('li');
    li.innerHTML = '<img alt=""><h3></h3><p></p><span class="price"><img src="images/d20.png" alt="Gemmes"><b></b></span><button type="button"></button>';
    const [photo, title, text, price, button] = li.children;
    title.textContent = item.name;
    text.textContent = item.text;
    price.lastElementChild.textContent = item.price;
    button.onclick = () => buy(item.order);
    document.getElementById('shopItems').append(li);
    return { item, photo, button };
  });
  document.getElementById('shopClose').onclick = leave;

  return {
    open(state) {
      root.hidden = false;
      for (const { item, photo } of cards) if (!photo.src) {
        const url = snapshot(item.model(), item.from);
        if (url) photo.src = url; // sinon le modèle charge encore : on réessaiera à la prochaine ouverture
      }
      this.update(state);
      (cards.find((c) => !c.button.disabled)?.button ?? document.getElementById('shopClose')).focus({ preventScroll: true });
    },
    close() { root.hidden = true; },
    // state : { coins, boots, nuke, razed }
    update(state) {
      coins.textContent = state.coins;
      for (const { item, button } of cards) {
        const taken = item.taken?.(state), missing = item.price - state.coins;
        const label = taken || (missing > 0 ? `Il te manque ${missing} gemme${missing > 1 ? 's' : ''}` : 'Acheter');
        if (button.textContent !== label) button.textContent = label;
        button.disabled = !!taken || missing > 0;
        button.setAttribute('aria-label', `${item.name} : ${label}`);
      }
    },
  };
}
