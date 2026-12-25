/* La liste commune des outils Quatools. Une seule source : ce fichier est copié tel quel dans chaque outil,
   à côté de volet-outils.js. Aucune donnée personnelle ici.
   La charte donne aujourd'hui les mêmes couleurs à tous les outils : les couleurs ci-dessous sont une
   proposition, faite pour les reconnaître d'un coup d'œil. À changer ici, et nulle part ailleurs.
   etage : 'communication' (ce qui fait entrer l'information), 'donnees' (où elle est gardée) ou 'metiers'
   (ce qui la traite). metier : le métier d'un outil de l'étage 'metiers'. Sans url : « bientôt », non cliquable. */
globalThis.QUATOOLS_OUTILS = [
  { id: 'messagerie', etage: 'communication', nom: 'Messagerie', quoi: 'tes conversations', couleur: '#22727F', url: 'https://messagerie.quatools.fr/' },
  { id: 'hub', etage: 'communication', nom: 'Hub', quoi: 'notifications envoyées', couleur: '#66558F', url: 'https://hub.quatools.fr/' },
  { id: 'phone', etage: 'communication', nom: 'Phone', quoi: 'téléphonie', couleur: '#5B6F8C' },
  { id: 'voice', etage: 'communication', nom: 'Voice', quoi: 'dictée et réunions', couleur: '#5B6F8C' },
  { id: 'datawallet', etage: 'donnees', nom: 'DataWallet', quoi: 'notes pour ton assistant', couleur: '#5B6F8C', url: 'https://fluid-store-mcp.quaglieri-alexandre.workers.dev/me' },
  { id: 'planificateur', etage: 'metiers', metier: 'Projets', nom: 'Planificateur', quoi: 'objectifs et tâches', couleur: '#1E3A5F', url: 'https://planificateur.quatools.fr/' },
  { id: 'growth', etage: 'metiers', metier: 'Marketing', nom: 'Growth', quoi: 'trouver des clients', couleur: '#2F7D5B', url: 'https://growth.quatools.fr/' },
  { id: 'facturation', etage: 'metiers', metier: 'Gestion', nom: 'Facturation', quoi: 'devis et factures', couleur: '#B4532A', url: 'https://facturation.quatools.fr/dashboard' },
  { id: 'cours', etage: 'metiers', metier: 'Formation', nom: 'Cours', quoi: 'apprendre', couleur: '#8F6416', url: 'https://cours.quatools.fr/mon-espace' }
];
// Les deux scripts peuvent arriver dans n'importe quel ordre : prévenir un volet déjà posé.
globalThis.dispatchEvent?.(new Event('quatools-outils'));
