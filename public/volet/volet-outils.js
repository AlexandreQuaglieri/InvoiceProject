/* <volet-outils> : un petit volet neutre pour passer d'un outil Quatools à l'autre.
   Autonome, sans dépendance, copié dans chaque outil (aucun script chargé depuis un autre site).
   Il ne restyle rien et ne pousse pas la page (tout vit dans un shadow DOM, en position fixe).

   Pose : charger outils.js puis ce fichier, et mettre <volet-outils outil="messagerie"></volet-outils>.
   - outil    : l'outil où l'on est (sinon deviné d'après l'adresse).
   - liens    : JSON {"growth": "https://growth.quatools.fr/planificateur/…"} quand le projet en cours est connu
                des deux côtés ; sinon l'outil s'ouvre simplement.
   - projet   : nom de ce projet, affiché sous les liens qui le gardent.
   - actif    : force l'affichage. Sans lui, le volet n'apparaît que si ce navigateur l'a allumé
                (cookie qt_outils=1, posé par la page d'accueil, commun à tous les *.quatools.fr).
   - relie    : adresse de l'écran « Comment tout est relié » ; sans elle, le volet ne le propose pas.
   - bas      : distance du bouton au bas de l'écran sur téléphone, si la page a déjà quelque chose là (ex. "76px").
   Les favoris (étoile) sont gardés dans le cookie qt_favoris, commun aux *.quatools.fr.
   Événement « volet-outils:aller » (annulable) avant de quitter la page. */
(() => {
  if (typeof customElements === 'undefined' || customElements.get('volet-outils')) return;
  const balise = typeof document !== 'undefined' ? document.currentScript : null; // <script … data-outil="hub">

  const DELAI_OUVERTURE = 250; // la souris doit rester sur le repère : un simple passage n'ouvre rien
  const DELAI_FERMETURE = 350;

  const allume = () => /(?:^|;\s*)qt_outils=1(?:;|$)/.test(document.cookie);
  const ETAGES = [['communication', 'Communication'], ['donnees', 'Mes données'], ['metiers', 'Mes métiers']];
  const BEAUCOUP = 12; // à partir de là : recherche, et les métiers groupés par métier
  const lireFavoris = () => (/(?:^|;\s*)qt_favoris=([\w.-]*)/.exec(document.cookie)?.[1] || '').split('.').filter(Boolean);
  let favorisDeSecours = null; // là où les cookies sont refusés (fichier ouvert depuis le disque)
  const favoris = () => favorisDeSecours ?? lireFavoris();
  const garderFavoris = liste => {
    const partage = location.hostname === 'quatools.fr' || location.hostname.endsWith('.quatools.fr') ? '; domain=.quatools.fr' : '';
    document.cookie = `qt_favoris=${liste.join('.')}; path=/; max-age=31536000; SameSite=Lax${partage}`;
    if (lireFavoris().join('.') !== liste.join('.')) favorisDeSecours = liste;
  };
  const sansAccents = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const echapper = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  const STYLE = `
    :host { all: initial; }
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: Manrope, system-ui, -apple-system, 'Segoe UI', sans-serif; }
    button { border: 0; background: none; cursor: pointer; color: inherit; }
    .repere { position: fixed; left: 0; top: 50%; transform: translateY(-50%); z-index: 2147483000;
      width: 11px; height: 76px; border-radius: 0 10px 10px 0; background: #fff; border: 1px solid #C3CDDB; border-left: 0;
      box-shadow: 0 1px 6px rgba(20,43,71,.14); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; }
    .repere i { width: 6px; height: 6px; border-radius: 50%; }
    .repere:hover { width: 15px; }
    .voile { position: fixed; inset: 0; z-index: 2147483001; background: rgba(20,43,71,.28); display: none; }
    nav { position: fixed; z-index: 2147483002; left: 0; top: 0; bottom: 0; width: min(264px, 86vw); background: #fff;
      border-right: 1px solid #E4E7EC; box-shadow: 8px 0 28px rgba(20,43,71,.16); padding: 14px 10px; overflow-y: auto;
      transform: translateX(-105%); visibility: hidden; transition: transform .16s ease, visibility 0s .16s; }
    :host([data-ouvert]) nav { transform: none; visibility: visible; transition: transform .16s ease; }
    :host([data-ouvert]) .repere { visibility: hidden; }
    .tete { display: flex; align-items: center; justify-content: space-between; padding: 0 4px 10px 8px; }
    .tete b { font-size: 13px; font-weight: 600; color: #5B6F8C; letter-spacing: .02em; }
    .fermer { width: 32px; height: 32px; border-radius: 8px; font-size: 20px; line-height: 1; color: #5B6F8C; }
    .fermer:hover { background: #EEF1F5; }
    ul { list-style: none; }
    li { display: flex; align-items: center; }
    li[hidden], section[hidden], .groupe[hidden], .rien[hidden] { display: none; }
    a, .bientot { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; padding: 6px 8px; min-height: 44px; border-radius: 10px; text-decoration: none; }
    a:hover { background: #EEF1F5; }
    a[aria-current] { background: #EEF1F5; box-shadow: inset 3px 0 0 var(--c); }
    .bientot .pastille { background: #fff; color: #5B6F8C; border: 1px dashed #C3CDDB; }
    .pastille.dessin, .bientot .pastille.dessin { background: none; border: 0; padding: 0; }
    .pastille.dessin svg { width: 100%; height: 100%; display: block; }
    .bientot .pastille.dessin { opacity: .4; filter: grayscale(.4); }
    .bientot .nom { color: #5B6F8C; font-weight: 500; }
    h2 { font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #5B6F8C; padding: 12px 8px 4px; }
    h3 { font-size: 12px; font-weight: 600; color: #5B6F8C; padding: 6px 8px 2px; }
    .etoile { flex: none; width: 30px; height: 36px; border-radius: 8px; font-size: 15px; color: #C3CDDB; opacity: 0; }
    li:hover .etoile, .etoile:focus-visible, .etoile[aria-pressed="true"] { opacity: 1; }
    .etoile[aria-pressed="true"] { color: #B4532A; }
    .cherche { display: block; width: 100%; font-size: 14px; padding: 8px 10px; border: 1px solid #C3CDDB; border-radius: 8px; color: #1E3A5F; background: #fff; }
    .rien { font-size: 13px; color: #5B6F8C; padding: 10px 8px; }
    .pastille { flex: none; width: 30px; height: 30px; border-radius: 8px; background: var(--c); color: #fff; font-size: 14px; font-weight: 700;
      display: flex; align-items: center; justify-content: center; }
    .nom { display: block; font-size: 15px; font-weight: 600; color: #1E3A5F; line-height: 1.25; }
    .quoi { display: block; font-size: 12px; color: #5B6F8C; line-height: 1.3; }
    .tous { margin-top: 8px; border-top: 1px solid #EDEFF2; padding-top: 8px; }
    .tous a { font-size: 13px; color: #4A5F7E; min-height: 36px; display: flex; align-items: center; padding: 4px 8px; }
    .bouton { display: none; }
    a:focus-visible, button:focus-visible { outline: 2px solid #B4532A; outline-offset: 1px; }
    @media (hover: none), (max-width: 640px) {
      .repere { display: none; }
      .etoile { opacity: 1; width: 40px; height: 44px; }
      .bouton { display: flex; position: fixed; left: 12px; bottom: var(--bas, 12px); z-index: 2147483000; width: 44px; height: 44px;
        border-radius: 50%; background: #fff; border: 1px solid #C3CDDB; box-shadow: 0 2px 10px rgba(20,43,71,.18);
        align-items: center; justify-content: center; }
      .bouton span { display: grid; grid-template-columns: repeat(3, 6px); gap: 3px; }
      .bouton i { width: 6px; height: 6px; border-radius: 2px; }
      :host([data-ouvert]) .voile { display: block; }
      :host([data-ouvert]) .bouton { visibility: hidden; }
    }
    @media (prefers-reduced-motion: reduce) { nav, :host([data-ouvert]) nav { transition: none; } }
    @media print { .repere, .bouton, nav, .voile { display: none !important; } }
  `;

  customElements.define('volet-outils', class extends HTMLElement {
    static observedAttributes = ['outil', 'liens', 'projet', 'actif', 'bas', 'relie'];

    connectedCallback() {
      if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
      this.dessiner();
      this.surListe = () => this.dessiner();
      window.addEventListener('quatools-outils', this.surListe);
      this.surTouche = e => { if (e.key === 'Escape' && this.hasAttribute('data-ouvert')) { e.stopPropagation(); this.fermer(true); } };
      this.surDehors = e => { if (this.hasAttribute('data-ouvert') && !e.composedPath().includes(this)) this.fermer(false); };
      document.addEventListener('keydown', this.surTouche, true);
      document.addEventListener('pointerdown', this.surDehors, true);
      // Souris hors du volet : fermeture peu après. Suivi sur la page entière, car le volet peut s'ouvrir
      // sous une souris immobile, qui ne signale alors ni entrée ni sortie.
      this.surSouris = e => {
        if (e.pointerType !== 'mouse' || this.auClavier || !this.hasAttribute('data-ouvert')) return;
        if (e.composedPath().includes(this)) { clearTimeout(this.attente); this.attente = null; }
        else if (this.shadowRoot.querySelector('.cherche')?.value) return; // on est en train de chercher
        else if (!this.attente) this.plusTard(() => this.fermer(false), DELAI_FERMETURE);
      };
      document.addEventListener('pointermove', this.surSouris, true);
    }

    disconnectedCallback() {
      document.removeEventListener('keydown', this.surTouche, true);
      document.removeEventListener('pointerdown', this.surDehors, true);
      document.removeEventListener('pointermove', this.surSouris, true);
      window.removeEventListener('quatools-outils', this.surListe);
      clearTimeout(this.attente);
    }

    attributeChangedCallback() { if (this.shadowRoot) this.dessiner(); }

    dessiner() {
      const outils = globalThis.QUATOOLS_OUTILS || [];
      const racine = this.shadowRoot;
      if (!outils.length || !(this.hasAttribute('actif') || allume())) { racine.innerHTML = ''; return; }

      let liens = {};
      try { liens = JSON.parse(this.getAttribute('liens') || '{}') || {}; } catch { /* liens illisibles : adresses simples */ }
      const projet = this.getAttribute('projet');
      const ici = this.getAttribute('outil') || (outils.find(o => o.url && new URL(o.url).hostname === location.hostname) || {}).id;
      const points = outils.filter(o => o.url).slice(0, 6).map(o => `<i style="background:${echapper(o.couleur)}"></i>`);
      const beaucoup = outils.length > BEAUCOUP;

      this.ligne = o => {
        // icone : SVG écrit dans la liste commune (jamais une saisie) ; sinon l'initiale.
        const pastille = o.icone ? `<span class="pastille dessin" aria-hidden="true">${o.icone}</span>` : `<span class="pastille" aria-hidden="true">${echapper(o.nom[0])}</span>`;
        const texte = sous => `<span><span class="nom">${echapper(o.nom)}</span><span class="quoi">${echapper(sous)}</span></span>`;
        const cle = echapper(sansAccents(`${o.nom} ${o.quoi} ${o.metier || ''}`));
        if (!o.url) return `<li data-cle="${cle}"><span class="bientot">${pastille}${texte(`bientôt · ${o.quoi}`)}</span></li>`;
        const lien = o.id !== ici && typeof liens[o.id] === 'string' && /^https?:\/\//.test(liens[o.id]) ? liens[o.id] : null;
        const sous = o.id === ici ? 'tu es ici' : lien && projet ? `ouvrir sur ${projet}`
          : o.metier && !beaucoup ? `${o.metier} : ${o.quoi}` : o.quoi;
        const aime = favoris().includes(o.id);
        return `<li data-cle="${cle}"><a href="${echapper(lien || o.url)}" data-id="${echapper(o.id)}" style="--c:${echapper(o.couleur)}"${o.id === ici ? ' aria-current="page"' : ''}>${pastille}${texte(sous)}</a>
          <button class="etoile" type="button" data-favori="${echapper(o.id)}" aria-pressed="${aime}" aria-label="${aime ? 'Retirer des favoris' : 'Mettre en favori'} : ${echapper(o.nom)}">${aime ? '★' : '☆'}</button></li>`;
      };

      this.liste = () => {
        const garde = favoris();
        const bloc = (titre, contenu) => `<section><h2>${echapper(titre)}</h2>${contenu}</section>`;
        const ul = les => `<div class="groupe"><ul>${les.map(this.ligne).join('')}</ul></div>`;
        const relie = this.getAttribute('relie');
        const ouSont = relie ? `<ul><li data-cle="donnees ou sont mes donnees"><a href="${echapper(relie)}#donnees" data-id="relie" style="--c:#1E3A5F"><span class="pastille" aria-hidden="true">?</span><span><span class="nom">Où sont mes données</span><span class="quoi">outil par outil</span></span></a></li></ul>` : '';
        const aimes = outils.filter(o => o.url && garde.includes(o.id));
        return (aimes.length ? bloc('Favoris', ul(aimes)) : '') + ETAGES.map(([etage, titre]) => {
          const les = outils.filter(o => o.etage === etage && !aimes.includes(o));
          if (etage === 'donnees' && ouSont) return bloc(titre, `<div class="groupe">${ouSont}</div>` + (les.length ? ul(les) : ''));
          if (!les.length) return '';
          if (etage !== 'metiers' || !beaucoup) return bloc(titre, ul(les));
          const metiers = [...new Set(les.map(o => o.metier || 'Autres'))];
          return bloc(titre, metiers.map(m => `<div class="groupe"><h3>${echapper(m)}</h3><ul>${les.filter(o => (o.metier || 'Autres') === m).map(this.ligne).join('')}</ul></div>`).join(''));
        }).join('');
      };

      racine.innerHTML = `<style>${STYLE}</style>
        <button class="repere" type="button" aria-expanded="false" aria-label="Changer d'outil Quatools" title="Changer d'outil">${points.join('')}</button>
        <button class="bouton" type="button" aria-expanded="false" aria-label="Changer d'outil Quatools"><span>${points.join('')}</span></button>
        <div class="voile"></div>
        <nav aria-label="Outils Quatools">
          <div class="tete"><b>Mes outils Quatools</b><button class="fermer" type="button" aria-label="Fermer">×</button></div>
          ${beaucoup ? '<input class="cherche" type="search" placeholder="Chercher un outil" aria-label="Chercher un outil">' : ''}
          <div class="liste">${this.liste()}</div>
          <p class="rien" hidden>Aucun outil à ce nom.</p>
          <div class="tous"><a href="https://planificateur.quatools.fr/outils" data-id="accueil">Tous mes outils sur une page</a>${this.getAttribute('relie') ? `<a href="${echapper(this.getAttribute('relie'))}" data-id="relie">Comment tout est relié</a>` : ''}</div>
        </nav>`;

      this.style.setProperty('--bas', this.getAttribute('bas') || '12px');
      const nav = racine.querySelector('nav');
      const repere = racine.querySelector('.repere');
      const bouton = racine.querySelector('.bouton');

      // Souris : ouverture après un arrêt sur le repère.
      const survol = e => e.pointerType === 'mouse';
      repere.addEventListener('pointerenter', e => { if (survol(e)) this.plusTard(() => this.ouvrir(false), DELAI_OUVERTURE); });
      repere.addEventListener('pointerleave', e => { if (survol(e) && !this.hasAttribute('data-ouvert')) { clearTimeout(this.attente); this.attente = null; } });

      // Clic, toucher et clavier (Entrée ou Espace : e.detail vaut 0, on place alors le curseur dans la liste).
      for (const b of [repere, bouton]) b.addEventListener('click', e => this.ouvrir(e.detail === 0));
      racine.querySelector('.fermer').addEventListener('click', () => this.fermer(true));
      racine.querySelector('.voile').addEventListener('click', () => this.fermer(false));
      nav.addEventListener('keydown', e => {
        const pas = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        if (!pas) return;
        const tous = [...nav.querySelectorAll('a')].filter(a => a.offsetParent !== null);
        if (!tous.length) return;
        e.preventDefault();
        const rang = tous.indexOf(racine.activeElement);
        tous[rang < 0 ? (pas > 0 ? 0 : tous.length - 1) : (rang + pas + tous.length) % tous.length].focus();
      });
      nav.addEventListener('focusout', e => { if (this.auClavier && e.relatedTarget && !nav.contains(e.relatedTarget)) this.fermer(false); });
      nav.addEventListener('input', () => this.filtrer());
      nav.addEventListener('click', e => {
        const etoile = e.target.closest('[data-favori]');
        if (etoile) {
          const id = etoile.dataset.favori, garde = favoris();
          garderFavoris(garde.includes(id) ? garde.filter(x => x !== id) : [...garde, id]);
          racine.querySelector('.liste').innerHTML = this.liste();
          this.filtrer();
          racine.querySelector(`[data-favori="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
          return;
        }
        const a = e.target.closest('a');
        if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
        const suite = this.dispatchEvent(new CustomEvent('volet-outils:aller', { bubbles: true, composed: true, cancelable: true, detail: { id: a.dataset.id, url: a.href } }));
        if (!suite) e.preventDefault();
        if (!suite || a.hasAttribute('aria-current')) this.fermer(false);
      });
      if (this.hasAttribute('data-ouvert')) this.marquer(true);
    }

    filtrer() {
      const racine = this.shadowRoot;
      const cherche = sansAccents(racine.querySelector('.cherche')?.value.trim() || '');
      racine.querySelectorAll('li').forEach(li => { li.hidden = !li.dataset.cle.includes(cherche); });
      racine.querySelectorAll('.groupe').forEach(g => { const h = g.querySelector('h3'); g.hidden = !g.querySelector('li:not([hidden])'); if (h) h.hidden = g.hidden; });
      racine.querySelectorAll('section').forEach(sec => { sec.hidden = !sec.querySelector('li:not([hidden])'); });
      racine.querySelector('.rien').hidden = !!racine.querySelector('li:not([hidden])');
    }

    plusTard(quoi, delai) { clearTimeout(this.attente); this.attente = setTimeout(() => { this.attente = null; quoi(); }, delai); }

    marquer(ouvert) {
      this.shadowRoot.querySelectorAll('[aria-expanded]').forEach(b => b.setAttribute('aria-expanded', String(ouvert)));
    }

    ouvrir(auClavier) {
      clearTimeout(this.attente);
      this.attente = null;
      this.auClavier = auClavier;
      this.depuis = this.shadowRoot.activeElement;
      this.toggleAttribute('data-ouvert', true);
      this.marquer(true);
      if (auClavier) requestAnimationFrame(() => (this.shadowRoot.querySelector('a[aria-current]') || this.shadowRoot.querySelector('a'))?.focus());
    }

    fermer(rendreLeCurseur) {
      clearTimeout(this.attente);
      this.attente = null;
      const depuis = this.depuis;
      this.toggleAttribute('data-ouvert', false);
      this.auClavier = false;
      this.marquer(false);
      if (rendreLeCurseur && depuis) requestAnimationFrame(() => depuis.focus());
    }
  });

  // Pose sans toucher au gabarit de la page : la balise <script> qui charge ce fichier nomme l'outil (data-outil).
  if (balise?.dataset.outil) {
    const poser = () => {
      if (document.querySelector('volet-outils')) return;
      const volet = document.createElement('volet-outils');
      volet.setAttribute('outil', balise.dataset.outil);
      if (balise.dataset.bas) volet.setAttribute('bas', balise.dataset.bas);
      document.body.appendChild(volet);
    };
    if (document.body) poser(); else document.addEventListener('DOMContentLoaded', poser);
  }
})();
