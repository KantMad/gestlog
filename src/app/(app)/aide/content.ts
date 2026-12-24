// Contenu du centre d'aide (`/aide`). Version GRAND PUBLIC du guide écrans
// (docs/10-guide-ecrans.md). À tenir en cohérence avec ce guide.

export interface HelpSection {
  h?: string;
  lines: string[];
  tip?: string;
}
export interface HelpArticle {
  id: string;
  icon: string;
  title: string;
  keywords: string;
  /**
   * Marche à suivre, dans l'ordre : « fais ceci, puis cela ». Affichée numérotée, avant
   * les sections.
   *
   * ⚠️ Ce n'est PAS un résumé de la fiche. Les `sections` expliquent *à quoi ça sert* et
   * *ce qu'il faut savoir* ; `etapes` dit *quoi cliquer*. Une fiche qui se contente de
   * reformuler ses sections en liste numérotée n'apporte rien — ne remplir ce champ que
   * lorsqu'il y a une vraie suite de gestes.
   */
  etapes?: string[];
  /**
   * Écran concerné (href du menu). Le centre d'aide en déduit l'emplacement exact
   * (« Menu : Répartition & expédition › À vendre ») via `menuPath`, et l'ajoute à
   * l'index de recherche. On stocke le href, JAMAIS le libellé du groupe : déplacer
   * une entrée de menu met l'aide à jour toute seule.
   * Absent = fiche transverse (concept, parcours) qui ne correspond à aucun écran.
   */
  screen?: string;
  sections: HelpSection[];
}
export interface HelpTheme {
  id: string;
  emoji: string;
  title: string;
  blurb: string;
  articles: HelpArticle[];
}

export const HELP_THEMES: HelpTheme[] = [
  // ─────────────────────────────────────────── Tutoriel
  // Les autres thématiques expliquent chaque écran isolément. Celle-ci est un PARCOURS :
  // l'ordre dans lequel on travaille vraiment, d'une saison qui commence au fichier qu'on
  // envoie à l'usine. C'est ce que lit quelqu'un qui découvre l'outil.
  {
    id: "tutoriel",
    emoji: "🎓",
    title: "Tutoriel : se servir de GestLog",
    blurb: "Le parcours complet, écran par écran, dans l'ordre où on travaille.",
    articles: [
      {
        id: "tuto-demarrage",
        icon: "1\ufe0f\u20e3",
        title: "Démarrer : la saison, puis le menu",
        keywords: "tutoriel démarrer saison menu première connexion débuter prise en main",
        screen: "/dashboard",
        etapes: [
          "En haut de l'écran, ouvre le sélecteur de **saison** et choisis celle sur laquelle tu travailles (AH26, PE27…). Tout l'outil s'y cale : commandes, stocks, exports.",
          "Ton choix est **mémorisé** — tu le retrouveras à ta prochaine connexion, sur tous les écrans.",
          "Dans le menu de gauche, les écrans sont rangés par métier : Marchandise, Commandes, Répartition & expédition, Analyse, Fichiers & exports.",
          "Commence par le **Tableau de bord** : c'est la photo du jour — commandé, livré, facturé, réceptions en attente.",
        ],
        sections: [
          {
            lines: [
              "Si un écran cité dans ce tutoriel n'apparaît pas dans ton menu, c'est qu'il ne t'a pas été ouvert — ce n'est pas une panne.",
            ],
            tip: "Perdue ? Le bouton rond **?** en bas à droite de chaque écran ouvre l'aide de l'écran où tu te trouves.",
          },
        ],
      },
      {
        id: "tuto-donnees",
        icon: "2\ufe0f\u20e3",
        title: "Faire entrer les données",
        keywords: "tutoriel import données synchro automatique fichier déposer annuler",
        screen: "/import",
        etapes: [
          "La plupart des données arrivent **toutes seules, chaque nuit** : commandes clients, produits, codes-barres, stocks, BL et factures. Tu n'as rien à faire.",
          "Ce qui s'importe à la main se fait dans **Import** : commandes clients Texas, commandes fournisseurs, réceptions, stock.",
          "Dépose le fichier, regarde l'**aperçu**, puis valide. L'écran annonce combien de lignes ont été lues et ce qui a été ignoré.",
          "Un import se **défait** : la liste des imports garde chacun d'eux et permet de supprimer ce qu'il a créé.",
        ],
        sections: [
          {
            lines: [
              "Les messages d'erreur d'un import sont presque toujours des **produits inconnus du référentiel** (référence ou code couleur qui ne correspond à rien), pas un problème de fichier.",
            ],
            tip: "Supprimer une **commande fournisseur** supprime aussi ses **réceptions**. L'écran le rappelle avant d'agir.",
          },
        ],
      },
      {
        id: "tuto-verifier",
        icon: "3\ufe0f\u20e3",
        title: "Vérifier avant d'agir",
        keywords: "tutoriel vérifier contrôle écart comparaison sélection tio texas",
        screen: "/controle-tio-texas",
        etapes: [
          "**Contrôle TIO ↔ Texas** : dépose l'export TIO et l'export Texas. L'outil dit si tout a été ressaisi à l'identique — commandes présentes, produits, quantités taille par taille, montants.",
          "**Contrôle commandes** : repère les « sélections », ces lignes où un client n'a commandé qu'une seule taille, pour les faire corriger dans TIO.",
          "**Comparaison** : commandé contre reçu, fournisseur par fournisseur, réception par réception.",
        ],
        sections: [
          {
            lines: [
              "Ces trois écrans ne **modifient rien**. On peut s'en servir autant de fois qu'on veut, sans risque.",
              "C'est le bon moment : corriger avant de répartir évite de refaire la répartition.",
            ],
            tip: "L'écart le plus traître est celui où le **total est juste mais la répartition des tailles diffère**. Seul le contrôle TIO ↔ Texas le voit.",
          },
        ],
      },
      {
        id: "tuto-repartir",
        icon: "4\ufe0f\u20e3",
        title: "Répartir la marchandise",
        keywords: "tutoriel répartition simulation valider priorité plafond échantillon surplus",
        screen: "/allocation",
        etapes: [
          "Ouvre **Répartition** et choisis la commande fournisseur ou la réception à répartir.",
          "Règle les priorités : rang des clients, plafonds, seuil minimum.",
          "Lance la **simulation**. Rien n'est écrit tant que tu n'as pas validé — ajuste autant de fois que nécessaire.",
          "Quand le résultat te convient, **valide** : les livraisons sont créées.",
          "Besoin de garder des pièces de côté ? Passe par **Échantillons** *avant* de répartir : elles sont alors retirées du disponible.",
        ],
        sections: [
          {
            lines: [
              "« Ce qui reste vraiment à répartir » tient compte des pièces déjà promises et des pièces soldées.",
              "Les pièces livrées **en plus** par le fournisseur se répartissent à part, en surplus.",
            ],
            tip: "Une simulation ne bloque rien et ne s'envoie à personne. Tant qu'elle n'est pas validée, elle n'existe que pour toi.",
          },
        ],
      },
      {
        id: "tuto-livrer",
        icon: "5\ufe0f\u20e3",
        title: "Préparer, expédier, suivre",
        keywords: "tutoriel préparation dépôt livraison bl facture caisse expédiée",
        screen: "/deliveries",
        etapes: [
          "**Préparation** : les livraisons à préparer, client par client.",
          "**Vue dépôt** : ce qu'il faut sortir, présenté comme on travaille à l'entrepôt.",
          "Un arrivage fournisseur au dépôt de Sorbiers ? **Placement dépôt** range les cartons de la packing list dans les étagères libres et sort la feuille de manutention.",
          "**Livraisons** : les BL et factures réellement émis par l'entrepôt.",
          "Une livraison passée en **expédiée** part automatiquement à la caisse, en réception de stock. Tu n'as rien à ressaisir.",
        ],
        sections: [
          {
            lines: [
              "Deux notions de « livré » coexistent : celui de l'**entrepôt** (les BL) et celui des **répartitions** que tu as générées. Les deux peuvent différer, et chaque écran précise laquelle il affiche.",
            ],
          },
        ],
      },
      {
        id: "tuto-analyser",
        icon: "6\ufe0f\u20e3",
        title: "Analyser",
        keywords: "tutoriel statistiques tableau de bord récap comparaison à vendre analyse",
        screen: "/statistics",
        etapes: [
          "**Tableau de bord** pour la photo du jour, **Statistiques** pour le détail d'une saison.",
          "**Récap clients** : commandé, livré, reste à livrer, taux — client par client.",
          "**Comparaison saisons** et **Comparaison clients** pour mesurer une évolution.",
          "**À vendre** pour écouler ce qui reste en stock.",
        ],
        sections: [
          {
            lines: [
              "Attention au mot « CA » : selon l'écran, c'est le montant **commandé** ou le montant **facturé**. Chaque fiche le précise.",
            ],
          },
        ],
      },
      {
        id: "tuto-exports",
        icon: "7\ufe0f\u20e3",
        title: "Sortir un fichier Excel",
        keywords: "tutoriel export excel fichier télécharger usine caisse lancement",
        screen: "/export",
        etapes: [
          "Tous les exports Excel sont regroupés dans **Exports** ; chaque carte dit ce qu'elle produit et sur quel périmètre.",
          "Choisis ton périmètre (saison, catalogue, boutiques…), puis télécharge — le fichier se génère à la demande.",
          "Pour l'usine : **Lancement de commande** et **Répartition magasin** (un onglet par fournisseur).",
          "Pour la caisse : **Fichier d'intégration CC**.",
        ],
        sections: [
          {
            lines: [
              "Un export volumineux annonce le nombre de lignes **avant** le téléchargement : c'est le moment de resserrer le périmètre si le chiffre paraît énorme.",
            ],
            tip: "Les codes-barres sortent en **texte**, jamais en nombre : un EAN converti en nombre perdrait ses zéros de tête.",
          },
        ],
      },
      {
        id: "tuto-bulle",
        icon: "💬",
        title: "La bulle « ? » : l'aide de l'écran où tu es",
        keywords: "bulle point interrogation aide contextuelle écran panneau raccourci",
        etapes: [
          "En bas à droite de **chaque écran**, un bouton rond **?**.",
          "Clique : l'aide de l'écran où tu te trouves s'ouvre sur le côté, sans rien quitter.",
          "Tu y trouves la marche à suivre, à quoi sert l'écran et les pièges à connaître.",
          "Le lien en bas du panneau ouvre **tout le centre d'aide**, avec la recherche.",
        ],
        sections: [
          {
            lines: [
              "Si un écran n'a pas encore de fiche, la bulle te l'annonce et propose la recherche plutôt que de rester muette.",
            ],
            tip: "Au clavier : **Échap** referme le panneau.",
          },
        ],
      },
    ],
  },

  // ─────────────────────────────────────────── Bien démarrer
  {
    id: "demarrer",
    emoji: "🧭",
    title: "Bien démarrer",
    blurb: "Comprendre l'outil et se repérer en 5 minutes.",
    articles: [
      {
        id: "se-reperer",
        icon: "\ud83e\udded",
        title: "Se repérer dans le menu",
        keywords: "menu navigation sidebar barre latérale groupe sous-menu écran accès trouver",
        sections: [
          {
            lines: [
              "Le menu de gauche est **rangé par étape du travail**, pas par ordre d'arrivée des fonctionnalités. Chaque groupe se déplie d'un clic.",
              "**Tableau de bord** et **BtoC** restent au premier niveau : ce sont les deux écrans consultés en permanence, ils ne coûtent jamais un clic de plus.",
            ],
          },
          {
            h: "Les groupes",
            lines: [
              "**Marchandise** — Import, Correction réception, Comparaison, Échantillons, Infos produits. Tout ce qui concerne la marchandise qui arrive.",
              "**Commandes** — Commandes client, Lancement de commande, Contrôle commandes, Vente en conditionnelle.",
              "**Répartition & expédition** — Répartition, Répartition magasin, Préparation, Livraisons, Vue dépôt, Récap clients, À vendre. Le parcours du stock jusqu'à la boutique.",
              "**Analyse** — Statistiques, Comparaison saisons / catalogues, Comparaison clients.",
              "**Fichiers & exports** — Fichier d'intégration CC, Exports.",
              "**Réglages** — Configuration, et Utilisateurs pour les administrateurs.",
            ],
          },
          {
            h: "Ce qui est retenu pour toi",
            lines: [
              "Les groupes que tu **replies restent repliés** d'une visite à l'autre : c'est ta préférence, l'outil s'en souvient.",
              "Le groupe de la page où tu te trouves **s'ouvre toujours** — impossible de se perdre.",
              "Quand un groupe replié contient la page courante, une **petite pastille** apparaît à droite de son nom.",
            ],
            tip: "Le **Centre d'aide** et **Mon compte** sont en bas du menu, séparés du reste : ils sont accessibles à tout le monde, tout le temps. 🆘",
          },
          {
            h: "Tu ne sais pas où se trouve un écran ?",
            lines: [
              "Cherche-le ici : **chaque fiche d'aide affiche son emplacement dans le menu**, juste sous son titre — par exemple *Menu : Répartition & expédition › À vendre*.",
              "Cet emplacement est **cliquable** : il t'emmène directement sur l'écran.",
              "Tu peux même taper le nom du groupe dans la recherche (« répartition & expédition ») pour voir tout ce qu'il contient.",
            ],
          },
          {
            h: "Tu ne vois pas tous ces écrans ?",
            lines: [
              "C'est normal : chaque utilisateur n'a accès qu'aux écrans qu'un administrateur lui a accordés. Le menu **masque** simplement le reste.",
              "Un groupe dont tu n'as aucun écran **n'apparaît pas du tout**, et un groupe où tu n'as qu'un seul écran s'affiche **directement en ligne**, sans sous-menu.",
              "Si un écran te manque pour travailler, demande-le à ton administrateur — il l'ajoute depuis **Réglages → Utilisateurs**.",
            ],
          },
        ],
      },
      {
        id: "cest-quoi",
        icon: "👋",
        title: "C'est quoi GestLog ?",
        keywords: "gestlog présentation vue ensemble mcs logistique",
        sections: [
          {
            lines: [
              "GestLog est l'outil qui **suit tes commandes B2B de A à Z** : de la commande passée par une boutique jusqu'à la livraison, en passant par la réception des fournisseurs et la **répartition** du stock.",
              "Il gère aussi le **BtoC** (la boutique en ligne) dans un espace séparé.",
            ],
          },
          {
            h: "En une phrase",
            lines: [
              "Les commandes arrivent, les fournisseurs livrent, tu **répartis** ce qui est reçu entre les boutiques selon des priorités, puis tu **prépares et expédies** les livraisons.",
            ],
            tip: "Perdu ? Reviens toujours à la logique : **Commande → Réception → Répartition → Livraison.**",
          },
        ],
      },
      {
        id: "sources",
        icon: "🔌",
        title: "D'où viennent les données ? (TIO, Texas, Woo)",
        keywords: "source données tio texas woocommerce asti tech in touch n8n erp",
        sections: [
          {
            h: "Trois systèmes alimentent GestLog",
            lines: [
              "**TIO** (éditeur *Tech in Touch*) : l'outil où sont **saisies les commandes B2B**. Il se synchronise **tout seul** avec GestLog (via un automate n8n).",
              "**Texas Win** (éditeur *Asti*) : l'**ERP**. Après validations et corrections, il sort les **vraies** données de commande. Elles s'importent **à la main** (Import → Commandes clients (Texas)).",
              "**WooCommerce** : la **boutique en ligne** (BtoC), dans son propre espace.",
            ],
          },
          {
            h: "Le point important",
            lines: [
              "Pour une saison, GestLog affiche **Texas si tu l'as importé**, sinon **TIO** en repli. Texas est la **source de vérité**, TIO reste en **archive**.",
            ],
            tip: "Tant que tu n'importes pas de Texas pour une saison, **rien ne change** : tu continues à voir les données TIO comme avant. 👌",
          },
        ],
      },
      {
        id: "parcours",
        icon: "🛤️",
        title: "Le parcours d'une commande (bout en bout)",
        keywords: "flux parcours étapes commande réception répartition livraison workflow",
        sections: [
          {
            h: "Les grandes étapes",
            lines: [
              "1. **Commandes** : les boutiques commandent (TIO auto, ou import Texas).",
              "2. **Commande fournisseur** : tu importes ce qui a été commandé aux fournisseurs.",
              "3. **Réception** : tu importes ce que le fournisseur a **réellement livré** → ça devient ton **stock disponible**.",
              "4. **Répartition** : tu partages ce stock entre les boutiques selon leurs priorités.",
              "5. **Préparation → Dépôt → Livraisons → Caisse** : tu prépares, expédies, et le stock arrive en magasin.",
            ],
          },
          {
            lines: [
              "À côté, la **Comparaison commande/réception** te montre les écarts, et le **Dashboard / Statistiques** analysent tout ça.",
            ],
          },
        ],
      },
      {
        id: "saison-memorisee",
        icon: "\ud83d\udccc",
        title: "Ta saison est mémorisée",
        keywords: "saison sélection mémorisée conservée changement page connexion utilisateur",
        sections: [
          {
            lines: [
              "La saison choisie en haut de l'écran est **conservée** : tu la retrouves telle quelle en changeant de page, en te reconnectant, ou en revenant le lendemain.",
              "Elle est mémorisée **pour toi seul** : si un collègue se connecte sur le même ordinateur, il retrouve la sienne, pas la tienne.",
            ],
            tip: "Si la saison que tu avais choisie a été supprimée entre-temps, l'outil revient automatiquement sur la saison active. 🗓️",
          },
        ],
      },
      {
        id: "saisons",
        icon: "📅",
        title: "Les saisons",
        keywords: "saison sélecteur active cible ah26 fw26 catalogue",
        sections: [
          {
            lines: [
              "Presque tout dans GestLog est **rangé par saison** (ex. AH26, PE27…). Le **sélecteur de saison** en haut choisit la saison que tu regardes.",
              "À l'**import**, il y a un sélecteur séparé : la **saison cible**, pour être sûr de ranger le fichier au bon endroit.",
            ],
            tip: "Une commande ne peut exister que dans **une seule saison**. Si un numéro existe déjà ailleurs, l'import le refuse — c'est voulu.",
          },
        ],
      },
    ],
  },

  // ─────────────────────────────────────────── Importer & corriger
  {
    id: "import",
    emoji: "📥",
    title: "Importer & corriger",
    blurb: "Faire entrer les données, et réparer une erreur sans tout refaire.",
    articles: [
      {
        id: "import-commandes",
        icon: "🧾",
        title: "Importer les commandes clients (Texas)",
        keywords: "import commandes clients texas erp source vérité onglet tio synchro",
        screen: "/import",
        sections: [
          {
            h: "Un seul onglet : Commandes clients (Texas)",
            lines: [
              "Les commandes clients s'importent **uniquement depuis le fichier Texas (l'ERP)** : ce sont les données de référence.",
              "Dès que tu l'importes, **cette saison bascule sur Texas** (la vérité) et tous les écrans B2B s'appuient dessus.",
            ],
          },
          {
            h: "Et les commandes TIO ?",
            lines: [
              "Elles **arrivent toutes seules** par la synchro automatique — il n'y a **rien à importer à la main**.",
              "Elles restent visibles en **archive** tant qu'aucun fichier Texas n'a été importé pour la saison.",
            ],
            tip: "Si tu déposes un ancien export « commande client » TIO, l'outil te le dira : ce format n'est plus importé manuellement. 🙂",
          },
          {
            h: "Comment faire",
            lines: [
              "Choisis la **saison cible** en haut, va sur l'onglet **Commandes clients (Texas)**, dépose le fichier, vérifie le nombre de lignes, puis **Importer**.",
              "Le résultat indique les lignes importées et les éventuelles erreurs.",
            ],
            tip: "Un **« produit introuvable »** n'est jamais anodin : la ligne est **ignorée**. Le plus souvent c'est un **code couleur différent** entre le fichier et le référentiel (→ crée une **équivalence couleur**), ou un **produit pas encore synchronisé** depuis TIO. Voir la fiche « Équivalences de code couleur ».",
          },
        ],
      },
      {
        id: "import-fournisseur",
        icon: "🏭",
        title: "Importer les commandes fournisseurs",
        keywords: "import commande fournisseur statgen texas générateur statistiques cde négoce gamme saison code produit créé coloris 0 ligne prête",
        screen: "/import",
        sections: [
          {
            lines: [
              "Le fichier vient de **Texas** : Statistiques → **Générateur de statistiques**, origine **Cde négoce**, **Export vers Excel** + **Export détail des rubriques**, type **Statistiques par taille**.",
              "Filtre : **Saison** = la saison + TDH (ex. **S27,TDH**) et **Soldé = N** seulement, sinon les anciennes commandes TDH remontent.",
              "Champs : Code saison, N° commande PF fournisseur, Code fournisseur, Code produit fini. Conseillé : Clé Langue+Gamme, Taille début, Taille fin.",
              "Dans GestLog : choisis la saison en haut, onglet **Commandes fournisseurs** (pas Commandes clients, sinon « 0 ligne prête »), dépose le fichier, puis **Importer**.",
              "Le n° de commande et le fournisseur sont **lus dans le fichier**. Un fichier peut contenir **plusieurs commandes**. Réimporter le même fichier met à jour sans doublon.",
              "Un **nouveau coloris** est **créé automatiquement** avec les tailles des autres coloris de la même référence. Une référence **totalement nouvelle** n'est créée que si le fichier contient Clé Langue+Gamme et Taille début/fin.",
            ],
            tip: "L'import fournisseur porte aussi le **code saison** (W26, S27…) utilisé par l'**export réceptions**. Si cet export est vide, c'est souvent qu'il faut **réimporter la commande fournisseur**.",
          },
        ],
      },
      {
        id: "import-reception",
        icon: "📦",
        title: "Importer les réceptions",
        keywords: "import réception packing list colisage tailles auto rattachement",
        screen: "/import",
        sections: [
          {
            lines: [
              "Dépose la **liste de colisage (packing list)**. Les tailles sont repérées **par leur nom** (l'ordre des colonnes n'a pas d'importance).",
              "Deux présentations passent : **une colonne par taille** (S, M, L…), ou **une ligne par taille** avec des colonnes `Taille` et `Quantité`. 👍",
              "Le n° de commande fournisseur est **facultatif** : sans lui, la réception se rattache **automatiquement** à la commande de la saison qui contient ces produits.",
            ],
            tip: "Importe la **commande fournisseur d'abord**, sinon l'auto-rattachement ne trouve rien.",
          },
          {
            h: "Un produit du colisage n'a pas été importé ?",
            lines: [
              "Le résultat d'import te dit **combien de pièces** n'ont pas été prises et **pourquoi**, produit par produit. Lis le cadre rouge : la cause y est écrite en clair.",
              "**La référence existe mais pas dans cette couleur** → c'est le code couleur qui diffère. Vérifie le colisage, ou crée une **équivalence de couleur** dans Infos produits.",
              "**La référence est inconnue** → le plus souvent le fournisseur a livré un produit **non commandé**, ou le colisage comporte une coquille. L'outil te dit si la référence figure ou non dans la commande fournisseur.",
              "Un produit n'est **jamais créé** depuis une réception : c'est une sécurité pour ne pas fabriquer un produit fantôme à partir d'une erreur de saisie du fournisseur. Passe par la **commande fournisseur**, qui elle crée les produits manquants.",
            ],
            tip: "Le reste de la réception est bien enregistré : seules les lignes non résolues sont écartées. 👍",
          },
        ],
      },
      {
        id: "import-reception-plus",
        icon: "🧾",
        title: "Réceptions : choisir la commande et formats reconnus",
        keywords: "réception commande fournisseur rattacher recherche format packing list imder club ju récapitulatif colisage",
        screen: "/import",
        sections: [
          {
            lines: [
              "Une réception doit être rattachée à **une commande fournisseur**. Quand le fichier de colisage ne porte pas le numéro de commande, tu peux désormais **la chercher**.",
            ],
          },
          {
            h: "Rattacher la bonne commande",
            lines: [
              "Sous le fichier, le champ **« Commande fournisseur à rattacher »** propose les commandes **déjà importées dans la saison** : tape un numéro ou un nom de fournisseur et choisis dans la liste (n° + fournisseur + nombre de références).",
              "**Laissé vide**, GestLog rattache **automatiquement** la réception à la commande de la saison qui contient le plus de produits reçus.",
              "Le champ reste libre : tu peux saisir un numéro qui n'est pas dans la liste.",
            ],
            tip: "En cas de doute, choisis explicitement la commande : le rattachement automatique se trompe si deux commandes partagent les mêmes références. 🎯",
          },
          {
            h: "Les formats de colisage reconnus",
            lines: [
              "GestLog s'adapte à des mises en page très différentes : il repère les colonnes **par leur nom**, l'en-tête peut être **plus bas** dans la feuille (un titre au-dessus ne gêne pas), et les tailles peuvent être **en colonnes** ou **en lignes**.",
              "Les libellés français sont acceptés (`REFERENCE produit fini`) comme les anglais (`FULL MCS PRODUCT REF`).",
              "Les fichiers contenant **le détail par colis puis un récapitulatif** en bas sont gérés : seul le détail est compté. ⚠️ Sans ça, le récapitulatif était relu comme du détail et les quantités **doublaient**.",
            ],
            tip: "Après import, compare toujours le **total annoncé** à la ligne « TOTAL » de ton fichier : c'est le contrôle le plus rapide. ✅",
          },
        ],
      },
      {
        id: "import-reception-multi",
        icon: "\u2702\ufe0f",
        title: "Un fichier, plusieurs commandes fournisseur",
        keywords: "réception colisage packing list plusieurs commandes fournisseur séparer découper multiple",
        screen: "/import",
        sections: [
          {
            lines: [
              "Un même fichier de colisage couvre souvent **plusieurs commandes fournisseur**. GestLog le détecte et crée **une réception par commande**.",
              "Il se sert de la colonne **COMMANDE FOURNISSEUR** du fichier : chaque ligne part sur la commande qui est écrite en face d'elle.",
            ],
            tip: "Exemple réel : un colisage KATA contenant 990 pièces pour la commande 100748 et 5 pièces pour la 100747 donne bien deux réceptions distinctes. ✂️",
          },
          {
            h: "Ce que tu vois à l'écran",
            lines: [
              "Dès que tu déposes le fichier, un encadré orange liste les commandes trouvées : **numéro, nombre de lignes, nombre de pièces et fournisseur**.",
              "Une commande que GestLog ne connaît pas dans la saison est signalée « **commande inconnue de cette saison** » — importe-la d'abord.",
              "La case **« Créer une réception par commande »** est cochée par défaut. Décochée, tout part sur une seule commande.",
            ],
          },
          {
            h: "Bon à savoir",
            lines: [
              "Quand le fichier porte les numéros de commande, **le champ de saisie disparaît** : le fichier fait autorité, il n'y a plus rien à choisir.",
              "Chaque réception créée porte un numéro du type **RECEP-100748**, pour retrouver facilement laquelle vient de quelle commande.",
              "S'il y a un avertissement (produit introuvable par exemple), il est **préfixé du numéro de commande** pour savoir d'où il vient.",
            ],
          },
        ],
      },
      {
        id: "import-stock",
        icon: "🏷️",
        title: "Importer le stock",
        keywords: "import stock mapping colonnes excel générique",
        screen: "/import",
        sections: [
          {
            lines: [
              "Le stock s'importe depuis un **Excel générique** : tu **associes toi-même** chaque colonne (référence, couleur, tailles) grâce au mapping affiché après le dépôt.",
            ],
          },
        ],
      },
      {
        id: "corriger-reception",
        icon: "🛠️",
        title: "Corriger une réception",
        keywords: "corriger réception éditeur couleur échangée quantité total",
        screen: "/import/receptions",
        sections: [
          {
            h: "À quoi ça sert",
            lines: [
              "Réparer une réception **fausse sur quelques lignes** (ex. deux couleurs échangées) **sans tout réimporter**.",
            ],
          },
          {
            h: "Comment faire",
            lines: [
              "Depuis **Comparaison** (bouton « Corriger une réception ») ou le bloc « Imports récents ».",
              "Choisis la réception, puis **change la couleur** d'une ligne (menu déroulant), **ajuste les quantités**, ajoute/supprime des lignes. Le **total en bas se met à jour** en direct.",
              "Pour **échanger 2 couleurs** : change la couleur sur chacune des 2 lignes, puis enregistre.",
            ],
            tip: "Après correction, va sur **Répartition** et clique **Relancer** : la répartition se recalcule sur les nouvelles quantités. 🔄",
          },
        ],
      },
      {
        id: "corriger-reception-doublons",
        icon: "🔗",
        title: "Corriger une réception : lignes en double",
        keywords: "corriger réception doublon fusion même produit couleur addition quantités",
        screen: "/import/receptions",
        sections: [
          {
            lines: [
              "Dans l'éditeur de correction, si **deux lignes désignent le même produit** (même référence **et** même code couleur), GestLog les **fusionne à l'enregistrement** en additionnant les quantités taille par taille.",
              "Avant, l'enregistrement était refusé avec un message d'erreur et il fallait fusionner à la main.",
            ],
            tip: "C'est normal et fréquent : un même produit arrive souvent réparti sur **plusieurs colis**. L'import fait déjà la somme, la correction aussi. ➕",
          },
        ],
      },
      {
        id: "annuler-import",
        icon: "🗑️",
        title: "Annuler / supprimer un import",
        keywords: "supprimer import annuler récent erreur ratée écraser",
        screen: "/import",
        sections: [
          {
            lines: [
              "En bas de l'écran **Import**, le bloc « Imports récents (supprimables) » liste tes imports. Le bouton **Supprimer** (confirmation en 2 temps) efface les données créées par cet import.",
            ],
            tip: "⚠️ Supprimer une **commande fournisseur** supprime aussi ses **réceptions**. Les imports faits avant cette fonctionnalité s'affichent « non supprimable ».",
          },
        ],
      },
    ],
  },

  // ─────────────────────────────────────────── Répartir le stock
  {
    id: "repartition",
    emoji: "🎯",
    title: "Répartir le stock",
    blurb: "Partager équitablement ce qui a été reçu entre les boutiques.",
    articles: [
      {
        id: "comprendre-repartition",
        icon: "⚖️",
        title: "Comprendre la répartition",
        keywords: "répartition allocation simulation stock insuffisant règles priorité",
        screen: "/allocation",
        sections: [
          {
            lines: [
              "Quand le stock reçu **ne suffit pas** pour toutes les commandes, la répartition décide **qui reçoit quoi**, selon les priorités configurées.",
              "Elle se base sur la **demande** (commandes clients de la source active) et sur le **stock réellement reçu** (les réceptions).",
            ],
          },
          {
            h: "Bon à savoir",
            lines: [
              "Le moteur ne peut **jamais allouer plus que ce qui a été reçu**. Si tu as reçu 0, il alloue 0.",
              "Il évite les **trous de taille**, essaie que **chaque boutique reçoive quelque chose**, et respecte l'**ordre de priorité** (le rang).",
            ],
          },
        ],
      },
      {
        id: "config-priorites",
        icon: "🥇",
        title: "Configurer les priorités (rang, plafonds, seuil)",
        keywords: "configuration rang ranking plafond pourcentage seuil rotation client saison",
        screen: "/configuration",
        sections: [
          {
            h: "Dans l'écran Configuration",
            lines: [
              "**Rang** : la priorité de la boutique. **Plus petit = servi en premier** (rang 1 = prioritaire).",
              "**% max commande / % max ligne** : la coupe maximale autorisée (protège tes meilleurs clients d'une réduction trop forte).",
              "**Seuil min.** : en dessous de X pièces, on ne livre pas (évite les micro-livraisons).",
              "**Rotation** : départage deux boutiques de même rang.",
            ],
            tip: "Ces réglages sont **par client ET par saison**. Sans configuration active pour une boutique, aucune règle ne s'applique à elle.",
          },
        ],
      },
      {
        id: "lancer-simulation",
        icon: "▶️",
        title: "Lancer et ajuster une simulation",
        keywords: "simulation lancer relancer ajuster manuel filtre vue produit boutique persistance",
        screen: "/allocation",
        sections: [
          {
            lines: [
              "Choisis tes filtres (catalogue, boutiques, fournisseurs…) puis **Lancer la simulation**.",
              "Le **filtre catalogue** te permet de ne répartir qu'un catalogue de vente, même quand la réception fournisseur couvre plusieurs catalogues. Les réassorts n'appartiennent à aucun catalogue : ils n'apparaissent donc pas quand tu en choisis un.",
              "Bascule entre la vue **par boutique** et **par produit**. En vue produit, l'en-tête montre **Commandé / Reçu / Écart / Alloué**.",
              "Tu peux **modifier une quantité à la main** en cliquant sur une cellule.",
              "Le **filtre réception** (Tout / Réceptionné / Non réceptionné) masque les produits selon leur réception.",
              "Le bloc **Périmètre de l'export EAN** limite le fichier à certains **fournisseurs** et/ou **boutiques**. Il ne touche pas au calcul, et il est **séparé** du périmètre de validation : tu peux exporter une boutique sans pour autant ne valider qu'elle.",
              "Le bouton **Pièces non réparties** sort un Excel de ce que tu **laisses au fournisseur** : pour chaque produit et chaque taille, le disponible (ou le prévu prod), ce qui est réparti et ce qui reste. Deux onglets : une **synthèse par produit** (tailles en colonnes) et le **détail par taille** avec l'EAN. Il tient compte de tes ajustements à la main et du filtre **fournisseurs** du périmètre d'export.",
              "Le bouton **Export par boutique** sort un Excel avec **un onglet par boutique** (une ligne par référence et couleur, tailles en colonnes, avec les totaux) et un onglet **Récapitulatif**. Il tient compte de tes ajustements à la main et du périmètre d'export (fournisseurs / boutiques).",
            ],
            tip: "La simulation est **conservée quand tu changes de page** : tu la retrouves telle quelle (avec tes ajustements) sans la relancer. 💾",
          },
          {
            h: "Reprendre une répartition depuis son fichier",
            lines: [
              "Le bouton **Importer une répartition** rejoue une répartition à partir de son **fichier EAN** (celui du bouton « Export EAN »).",
              "Utile si tu as **perdu ta simulation** (page rafraîchie, session expirée) mais que tu avais exporté le fichier : réimporte-le et tu retrouves exactement le même résultat.",
              "Le **fichier fait foi** : aucune règle n'est recalculée. Les quantités commandées, elles, sont relues automatiquement pour afficher les écarts. Ensuite, valide comme d'habitude.",
            ],
            tip: "En mode import, les filtres du haut d'écran sont ignorés : le fichier définit la répartition, il doit pouvoir se reposer en entier. 📄",
          },
        ],
      },
      {
        id: "repartition-production",
        icon: "🏭",
        title: "Répartir sur la production prévue, puis reprendre à la réception",
        keywords: "production prévue prod quantités produites fichier fournisseur prévisionnel reprise réception écart en plus en moins fortius",
        screen: "/allocation",
        sections: [
          {
            h: "1. Avant la réception : répartir sur la prod",
            lines: [
              "En haut de l'écran Répartition, choisis **Répartir sur : Production prévue**.",
              "Clique **Importer un fichier de prod** et choisis le fichier des quantités produites (colonnes Référence, Coloris, une colonne par taille, Total). Le fournisseur est retrouvé tout seul.",
              "Lance la simulation, ajuste comme d'habitude, puis **Enregistrer la répartition prod**.",
            ],
            tip: "Cette répartition est **provisoire** (« Prévisionnel (prod) ») : elle ne bloque aucun stock et ne crée **aucune livraison**. Elle reste intacte quoi qu'il arrive ensuite.",
          },
          {
            h: "2. À la réception : reprendre le travail",
            lines: [
              "Choisis **Répartir sur : Réception fournisseur**, puis dans **Reprendre le travail d'une répartition prod**, choisis la répartition prod. Filtre sur le fournisseur et lance la simulation.",
              "Chaque produit reprend ce qui avait été fait sur la prod, ajustements compris. Le tableau **Écarts production ↔ réception** montre ce qui a changé :",
              "**Identique** : rien à faire. **En plus** : le bouton **+N à répartir** place les pièces en trop (d'abord chez les boutiques coupées). **En moins** : les pièces manquantes ont été reprises aux boutiques les mieux servies (colonne *Repris aux boutiques*).",
              "Décoche **Reprendre la prod** sur un produit pour le recalculer entièrement à partir de la réception.",
              "Sous chaque boutique, *prod : 8 (−2)* rappelle ce que la prod lui donnait quand ça a changé.",
              "**Valide** : c'est cette nouvelle répartition qui sert aux livraisons. Elle est liée à la répartition prod, qui n'est pas modifiée.",
            ],
            tip: "Si une boutique a baissé sa commande depuis la prod, on ne lui laisse pas plus que sa nouvelle commande. Les pièces en trop qu'elle avait reçues volontairement (« Répartir surplus ») sont gardées.",
          },
        ],
      },
      {
        id: "reste-a-repartir",
        icon: "🧮",
        title: "Ce qui reste vraiment à répartir",
        keywords: "reste à livrer disponible engagé déjà réparti deuxième réception partielle stock réel dispo",
        screen: "/allocation",
        sections: [
          {
            lines: [
              "C'est **le point le plus important** de l'écran Répartition, et le plus souvent mal compris : ni la colonne **Cmd. clients**, ni la colonne **Reçu fourn.** ne servent directement au calcul.",
              "GestLog raisonne sur **ce qu'il reste à faire** : le **reste à livrer** d'un côté, le **stock encore libre** de l'autre.",
            ],
            tip: "Règle à retenir : **on ne répartit jamais deux fois la même pièce, et on ne redemande jamais ce qui est déjà livré.**",
          },
          {
            h: "Une réception en plusieurs fois : l'exemple à connaître",
            lines: [
              "Une boutique commande **3 polos bleus en L**.",
              "**1ʳᵉ réception** : 1 polo arrive. Tu le répartis, tu valides. Il en reste **2 à livrer**.",
              "**2ᵉ réception** : les 2 polos manquants arrivent. Dans la répartition, la boutique n'affiche plus 3 mais **2** — et il y a **2** pièces disponibles. **La commande est complète, écart à zéro.**",
              "Sans ce mécanisme, la boutique réafficherait **3** demandés face à **2** disponibles : elle paraîtrait coupée d'une pièce alors qu'elle est parfaitement servie.",
            ],
            tip: "Le polo déjà réparti n'est **plus jamais** repris : ni dans la commande, ni dans le stock. 🎯",
          },
          {
            h: "La colonne « Cmd. clients » = le reste à livrer",
            lines: [
              "Ce n'est **pas** la commande d'origine, mais ce qu'il reste dû à la boutique : **commande − déjà livré** dans les répartitions validées, **taille par taille**.",
              "Une ligne entièrement livrée **disparaît** de l'écran : il n'y a plus rien à en faire.",
              "Si une boutique a **plusieurs commandes** du même produit, le déjà-livré s'impute sur ses lignes dans l'ordre.",
            ],
          },
          {
            h: "La tuile « Dispo » = le stock encore libre",
            lines: [
              "Le **disponible** vaut : **Reçu − échantillons − pièces déjà réparties dans une répartition validée**.",
              "Sous « Reçu fourn. », deux mentions expliquent l'écart quand il y en a un : **« dont N éch. »** (mises de côté pour le contrôle qualité) et **« dont N engagé »** (déjà promises à des boutiques).",
              "Exemple lu à l'écran : *Reçu 117, dont 1 éch., dont 116 engagé → **Dispo 0***. Tout est déjà parti, il n'y a plus rien à répartir sur ce produit.",
            ],
            tip: "Le **surplus** et tes **saisies manuelles** sont plafonnés au **Dispo**, jamais au Reçu : impossible de réattribuer une pièce déjà promise. 🔒",
          },
          {
            h: "Les produits entièrement écoulés sont masqués",
            lines: [
              "Un produit reçu dont il ne reste **rien** n'apparaît plus dans la liste : il n'afficherait que des lignes à 0 en « Annulé » à −100 %, ce qui laisse croire à tort que les boutiques n'ont pas été servies — alors qu'elles l'ont été, dans la répartition précédente.",
              "Rien ne disparaît en douce : la barre d'outils affiche **« Afficher les N produits entièrement engagés »** si tu veux les revoir.",
              "Ils sont aussi **exclus de la validation** : une répartition n'enregistre que ce qu'elle distribue réellement.",
            ],
            tip: "Un produit **jamais reçu** n'est pas concerné : c'est le filtre **Non réceptionné** qui te le montre. 📦",
          },
          {
            h: "Deux règles que le moteur ne transgresse jamais",
            lines: [
              "**Une taille ne se transforme pas en une autre.** Si une boutique est servie en S et en L mais qu'il n'existe aucun M, GestLog ne « convertit » pas un S en M pour boucher le trou — sinon on promettrait un M qui n'existe pas.",
              "**Pas de trou de taille.** Quand le trou ne peut pas être comblé faute de stock, GestLog retire le plus petit des deux blocs qui l'entourent, et les pièces retirées **repartent au stock** pour d'autres boutiques.",
            ],
            tip: "Ces pièces libérées ne sont pas perdues : elles se retrouvent dans le **surplus**, que tu peux placer à la main. ♻️",
          },
        ],
      },
      {
        id: "exclure-produit",
        icon: "🚫",
        title: "Écarter un produit d'une répartition",
        keywords: "exclure produit défectueux problème réception ne pas livrer coche case exclusion",
        screen: "/allocation",
        sections: [
          {
            lines: [
              "Il arrive qu'un produit **ne doive pas partir** : réception défectueuse, erreur de coloris, doute sur la qualité… Tu peux l'**écarter** de la répartition en cours.",
              "Passe en vue **Par produit**. À côté de la référence, coche **« Exclure de la répartition »**.",
            ],
            tip: "Pas besoin de justifier : c'est une simple coche, sans motif à saisir. ✍️",
          },
          {
            h: "Ce que ça fait",
            lines: [
              "Le produit est **écarté de la répartition et de la validation** : ses lignes ne seront **pas enregistrées**.",
              "La carte du produit devient **grisée** et sa référence **barrée** — il reste visible pour que tu puisses revenir en arrière.",
              "La barre d'outils affiche un rappel rouge **« N produits exclus »**, et le bouton de validation indique le nombre exact de lignes qui partiront.",
              "Comme rien n'est enregistré, **le stock n'est pas consommé** : ces pièces resteront disponibles pour une répartition ultérieure, une fois le problème réglé.",
            ],
            tip: "L'exclusion vise le couple **référence + couleur** en entier, pour toutes les boutiques à la fois. Pour ne retirer qu'une boutique ou une taille, mets plutôt la quantité à **0** à la main. 🎯",
          },
          {
            h: "Revenir en arrière",
            lines: [
              "Décoche la case : le produit repart normalement dans la répartition et la validation.",
              "Ton choix est **conservé si tu relances la simulation** — c'est une décision métier, pas un réglage d'affichage. Il est en revanche remis à zéro si tu **changes de saison**.",
            ],
          },
        ],
      },
      {
        id: "echantillons",
        icon: "🧪",
        title: "Mettre des pièces de côté (échantillons)",
        keywords: "échantillon shipment sample contrôle qualité siège prélever retirer disponible",
        screen: "/samples",
        sections: [
          {
            lines: [
              "L'écran **Échantillons** sert à mettre de côté des pièces que le **siège récupère pour contrôler la qualité**. Elles ne partiront jamais en boutique.",
              "Deux façons de travailler : choisis une **réception** pour voir **tous les produits** de cette livraison, ou tape une **référence** pour voir ses coloris (toutes réceptions confondues). Tu peux combiner les deux.",
              "Dans les deux cas tu obtiens un **tableau couleurs × tailles** : tu saisis les quantités dans les cases, puis tu cliques **Enregistrer** une seule fois.",
              "Sous chaque case : la quantité **reçue** (tu ne peux pas prélever au-delà), puis l'**excédent** — en vert s'il y a plus de pièces que les boutiques n'en ont commandé. **C'est là qu'il faut prélever** : ça ne pénalise personne. Le second chiffre, en gris, est l'écart avec la commande fournisseur.",
              "Ces pièces sont aussitôt **retirées du disponible à la répartition** : elles ne seront donc jamais attribuées à une boutique.",
            ],
            tip: "La **réception n'est pas modifiée** : elle garde ce que le fournisseur a livré. C'est normal de voir « Reçu 117 » avec la mention « dont 2 éch. » — seules 115 pièces sont réparties. 👌",
          },
          {
            h: "Si les pièces sont déjà attribuées à des boutiques",
            lines: [
              "**Avant même de saisir**, clique sur une **référence** dans la grille : le détail se déplie et te montre **quelle boutique a déjà quelles tailles**.",
              "Les cases **vertes avec un +N** signalent des pièces que la répartition a données **au-delà de ce que la boutique avait commandé** (du surplus). C'est là qu'il faut prélever en priorité : la boutique ne les avait pas demandées.",
              "Sous chaque quantité, une petite case te permet de **mettre cette pièce de côté** : tu saisis le nombre, puis **Mettre de côté (échantillon)**. En **un seul geste**, la pièce sort de la commande de cette boutique **et** du disponible fournisseur, et apparaît dans la liste des échantillons. C'est exactement le mouvement d'un prélèvement pour contrôle qualité.",
              "Quand tu prélèves des pièces qu'une **répartition validée** a déjà distribuées, l'outil t'arrête et affiche les boutiques concernées.",
              "Tu choisis **chez qui reprendre** les pièces (une proposition est pré-remplie, en commençant par les boutiques les mieux servies), puis tu confirmes. **Rien n'est enregistré avant ta confirmation.**",
              "La répartition validée est alors corrigée, et une trace est ajoutée dans ses notes.",
            ],
            tip: "⚠️ Si tu as **déjà généré les livraisons** de cette répartition, elles ne se mettront pas à jour : reprends plutôt des pièces là où il y a de l'excédent (chiffre vert).",
          },
          {
            h: "Changer d'avis",
            lines: [
              "La corbeille en bout de ligne **annule un prélèvement** : les pièces redeviennent disponibles.",
              "Dans les deux cas (ajout ou retrait), pense à **relancer la simulation** de répartition pour que le changement soit pris en compte.",
            ],
          },
        ],
      },
      {
        id: "surplus",
        icon: "➕",
        title: "Répartir le surplus (pièces livrées en plus)",
        keywords: "surplus pièces en plus répartir bouton livré fournisseur exception taille",
        screen: "/allocation",
        sections: [
          {
            lines: [
              "Si un fournisseur a livré **plus** que commandé, un bouton **« Répartir surplus »** apparaît sur la carte du produit (vue par produit).",
              "Il **comble d'abord les écarts** : chaque pièce va à la boutique **la moins bien servie** en pourcentage, jusqu'à ce que plus personne ne soit en manque. Le rang ne sert qu'à départager deux boutiques à égalité.",
              "**Ensuite seulement**, s'il reste des pièces, elles sont posées **au-delà des commandes** — toujours à la moins bien servie d'abord, pour que les écarts restent serrés.",
            ],
            tip: "Le surplus n'est réparti que sur des **tailles réellement commandées**, et jamais au-delà du stock reçu.",
          },
          {
            h: "Empêcher une boutique de recevoir une taille",
            lines: [
              "Dans **Configuration**, la colonne **Tailles hors surplus** te laisse dire qu'une boutique ne doit **jamais** recevoir telle taille en trop (par exemple du 4XL). Tape la taille puis Entrée ; clique sur une étiquette pour la retirer.",
              "Ce réglage est **global** : il suit la boutique d'une saison à l'autre, tu ne le ressaisis pas chaque saison.",
              "Ce qu'elle a **réellement commandé** lui est toujours servi : l'exception ne bloque que les pièces **en trop**.",
              "Et si **aucune autre boutique n'a commandé cette taille**, l'exception est **levée** — sinon les pièces resteraient bloquées en stock alors que quelqu'un peut les vendre.",
            ],
            tip: "Utile pour les boutiques qui ne tournent pas sur les tailles extrêmes : elles gardent leur commande, mais n'héritent pas des invendus. 👌",
          },
        ],
      },
      {
        id: "repartition-marques",
        icon: "\ud83c\udff7\ufe0f",
        title: "Les marques dans l'historique",
        keywords: "répartition historique session marque TDH Country Classic MCS étiquette label fournisseur",
        screen: "/allocation",
        sections: [
          {
            lines: [
              "Dans **Répartition → Historique**, chaque session affiche la ou les **marques** réparties, à côté des fournisseurs concernés.",
              "La marque se lit sur le **début de la référence** : `TH…` = **TDH**, `CC…` = **Country Classic**, tout le reste = **MCS**.",
              "Les mêmes étiquettes apparaissent en haut de l'écran de **détail** d'une répartition.",
            ],
            tip: "Fournisseur et marque sont deux choses différentes : un même fournisseur peut produire pour plusieurs marques. C'est pour ça qu'ils sont séparés par un trait. 🏷️",
          },
        ],
      },
      {
        id: "valider-repartition",
        icon: "✅",
        title: "Valider une répartition",
        keywords: "valider session répartition figée livraison génération périmètre fournisseur catalogue partielle",
        screen: "/allocation",
        sections: [
          {
            lines: [
              "**Valider** enregistre la répartition en **session**. C'est cette session validée qui sert ensuite à **générer les livraisons** (écran Préparation).",
            ],
            tip: "Une session validée est un **instantané figé**. Si tu corriges une réception après coup, il faut **re-simuler puis re-valider**.",
          },
          {
            h: "Retrouver une répartition validée",
            lines: [
              "Le bouton **Historique** liste toutes les sessions de la saison. **Clique sur une session** pour rouvrir son détail : qui a reçu quoi, taille par taille, avec les totaux et les écarts.",
              "Tu peux y rechercher une boutique, une référence ou une couleur, et les lignes que quelqu'un a **ajustées à la main** sont signalées par un crayon.",
              "Les sessions sont rattachées à la **saison**, pas à toi : tes collègues qui ont accès à la Répartition voient les mêmes.",
              "Le bouton **Export EAN** y régénère le fichier EAN/quantité **quand tu veux**, même longtemps après la validation. Tu peux le limiter à certains **fournisseurs** et/ou certaines **boutiques** — exactement comme pendant la simulation.",
              "Le bouton **Pièces non réparties** y sort aussi l'Excel de ce qui reste **chez le fournisseur** pour les produits de la répartition. Sur une répartition validée, les pièces réparties depuis dans d'autres répartitions sont déduites : c'est l'état **d'aujourd'hui**. Sur une répartition prod, c'est le prévu du fichier moins ce qui est réparti.",
              "Le bouton **Export par boutique** sort un Excel avec **un onglet par boutique** : ce qui lui a été réparti, **une ligne par référence et couleur, les tailles en colonnes**, avec les totaux, plus un onglet **Récapitulatif** des pièces par boutique. Le périmètre d'export (fournisseurs / boutiques) s'applique.",
            ],
            tip: "Filtrer l'export d'une session validée est **sans danger** : la répartition est figée, seul le contenu du fichier change. Ne cherche pas à obtenir le même résultat en relançant une simulation sur quelques boutiques — là, le stock serait partagé entre ces seules boutiques et les quantités seraient fausses. ⚠️",
          },
          {
            h: "Modifier une répartition déjà validée",
            lines: [
              "Une session validée est **figée** — on ne la modifie pas directement. Mais tu peux la **reprendre** : sur sa page de détail, le bouton **Reprendre pour modifier** la recharge dans l'écran de répartition.",
              "Tu réajustes ce que tu veux, puis tu **revalides** : la répartition d'origine est **mise à jour sur place** (sa date est rafraîchie). Elle n'est **pas** dupliquée — avant, on se retrouvait avec deux fois la même répartition dans l'historique.",
              "**Un produit reçu depuis ?** Un champ **« + Ajouter un produit reçu »** apparaît au-dessus du tableau : cherche la référence et elle rejoint la répartition, déjà répartie entre ses boutiques. Pratique quand tu as corrigé une réception après coup.",
              "⚠️ Ne reprends pas une répartition dont tu as **déjà généré les livraisons** : ce qui a été préparé et envoyé en caisse ne se mettrait pas à jour tout seul.",
            ],
          },
          {
            h: "Ne valider qu'une partie : le périmètre de validation",
            lines: [
              "Le bloc **Périmètre de validation**, en haut des résultats, te laisse choisir les **fournisseurs** et les **catalogues** à valider (plusieurs de chaque). Vide = tout.",
              "La **simulation reste calculée sur toute la demande** : c'est indispensable, sinon le stock reçu serait réparti entre moins de boutiques et les coupes seraient fausses. Le périmètre n'agit qu'au moment d'enregistrer.",
              "Pratique quand une **réception fournisseur couvre plusieurs catalogues** : tu valides le catalogue prêt, et tu gardes le reste sous la main.",
              "Après une validation partielle, les lignes **non validées restent affichées** : tu peux enchaîner directement sur un autre fournisseur ou catalogue.",
            ],
            tip: "Quand tu filtres sur un catalogue, les **réassorts** (qui n'appartiennent à aucun catalogue) sont exclus. 📦",
          },
        ],
      },
    ],
  },

  // ─────────────────────────────────────────── Préparer & livrer
  {
    id: "livraison",
    emoji: "🚚",
    title: "Préparer & livrer",
    blurb: "De la répartition validée jusqu'au magasin.",
    articles: [
      {
        id: "preparation",
        icon: "📋",
        title: "Préparer les livraisons",
        keywords: "préparation livraison génération statut ean dépôt transporteur colis",
        screen: "/deliveries",
        sections: [
          {
            lines: [
              "Depuis une répartition **validée**, tu **génères les livraisons** (une par boutique, seulement les lignes livrables).",
              "Chaque livraison suit un cycle de statut : **Planifiée → En préparation → Envoyée au dépôt → Validée dépôt → Expédiée**.",
              "Tu saisis les infos dépôt (BL, nb de colis, transporteur) et tu peux **exporter le fichier EAN**.",
            ],
            tip: "L'**export EAN est requis** avant d'envoyer au dépôt. Une taille sans EAN sort en `MISSING_…`.",
          },
        ],
      },
      {
        id: "depot",
        icon: "🏬",
        title: "La vue dépôt",
        keywords: "dépôt réception physique colis anomalie valider entrepôt",
        screen: "/depot",
        sections: [
          {
            lines: [
              "Côté entrepôt, on **valide la réception physique** des livraisons envoyées, on saisit le **nb de colis reçus**, et on **signale les anomalies**.",
            ],
            tip: "Ne pas confondre **Vue dépôt** (les livraisons internes que tu as générées) avec **Livraisons** (les BL/factures importés de l'entrepôt).",
          },
        ],
      },
      {
        id: "shipments",
        icon: "📄",
        title: "Les livraisons (BL & factures)",
        keywords: "livraisons shipments bl facture fac pdf entrepôt ftp document",
        screen: "/shipments",
        sections: [
          {
            lines: [
              "Cet écran affiche les **bons de livraison et factures importés de l'entrepôt** (via FTP), regroupés par commande. Tu peux **ouvrir le PDF** et voir le détail des lignes.",
              "Filtres : type (BL/FAC), client, saison, dates, recherche.",
            ],
          },
        ],
      },
      {
        id: "caisse",
        icon: "🧮",
        title: "L'envoi à la caisse",
        keywords: "caisse expédiée réception stock magasin intégration automatique",
        screen: "/shipments",
        sections: [
          {
            lines: [
              "Quand une livraison passe au statut **Expédiée**, GestLog l'envoie **automatiquement à la caisse** du magasin comme une réception de stock (par EAN).",
            ],
            tip: "C'est **automatique et non bloquant** : si l'envoi échoue, il est marqué en erreur mais ne bloque pas ton travail.",
          },
        ],
      },
    ],
  },

  // ─────────────────────────────────────────── Analyser
  {
    id: "analyser",
    emoji: "📊",
    title: "Analyser",
    blurb: "Tableaux de bord, statistiques et comparaisons.",
    articles: [
      {
        id: "dashboard",
        icon: "📈",
        title: "Le tableau de bord",
        keywords: "dashboard tableau bord kpi taux livraison facturation clients actifs",
        screen: "/dashboard",
        sections: [
          {
            lines: [
              "Vue d'ensemble d'une saison : commandes, pièces commandées, **taux de réception / livraison / facturation**, clients actifs, répartitions en attente, et plusieurs graphiques.",
            ],
          },
          {
            h: "Comment lire les taux",
            lines: [
              "**Taux de livraison** = livré ÷ (commandé − **soldé**). Le soldé est retiré : sinon le taux ne pourrait jamais atteindre 100 %.",
              "**Taux de facturation** = facturé ÷ **livré** (la facture suit la livraison), pas ÷ commandé.",
            ],
          },
        ],
      },
      {
        id: "statistiques",
        icon: "📉",
        title: "Les statistiques",
        keywords: "statistiques graphiques ca chiffre affaires facturé référence filtre",
        screen: "/statistics",
        sections: [
          {
            lines: [
              "Analyses détaillées d'une saison : commandé/livré/facturé et **CA par client**, conformité fournisseurs, statuts, timeline. Filtrable par **référence produit**.",
            ],
            tip: "Ici, le **CA vient des factures** (montant HT facturé). Dans les écrans de **comparaison**, le CA vient du **montant de la commande**. C'est normal qu'ils diffèrent (voir « Le CA : d'où vient le chiffre ? »).",
          },
        ],
      },
      {
        id: "stats-tailles",
        icon: "\ud83d\udccf",
        title: "Répartition des tailles commandées",
        keywords: "statistiques tailles pourcentage répartition catégorie courbe grille commandé",
        screen: "/statistics",
        sections: [
          {
            lines: [
              "En bas des **Statistiques**, ce bloc montre la **part de chaque taille** dans les quantités commandées de la saison.",
              "Le menu déroulant permet de choisir la **catégorie** : Maille, Jersey, Chemise, Denim, Accessoires…",
            ],
            tip: "Exemple AH26 en Maille : S 4,9 % · M 22,1 % · L 30,2 % · XL 24,8 % · 2XL 12,9 % · 3XL 4,2 % · 4XL 0,8 %. 📏",
          },
          {
            h: "Pourquoi par catégorie et pas en global",
            lines: [
              "Les familles n'ont pas la même grille : un **jean** se décline en 30-40, un **accessoire** en TU, une **maille** en S-4XL.",
              "Tout mélanger donnerait « L : 20 % » alors que la taille L n'existe pas pour un jean — le chiffre serait faux dans les deux sens.",
              "Le choix **Toutes catégories** reste disponible pour voir les volumes, mais l'écran prévient que les grilles y sont mélangées.",
            ],
          },
          {
            h: "Bon à savoir",
            lines: [
              "Les tailles sont rangées **dans l'ordre de la grille** (S, M, L, XL…), pas de la plus vendue à la moins vendue : on lit une courbe, pas un palmarès.",
              "Les parts sont arrondies au dixième, donc leur somme peut afficher 99,9 % — c'est l'arrondi, aucune pièce n'est perdue.",
              "Ce sont les quantités **commandées** par les boutiques. Le filtre par référence en haut de l'écran s'y applique aussi.",
            ],
          },
        ],
      },
      {
        id: "comparaison-cr",
        icon: "🔍",
        title: "Comparaison commande / réception",
        keywords: "comparaison commande réception écart fournisseur conformité anomalie",
        screen: "/comparison",
        sections: [
          {
            lines: [
              "Contrôle les **écarts entre ce qui a été commandé aux fournisseurs et ce qui a été reçu**, par fournisseur puis par référence/couleur.",
              "Statut par ligne : **conforme** (écart nul), **écart mineur** (≤ 10 %), **écart majeur** (> 10 %).",
              "Recherche fournisseur + filtre **Tout / Réceptionné / Non réceptionné**.",
            ],
            tip: "Les fournisseurs sont toujours **triés par ordre alphabétique**. L'export Excel exporte **tout** (il ignore la recherche/filtre affichés).",
          },
        ],
      },
      {
        id: "comparaison-blocs",
        icon: "🧱",
        title: "Comparaison : une réception = un bloc",
        keywords: "comparaison réception bloc total séparé fournisseur plusieurs livraisons hors commande",
        screen: "/comparison",
        sections: [
          {
            lines: [
              "Quand un fournisseur t'a livré **en plusieurs fois**, l'écran Comparaison ne mélange plus tout : chaque **réception a son propre bloc**, avec son tableau et **son total**.",
              "Tu vois donc immédiatement ce qu'a apporté chaque livraison, au lieu d'un « Reçu » global impossible à recouper.",
            ],
          },
          {
            h: "Lire un bloc",
            lines: [
              "L'en-tête indique **R1 · date** et le **total de la réception** en pièces.",
              "Le tableau compare, pour chaque référence/couleur : **Commandé**, **Reçu**, **Écart**, **%** et le **statut**. Une ligne **Total** ferme le bloc.",
              "Un bloc **« Non réceptionné »** regroupe à la fin les références commandées qui ne sont **jamais arrivées**.",
            ],
          },
          {
            h: "« dont N hors commande »",
            lines: [
              "Si le total physique d'une réception dépasse ce qui correspond à des références commandées, l'écart est signalé : le fournisseur a livré des références **absentes de la commande**.",
              "C'est une information utile à remonter au fournisseur, pas une erreur de GestLog.",
            ],
          },
        ],
      },
      {
        id: "comparaison-saisons",
        icon: "🔀",
        title: "Comparer deux saisons / catalogues",
        keywords: "comparaison saisons catalogues catégorie ca quantité évolution export",
        screen: "/season-comparison",
        sections: [
          {
            lines: [
              "Compare deux **saisons** ou deux **catalogues** par catégorie produit : CA, quantité, poids et évolution.",
              "L'item 1 est le **total** ; l'item 2 est **filtrable jusqu'à une date** de commande. Filtre boutiques (inclure/exclure) et **export Excel**.",
            ],
          },
        ],
      },
      {
        id: "comparaison-clients",
        icon: "🏢",
        title: "Comparer les clients",
        keywords: "comparaison clients boutique enseigne ca quantité catégorie détail",
        screen: "/client-comparison",
        sections: [
          {
            lines: [
              "Compare deux saisons/catalogues **client par client** (CA + quantité), avec le **détail par catégorie**.",
              "Le filtre boutique se fait ici **côté écran** : les totaux se recalculent instantanément sans recharger.",
            ],
          },
        ],
      },
      {
        id: "historique-ventes",
        icon: "📈",
        title: "Historique des ventes (modèle × couleur × taille)",
        keywords: "historique ventes tailles couleurs modèle pull w001 grille b2b btoc site réassort saison pourcentage",
        screen: "/historique-ventes",
        sections: [
          {
            lines: [
              "Choisis le canal : **Site (BtoC)** (par année) ou **Commandes clients (B2B)** (par saison, réassort par année de commande).",
              "Choisis une ou plusieurs **catégories** (Pull, Gilet, Chemise…). Les modèles sont regroupés par **code modèle** : tous les `PULL_W001` de toutes les saisons ensemble.",
              "Pour chaque modèle : la **grille des tailles par couleur et par période**, en pièces et en **% des tailles**, avec la taille n°1. **Export Excel** de tout ce qui est affiché.",
            ],
            tip: "Côté site, le tableau des mois en haut montre les trous de l'historique (en rouge) : importe l'export « Commandes » WooCommerce du mois manquant pour le combler.",
          },
        ],
      },
      {
        id: "suivi-collections",
        icon: "🗂️",
        title: "Suivi des collections : présenté vs commandé à l'usine",
        keywords: "collection catalogue tio présenté retiré coloris produits usine fournisseur famille catégorie manuel",
        screen: "/suivi-collections",
        sections: [
          {
            lines: [
              "Par saison et par **famille** (catégorie ou sous-catégorie) : produits et coloris **présentés** dans les catalogues TIO, **retirés**, **gardés**, **commandés par les clients** et **commandés à l'usine**.",
              "Le taux **Présenté → usine** montre la part des coloris présentés réellement produits. Le tableau du bas compare les saisons entre elles.",
              "Choisis les **catalogues** retenus (par défaut : ceux de collection, sans les stocks, offres et propositions). **Export Excel**.",
            ],
            tip: "TIO ne date pas les ajouts et retraits : GestLog relève les catalogues chaque nuit, donc les dates n'existent qu'à partir du premier relevé.",
          },
        ],
      },
      {
        id: "analyse-offre",
        icon: "🧮",
        title: "Analyse de l'offre : montré aux boutiques vs fabriqué",
        keywords: "analyse offre chemise surchemise motif rayures micro-motif uni carreaux catalogue tio fabriqué production usine commande fournisseur modèles coloris regroupement catégorie éphémère classement sous-catégorie",
        screen: "/analyse-offre",
        etapes: [
          "Choisis la **saison** et la **catégorie** (Chemise, Pull, Pantalon…). Choisis de compter en **modèles** ou en **coloris**.",
          "Lis les **trois chiffres** du haut : combien on a montré aux boutiques, combien on a fait fabriquer, et les pièces.",
          "L'onglet **Résultats** donne les mêmes chiffres par regroupement (pour les chemises : rayures, micro-motif, uni, carreaux, surchemise).",
          "S'il reste des lignes « À classer », ouvre l'onglet **Classement**, coche-les et choisis leur regroupement.",
          "Pour ranger une autre catégorie autrement que par sous-catégorie, ouvre l'onglet **Regroupements**, ajoute des regroupements avec leurs mots-clés, puis **Enregistrer**.",
          "**Export Excel** pour récupérer les résultats et le détail de chaque coloris.",
        ],
        sections: [
          {
            lines: [
              "Un **modèle** = une référence, toutes couleurs confondues. Un **coloris** = une référence dans une couleur.",
              "**Montrés** = présents dans un catalogue TIO de collection de la saison (même retirés ensuite). **Fabriqués** = montrés et présents dans une commande fournisseur de la saison. **% fabriqué** = fabriqués ÷ montrés.",
              "Exemple : « Rayures : 30 montrés, 15 fabriqués, 50 % » = on a montré 30 chemises rayées aux boutiques et on en a fait fabriquer la moitié.",
              "**Montrés mais pas fabriqués** : ceux que **personne n'a commandés**, et ceux **commandés quand même** mais pas lancés en fabrication (sans doute trop peu de pièces), avec les pièces commandées perdues. Le bouton **Ranger par → Sous-catégories** donne ce découpage par sous-catégorie TIO.",
              "Dans l'onglet **Détail et classement**, le filtre **État** liste par exemple tous les coloris « Commandé, pas fabriqué ».",
              "Les regroupements ne servent qu'à cette analyse : ils **ne changent pas** les catégories produit de TIO. Sans regroupement personnalisé, les produits sont rangés par **sous-catégorie TIO** ; les chemises ont leurs motifs tout prêts.",
              "Un classement fait à la main l'emporte toujours. « **Hors analyse** » retire une ligne des comptes (produit mal catégorisé).",
            ],
            tip: "Le chiffre « fabriqués » ne voit que les commandes fournisseurs importées dans GestLog (écran Import). S'il en manque une, ses produits paraissent non fabriqués.",
          },
        ],
      },
      {
        id: "tendances",
        icon: "📉",
        title: "Tendances : précommandes et commandes finales",
        keywords: "tendances précommande commande finale perte annulation tio texas mcs tdh catégorie coloris",
        screen: "/tendances",
        sections: [
          {
            lines: [
              "Compare, pour une saison, les **précommandes** (TIO) aux **commandes finales** (Texas), en pièces et en €, **MCS et TDH séparés**.",
              "Détail par **catégorie**, **sous-catégorie**, **produit** ou **produit × coloris**, trié par pièces perdues, avec un **verdict** face à la moyenne de la marque.",
              "En bas : la **part de chaque catégorie** dans les précommandes, saison après saison, et sa tendance. **Export Excel** (à envoyer à Sylvain).",
            ],
            tip: "Une saison sans export Texas n'a que ses précommandes : importe l'export Texas (Import → Commandes clients Texas) pour voir les pertes.",
          },
        ],
      },
      {
        id: "precommande-reassort",
        icon: "🔁",
        title: "Précommande / Réassort",
        keywords: "précommande réassort pourcentage écart part catégorie sous-catégorie produit couleur taille catalogue tio",
        screen: "/precommande-reassort",
        sections: [
          {
            lines: [
              "Compare, pour une saison, les pièces vendues en **précommande** et en **réassort**, d'après les **commandes TIO**.",
              "Période de réassort : **août à fin janvier** pour l'hiver, **février à fin juillet** pour l'été.",
              "Détail par **catégorie**, **sous-catégorie**, **produit**, **couleur** ou **taille**, avec un filtre par **catalogue de précommande**.",
              "Filtre **Catégorie** : affiche tous les produits de la catégorie, sous-catégories comprises. Un filtre **Sous-catégorie** apparaît ensuite pour affiner.",
              "**Clique sur une catégorie** pour la déplier : sous-catégories, puis produits, couleurs et clients. Clique sur un **nombre de clients** pour voir qui a commandé, et combien.",
              "**Clique sur un titre de colonne** pour trier, par exemple les plus gros réassorts d'abord. Le tri vaut aussi pour les lignes dépliées et les listes de clients. Un second clic inverse l'ordre.",
              "**Réassort / préco** : 20 % veut dire 20 pièces réassorties pour 100 précommandées. **Écart** : la différence en %, ici −80 %.",
              "**Part préco** et **Part réassort** : si la part réassort est plus forte, le produit se vend mieux en réassort que les autres. **Export Excel** avec un onglet par niveau.",
            ],
            tip: "Une commande de réassort n'indique pas son catalogue d'origine. Avec un filtre catalogue, l'écran compte tout le réassort des produits précommandés dans ce catalogue.",
          },
          {
            h: "Onglet « Comparer les saisons »",
            lines: [
              "Met côte à côte les **hivers** (AH24, AH25, AH26) ou les **étés** : montants, pièces, % de réassort, prix moyen, nombre de clients, et l'**évolution** d'une saison à l'autre.",
              "**Comparer à date égale** : si une saison est en cours, le réassort des autres est arrêté au même jour. Sans cela, la saison en cours semblerait toujours en baisse.",
              "**Quatre graphiques** : chiffre par saison, réassort cumulé jour après jour, ce qui monte et ce qui baisse, et le détail par catégorie. Choisis une catégorie : ils passent aux sous-catégories, puis aux produits.",
              "Le tableau se **déplie** comme dans l'autre onglet. **Détail par client** : trie sur l'évolution pour voir qui commande moins.",
              "**Prix moyen** (à côté de Montant et Pièces) : ce que les boutiques paient en moyenne par pièce, par catégorie, sous-catégorie, produit… Choisis Précommande ou Réassort pour les voir séparément.",
              "**Document pour la direction** : ouvre un document prêt à envoyer, avec les chiffres du jour, les explications et les conclusions. Il suit tes filtres : **catégorie, sous-catégorie, recherche et catalogues** (le filtre est écrit en haut du document). Hiver et été y sont toujours tous les deux. Relis-le, clique sur un texte pour le corriger, puis **Enregistrer en PDF**.",
              "« Nouveau » : rien dans la saison de départ. « Arrêté » : plus rien dans la dernière. **Export Excel** avec tous les chiffres.",
            ],
            tip: "Regarde l'avertissement sur les catalogues absents de certaines saisons : une nouvelle marque peut cacher la baisse d'une autre. Choisis un catalogue présent partout, comme « Homme », pour comparer à périmètre égal.",
          },
        ],
      },
      {
        id: "ruptures",
        icon: "🚫",
        title: "Ruptures de stock et ventes manquées (site)",
        keywords: "rupture stock manqué ventes perdues taille couleur site woocommerce meilleures ventes",
        screen: "/ruptures",
        sections: [
          {
            lines: [
              "Chaque nuit, GestLog photographie le stock du site **taille par taille** et garde les **périodes de rupture** (début, fin).",
              "Pour chaque couleur × taille en rupture : **jours de rupture**, rupture **en cours** ou non, et **ventes manquées estimées** (pièces et €).",
              "Estimation = rythme de vente **quand l'article était en stock** (sur les 12 derniers mois) × jours de rupture. Filtre **Meilleures ventes** pour voir d'abord ce qui coûte le plus. **Export Excel**.",
            ],
            tip: "L'historique commence au premier jour de photo : on ne peut pas reconstituer les ruptures passées. Plus on attend, plus les chiffres sont parlants.",
          },
        ],
      },
      {
        id: "reassort",
        icon: "📿",
        title: "Suivi & réassort (Commandes client)",
        keywords: "réassort suivi commande client livré facturé solder reste bl",
        screen: "/reassort",
        sections: [
          {
            lines: [
              "Suit les commandes B2B face aux **livraisons réelles** (BL/factures entrepôt) : livré vs commandé, statut de livraison et de facturation.",
              "Tu peux **solder** les pièces qui ne seront jamais livrées (bouton « Solder le reste ») — c'est tracé (qui/quand).",
            ],
            tip: "Ici « livré » = les **BL de l'entrepôt**. Dans le **Récap clients**, « livré » = les **livraisons internes** que tu as générées. Les deux peuvent différer.",
          },
        ],
      },
      {
        id: "controle-marketplaces",
        icon: "⚖️",
        title: "Contrôle marketplaces (La Redoute ↔ WooCommerce)",
        keywords: "la redoute shopping feed marketplace commande absente manquante écart montant woocommerce contrôle",
        screen: "/btoc",
        sections: [
          {
            lines: [
              "Onglet **Marketplaces** de l'écran **BtoC** (ouvert à toute personne qui a BtoC). Chaque nuit, GestLog lit les commandes **La Redoute** dans **Shopping Feed** et les rapproche des commandes **WooCommerce** par le **n° de commande La Redoute** (à défaut, le n° de commande Woo).",
              "Par défaut l'écran montre les **anomalies** : commandes **absentes de Woo**, **absentes de Shopping Feed**, et **écarts** de montant, de nombre d'articles ou de statut (ex. remboursée sur La Redoute mais pas dans Woo).",
              "« **En attente** » et « **Annulée avant import** » sont normales : commande pas encore acceptée, passée après la dernière synchro, ou refusée avant d'arriver dans Woo. **Export Excel** de la liste affichée.",
              "**Actualiser maintenant** relit tout de suite les commandes WooCommerce des 3 derniers jours et Shopping Feed, sans attendre la nuit : utile quand une commande vient d'être importée.",
              "Une commande réglée à la main (ex. **recréée à la main dans WooCommerce** : GestLog ne peut pas la rapprocher seul) : cliquez **Marquer comme traitée** et notez ce qui a été fait. Elle passe dans « **Traitées à la main** » ; « annuler » la remet dans les anomalies.",
            ],
            tip: "Le prix La Redoute est en général un peu plus élevé que sur le site (de 0,30 à 0,80 € par article) : un écart jusqu'à 1 € par article n'est pas compté comme une anomalie.",
          },
        ],
      },
      {
        id: "controle-commandes",
        icon: "🔎",
        title: "Contrôle commandes (les « sélections »)",
        keywords: "contrôle commandes sélection une seule taille tio supprimer anomalie",
        screen: "/controle-commandes",
        sections: [
          {
            h: "À quoi ça sert",
            lines: [
              "Repérer les lignes où un client n'a commandé qu'**une seule taille** pour un produit/couleur — ce qu'on appelle une « **sélection** ».",
              "Objectif : les identifier pour les faire **supprimer dans TIO**.",
            ],
          },
          {
            h: "Comment lire l'écran",
            lines: [
              "Les compteurs en haut donnent le nombre de **lignes**, **commandes**, **boutiques** et **pièces** concernées pour la saison affichée.",
              "Le tableau liste la boutique, le n° de commande, le produit, la **taille commandée** et la **grille complète** du produit (pour voir ce qui manque).",
              "Tu peux filtrer (boutique, n° de commande, référence) et **exporter en Excel** pour transmettre la liste.",
            ],
          },
          {
            h: "Bon à savoir",
            lines: [
              "Les produits en **taille unique** (TU) sont **exclus** : une seule taille y est normale.",
              "En saison **Réassort**, commander une seule taille est **normal** (réassort à l'unité) — ce contrôle vise les commandes de collection.",
            ],
            tip: "Aucune sélection détectée ? L'écran te le dit clairement. 🎉",
          },
        ],
      },
      {
        id: "controle-tio-texas",
        icon: "⚖️",
        title: "Contrôle TIO ↔ Texas",
        keywords: "contrôle tio texas comparer deux fichiers excel vérifier ressaisie écart quantité montant taille rapprochement",
        screen: "/controle-tio-texas",
        sections: [
          {
            h: "À quoi ça sert",
            lines: [
              "Vérifier que les commandes prises dans **TIO** ont été ressaisies **à l'identique** dans **Texas** : toutes les commandes sont-elles là, les bons produits, les bonnes quantités **par taille**, les bons montants.",
              "Tu déposes **deux fichiers Excel** — l'export TIO et l'export Texas — et GestLog te sort la liste de ce qui ne colle pas.",
            ],
            tip: "Rien n'est importé : les deux fichiers sont seulement comparés. Aucune donnée de GestLog n'est modifiée.",
          },
          {
            h: "Comment ça rapproche les commandes",
            lines: [
              "Par le **n° de commande TIO**, et lui seul : les n° de commande de Texas n'ont **rien à voir** avec ceux de TIO.",
              "Côté Texas, ce n° est dans la colonne « **Référence commande client** » (PO-… pour une commande de catalogue, IS-… pour un réassort).",
              "Une ligne Texas sans cette référence est **signalée** à part : impossible de savoir à quelle commande TIO elle correspond.",
            ],
            tip: "Les séparateurs n'ont pas d'importance : « IS-26 0014 » et « IS260014 » sont bien reconnus comme la même commande.",
          },
          {
            h: "Ce qui est vérifié",
            lines: [
              "**Les commandes** : celles de TIO jamais saisies dans Texas, et celles de Texas qui n'existent pas dans TIO.",
              "**Les produits** : un produit commandé mais absent de la saisie Texas, ou un produit en trop.",
              "**Les quantités, taille par taille** — y compris le cas le plus traître : **même total, mais répartition différente** (3 S au lieu de 1, 1 L au lieu de 3). Celui-là ne se voit sur aucun total.",
              "**Les montants** : écart au centime près par défaut, tolérance réglable.",
            ],
          },
          {
            h: "Quels fichiers déposer",
            lines: [
              "Côté **Texas** : le **StatGen commandes clients** de l'ERP — celui qui porte la colonne « Référence commande client », sans laquelle aucun rapprochement n'est possible.",
              "Côté **TIO** : l'export « **commandes à la couleur** » (le CSV `export-color-orders-….csv`) — c'est celui qui marche le mieux, il porte les quantités par taille et les montants. L'export GestLog « **Commandes clients — détail par code-barres** » (page Exports, tout en bas) fait aussi l'affaire.",
              "Les **commandes annulées** du fichier TIO sont écartées d'office : elles n'avaient pas à être saisies dans Texas.",
              "Le format est reconnu **dès le dépôt** : l'écran affiche ce qu'il a compris avant que tu lances la comparaison.",
            ],
            tip: "Si les deux fichiers sont reconnus du même côté, l'écran le dit — c'est qu'il manque l'un des deux exports.",
          },
          {
            h: "Bon à savoir",
            lines: [
              "Quand les tailles ne sont pas décodables d'un côté (produit absent du référentiel, légende de gamme manquante), la ligne est comparée sur son **total de pièces** et l'écran te le signale — plutôt que d'inventer des écarts de taille.",
              "Si un seul des deux fichiers porte des montants, ils ne sont **pas** comparés (et c'est écrit noir sur blanc).",
              "Le tableau affiche les 500 premières lignes ; le bouton « **Exporter le rapport** » sort tout, en quatre onglets : Synthèse, Commandes, Produits, Tailles.",
            ],
          },
        ],
      },
      {
        id: "verification-imports",
        icon: "🧾",
        title: "Vérification des imports Texas",
        keywords: "vérification import texas commande client fournisseur contrôler contenu gestlog fichier comparer produit introuvable écart",
        screen: "/verification-imports",
        sections: [
          {
            h: "À quoi ça sert",
            lines: [
              "Voir **ce que GestLog contient** après l'import des commandes Texas : **commandes clients Texas** ou **commandes fournisseurs** (bouton en haut).",
              "Et **comparer un fichier Texas** à ce contenu pour repérer ce qui manque ou diffère. Rien n'est modifié dans GestLog.",
            ],
          },
          {
            h: "Voir le contenu",
            lines: [
              "La liste montre chaque commande de la saison : client ou fournisseur, lignes, **pièces**, montant net (clients) et le **fichier du dernier import**.",
              "**Clique sur une commande** pour voir ses produits et les **quantités par taille**.",
              "Le menu déroulant filtre sur **un import précis** et affiche ses **messages** (ex. « Produit introuvable ») : ces lignes-là n'ont pas été importées.",
              "**Exporter Excel** sort la liste affichée.",
            ],
          },
          {
            h: "Comparer avec un fichier",
            lines: [
              "Clique sur **Choisir le fichier** et dépose l'export Texas (le même que pour l'import).",
              "Chaque ligne reçoit un résultat : **Conforme**, **Quantités différentes** (le détail par taille est donné : fichier → GestLog), **Ligne absente de GestLog**, **Commande absente de GestLog**, **Produit introuvable** ou **En trop dans GestLog**.",
              "Clique sur un résultat pour ne voir que ces lignes. **Rapport Excel** sort toute la comparaison.",
            ],
            tip: "« Produit introuvable » : crée l'équivalence de code couleur ou attends la synchro TIO, puis **réimporte** le fichier dans l'écran Import.",
          },
          {
            h: "Bon à savoir",
            lines: [
              "La comparaison porte sur la **saison choisie** : une commande rangée dans une autre saison est signalée.",
              "Les commandes de GestLog qui ne sont pas dans le fichier ne sont pas signalées : un fichier peut ne contenir qu'une partie des commandes.",
            ],
          },
        ],
      },
      {
        id: "recap",
        icon: "🧑‍🤝‍🧑",
        title: "Récap clients",
        keywords: "récap clients commandé livré reste taux détail commande",
        screen: "/recap",
        sections: [
          {
            lines: [
              "Vue par client d'une saison : commandé, livré, reste à livrer, taux. La page détail compare **commandé vs livré** commande par commande, taille par taille.",
            ],
          },
        ],
      },
    ],
  },

  // ─────────────────────────────────────────── Exporter
  {
    id: "export",
    emoji: "📤",
    title: "Exporter",
    blurb: "Sortir des fichiers pour le dépôt, la caisse ou l'analyse.",
    articles: [
      {
        id: "menu-export",
        icon: "🗂️",
        title: "Le menu Exports",
        keywords: "export menu regroupe hub réceptions comparaison",
        screen: "/export",
        sections: [
          {
            lines: [
              "L'écran **Exports** regroupe tous les exports B2B (hors BtoC) : **téléchargement direct** des réceptions (CSV EAN) et de la comparaison (Excel), plus des **liens** vers les exports contextuels (répartition, comparaison saisons, répartition magasin, livraisons).",
            ],
          },
        ],
      },
      {
        id: "recherche-ean",
        icon: "\ud83d\udd0d",
        title: "Recherche EAN",
        keywords: "ean code barre barres scanner douchette recherche produit reference taille marchandise",
        screen: "/recherche-ean",
        sections: [
          {
            lines: [
              "**Marchandise \u2192 Recherche EAN** : un seul champ, dans les deux sens.",
              "**Tu scannes un code-barres** \u2192 tu obtiens le produit, son coloris, sa taille \u2014 et les **autres tailles** du m\u00eame coloris avec leurs EAN.",
              "**Tu tapes une r\u00e9f\u00e9rence** (`SMACCE_C001`), un mot de la d\u00e9signation (\u00ab casquette gabardine \u00bb) ou un **code couleur** \u2192 tu obtiens tous les EAN, taille par taille.",
            ],
            tip: "Le champ est actif d\u00e8s l'ouverture : une douchette tape le code et valide toute seule. \u00c9chap efface. \ud83d\udd0e",
          },
          {
            h: "Ce que l'\u00e9cran te dit en plus",
            lines: [
              "La ligne **scann\u00e9e** est surlign\u00e9e en vert, et le bouton \u00e0 droite copie l'EAN.",
              "\u26a0\ufe0f **Cl\u00e9 de contr\u00f4le invalide** : le code a bien 13 chiffres mais le dernier ne colle pas aux douze autres \u2014 il a \u00e9t\u00e9 mal recopi\u00e9. La recherche est quand m\u00eame lanc\u00e9e.",
              "\u26a0\ufe0f **Aucun code-barres** pour un coloris : l'EAN n'a jamais \u00e9t\u00e9 import\u00e9. Il se charge dans **Infos produits \u2192 EAN**.",
              "Une recherche trop large (un code couleur seul, par exemple) est **plafonn\u00e9e** et l'\u00e9cran te le dit : ajoute la r\u00e9f\u00e9rence.",
            ],
          },
        ],
      },
      {
        id: "placement-depot",
        icon: "\ud83e\udde9",
        title: "Placement dépôt (ranger les cartons d'une packing list)",
        keywords: "placement rangement ranger cartons carton colis packing list colisage etagere étagère allee allée casier tetris sorbiers depot dépôt manutention emplacement texas empstk arrivage départ dépôt 2 depot 2 surplus réserve reserve réassort reassort ancien stock restant carton en plus multi-tailles multi tailles plusieurs tailles mélangé rcp permanent prévendu prevendu dispo toutes les tailles ajouter une référence hors packing list décaler décalage déplacer déplacement déplacements valider faire de la place milieu groupe",
        screen: "/placement-depot",
        etapes: [
          "Ouvre **Répartition & expédition → Placement dépôt** et clique **Choisir la packing list (Excel)**. GestLog lit les cartons un par un.",
          "Vérifie l'**emplacement de départ** : GestLog propose la **première étagère entièrement libre** après le dernier placement (clique dessus pour la reprendre), ou tape la tienne (ex. H01, MM12).",
          "Clique **Calculer le placement**. Les cases déjà occupées sont sautées toutes seules.",
          "Une carte **Réassort** apparaît ? Des produits de l'arrivage sont déjà en rayon : choisis comment leur faire de la place, et fais les **déplacements** au dépôt avant de ranger.",
          "Lis la carte **Contrôle** : rien en rouge, c'est bon. Sinon, corrige ou vérifie avec le fournisseur avant de ranger.",
          "Corrige si besoin dans la vue **Étagères** ou **Liste**, puis télécharge la **Feuille de manutention** pour ranger, et **EmpStk.csv** pour Texas.",
        ],
        sections: [
          {
            lines: [
              "GestLog range à ta place les cartons d'une packing list fournisseur dans les **étagères libres** du dépôt de Sorbiers, sans laisser de trou, en gardant chaque référence-couleur groupée.",
              "Les cartons **préparés pour une boutique** (colonne Client remplie) et les cartons **mélangés** (plusieurs références) sont **mis de côté** : la liste s'ouvre sous le nom du fichier, ils se rangent à la main.",
              "Les cartons d'un **autre format** que la majorité (20 cm au lieu de 40 cm, par exemple) restent aussi à ranger à la main : le Contrôle les cite.",
              "**Dépôt 2** : jamais plus de **2 cartons d'un même produit, couleur et taille** en rayon. Les cartons en plus (ex. 4 cartons du même jean en 32 → 2 en rayon, 2 au dépôt 2) sont listés dans la carte **Dépôt 2** et notés « DÉPÔT 2 » dans la feuille de manutention.",
              "**Tailles** : les packing lists portent souvent deux grilles (S, M, L… au-dessus de 29, 30, 31…). GestLog prend **toujours la grille du catalogue** : lettres pour les hauts, chiffres pour les bas. Tu n'as rien à choisir. Une référence absente du catalogue est signalée en orange : vérifie ses tailles.",
            ],
            tip: "Une packing list d'un nouveau fournisseur ne se lit pas ? Le message dit ce qui manque (colonnes référence, couleur, tailles). Envoie le fichier : la lecture sera adaptée. \ud83e\udde9",
          },
          {
            h: "Comment GestLog range",
            lines: [
              "Les étagères sont numérotées de bas en haut, colonne après colonne : H01 au sol, H05 en haut, puis H06 au sol de la colonne suivante. Chaque étagère a 3 cases : **G**, **M**, **D**. Une colonne = 15 cartons de 40 cm (ou 30 cartons de 20 cm, deux par case : bas et haut).",
              "Les allées s'enchaînent toutes seules : A, AA, B, BB… H, HH, I. Une allée de 35 étagères contient **105 cartons**.",
              "Une référence-couleur reste groupée, si possible dans **une seule colonne**. Les tailles se suivent dans l'ordre (S, M, L…), puis viennent les cartons en double.",
              "Colonne par colonne, GestLog choisit les références qui la remplissent le mieux, comme sur le plan papier. **Vides tolérés par colonne** (2 par défaut) : au-delà, il commence la référence suivante, qui continue dans la colonne d'à côté.",
            ],
          },
          {
            h: "Corriger le placement",
            lines: [
              "Vue **Étagères** : fais glisser un carton sur un autre pour les **échanger**. Sur téléphone : touche un carton, puis la case où le mettre. Les cases **grises** sont occupées par un autre lot : impossible d'y poser un carton. « **déplacé** » : un carton d'un autre lot qui doit venir là pour un réassort (pas encore validé).",
              "Vue **Liste** : change le casier d'un carton (ex. H12D) et valide avec Entrée.",
              "Après chaque correction, la carte **Contrôle** se met à jour : un carton déplacé qui casse un groupe est signalé en orange.",
              "Tout est **enregistré automatiquement** : retrouve le placement dans **Placements enregistrés** (bouton **Ouvrir**), même sur un autre appareil.",
            ],
            tip: "**Recalculer** repart de zéro et efface les corrections faites à la main.",
          },
          {
            h: "Réassort : les cartons qui restent au dépôt",
            lines: [
              "Cette grille sert au stock rangé **avant l'outil**. Un produit déjà rangé **avec l'outil** n'a rien à saisir : GestLog le retrouve tout seul (voir ci-dessous).",
              "Avant de calculer, ouvre **Stock restant au dépôt** et tape, taille par taille, le nombre de cartons de chaque produit qui restent au dépôt. Un carton entamé compte pour un carton.",
              "**Carton mélangé** : au bout de la ligne du produit, clique **+ Multi-tailles**, coche les tailles du carton, puis **Ajouter**. Il compte pour un seul carton (ex. « Stock 3 · 31/33 ») et n'entre pas dans la règle des 2 cartons du dépôt 2. S'il manque une taille à cocher, active **Toutes les tailles**.",
              "Par défaut, seuls les produits et les tailles **dispo à la vente dans GestLog** sont proposés, avec le nombre de pièces dispo en gris.",
              "**Produits permanents (RCP)** : le dispo à la vente vient de TIO, donc une taille dont tout le stock est **déjà prévendu** affiche 0 alors que des cartons sont au dépôt. Active **Toutes les tailles (stock déjà prévendu)** : la grille entière s'ouvre (« 0 dispo » sous la taille).",
              "Un produit qui n'est **pas dans la packing list** ? Tape le début de sa référence dans **Ajouter une référence**, clique **Chercher**, puis choisis la couleur. Il s'ajoute en bas de la grille (« hors packing list »), avec toutes ses tailles : GestLog le range comme les autres.",
              "Un carton saisi sur une taille à 0 dispo est entouré **en orange** : c'est permis, c'est juste un rappel de vérifier.",
              "GestLog range ces **anciens cartons** (« Stock 1 », « Stock 2 »… en pointillé) au milieu des nouveaux, dans l'ordre des tailles. Ils restent en rayon en premier : ce sont les nouveaux cartons en trop qui partent au **dépôt 2**.",
              "Va chercher les anciens cartons et range-les avec l'arrivage : la feuille de manutention a un onglet **Anciens cartons** (produit, taille, case).",
              "**Carton en plus** : dans la vue Étagères, choisis la référence-couleur, coche une ou plusieurs tailles, puis **glisse** la puce sur une case (sur téléphone : touche-la, puis touche la case). Pratique pour ajouter un seul carton sans tout recalculer.",
              "Sur une **case vide**, il s'y pose. Sur un **carton**, il prend sa place, au milieu des autres : les cartons suivants avancent d'une case chacun, jusqu'à la première case vide.",
              "**Changer les tailles** d'un carton ajouté : touche-le dans la vue Étagères, puis coche ou décoche ses tailles au-dessus des étagères. Il garde sa case.",
              "Trompé ? Clique la **croix** sur le carton en pointillé (ou la corbeille dans la vue Liste). S'il avait poussé des cartons, ils reculent à leur place.",
            ],
            tip: "Après une modification de la grille, clique sur **Recalculer** : les cartons ajoutés n'ont pas encore de case.",
          },
          {
            h: "Réassort d'un produit déjà rangé avec l'outil",
            lines: [
              "Si un produit de l'arrivage est déjà en rayon grâce à un placement précédent, GestLog range ses nouveaux cartons **avec lui**, au milieu : la carte **Réassort** apparaît après le calcul.",
              "Pour chaque produit, choisis : **Faire de la place au milieu** (les cartons qui suivent se décalent) ou **Déplacer le groupe** (tout le produit part vers des cases libres). Le nombre de cartons à bouger est indiqué : prends le plus petit.",
              "Fais d'abord les **déplacements** au dépôt, dans l'ordre de la liste (aussi dans l'onglet « Déplacements (avant) » de la feuille de manutention), puis range l'arrivage.",
              "Ensuite, clique **Valider les déplacements** : GestLog met à jour les cases des autres placements. Avant ça, les cartons à déplacer sont en gris « déplacé » sur les étagères.",
              "Les étagères marquées occupées à la main ne bougent jamais.",
              "Un produit sans place pour le rejoindre (dépôt plein) est rangé comme un nouveau produit : la carte l'indique.",
              "Message « **le dépôt a changé depuis le calcul** » à la validation : un autre placement a bougé entre-temps. Clique **Recalculer**, refais la liste des déplacements, puis valide. Rien n'a été modifié.",
              "Une fois validés, le choix (décaler ou déplacer) ne peut plus changer pour ce placement.",
            ],
            tip: "Le stock déjà rangé avec l'outil compte pour la règle des 2 cartons : ce sont les nouveaux cartons en trop qui partent au dépôt 2.",
          },
          {
            h: "Les fichiers",
            lines: [
              "**Feuille de manutention** (Excel) : onglet « Manutention » (n° de colis → casier, ex. H03G, ou DÉPÔT 2), onglet « Plan » (les étagères, à imprimer) et, s'il y en a, onglet « Dépôt 2 » (les cartons en surplus, taille par taille).",
              "**EmpStk.csv pour Texas** : une ligne par référence-couleur avec ses étagères (ex. H01/H02/H03), ou une ligne par étagère avec l'interrupteur. Dans Texas : Emplacements de stock → Import emplacement via EmpStk.csv.",
              "Vérifie le **dépôt** (000) et la **saison** (devinée d'après le nom de la packing list, ex. S27) avant de télécharger.",
            ],
          },
          {
            h: "Le plan du dépôt",
            lines: [
              "GestLog connaît le plan relevé par l'équipe : allées **A à QQ**, étagères de 01 à 35 (01 à 30 pour A, F, FF, G et KK).",
              "Si le dépôt change, carte **Plan du dépôt** : télécharge le **Modèle vide**, remplis une ligne par allée (Rangée | Début | Fin), puis **Importer le plan**. Le fichier remplace tout le plan.",
            ],
          },
        ],
      },
      {
        id: "placement-depot-occupation",
        icon: "\ud83c\udfed",
        title: "Placement dépôt : les étagères occupées",
        keywords: "placement occupé occupée occupées occupation libre libérer libération sorti sortie remettre étagère etagere case stock déjà rangé plein pleine dépôt depot",
        screen: "/placement-depot",
        etapes: [
          "**Une seule fois, avant le premier arrivage** : dans la carte **Étagères occupées**, tape les étagères déjà pleines (ex. H01-H35, ou H pour toute l'allée), puis **Marquer occupées**. Recommence pour chaque allée.",
          "À chaque placement enregistré, ses cartons **occupent leurs cases** tout seuls : rien à faire.",
          "Quand les cartons d'un placement sont tous partis, clique **Sorti** sur sa ligne dans **Placements enregistrés** : leurs cases redeviennent libres.",
          "Une partie seulement est partie ? Tape les étagères vidées dans la carte **Étagères occupées**, puis **Libérer**.",
        ],
        sections: [
          {
            lines: [
              "GestLog sait quelles cases sont prises : celles des cartons des placements enregistrés (sauf ceux sortis), et celles marquées à la main.",
              "Au calcul, les cases occupées sont **sautées**. Dans la vue Étagères, elles sont **grises** (survole-les pour voir quel lot et quel carton). Le départ proposé est la première étagère **entièrement** libre.",
              "La carte **Étagères occupées** affiche, allée par allée, le nombre de cases prises sur le total (ex. H : 105/105).",
              "**Remettre** annule un **Sorti** fait par erreur. Un carton sorti que tu déplaces à l'écran reprend une case.",
            ],
            tip: "Si l'outil propose une étagère que tu sais pleine, c'est qu'elle n'a pas été marquée : marque-la, puis recalcule.",
          },
          {
            h: "Écrire une plage d'étagères",
            lines: [
              "Une plage reste dans **une seule allée** : « H01-H20 », « H5 à 10 », « HH12 » (une seule étagère) ou « H » (toute l'allée).",
              "Marquer occupée concerne les 3 cases (G, M, D) de chaque étagère. **Libérer** vide aussi les cartons des placements enregistrés rangés là : une confirmation est demandée.",
            ],
          },
        ],
      },
      {
        id: "placement-depot-controle",
        icon: "\u2705",
        title: "Placement dépôt : le contrôle (colis, pièces, regroupement)",
        keywords: "placement contrôle controle vérification verifier manque manquant pièces pieces colis carton total récapitulatif recap qty quantité avertissement warning erreur regroupement groupé colonne bloc réassort décalé déplacé",
        screen: "/placement-depot",
        sections: [
          {
            lines: [
              "Après le calcul, la carte **Contrôle** vérifie le placement et se met à jour à chaque correction. En vert : tous les colis sont traités, aucune pièce ne manque, chaque référence-couleur est groupée.",
              "**À corriger** (rouge) : quelque chose manque ou est faux. **À savoir** (orange) : ce n'est pas faux, mais une référence-couleur n'est pas parfaitement groupée, et la raison est donnée.",
              "Dans la vue Étagères, les cartons concernés ont un **cadre rouge ou orange**.",
            ],
          },
          {
            h: "Les colis et les pièces",
            lines: [
              "**Colis** : le nombre de cartons annoncé en haut de la packing list (ex. Cartons 170) doit être celui lu par GestLog. Les numéros de colis manquants dans la suite (1, 2, 4…) sont signalés : à vérifier avec le fournisseur.",
              "**Pièces** : pour chaque ligne, la colonne **Qty** doit être la somme des tailles. Sinon, une colonne de taille n'a pas été reconnue.",
              "La ligne **TOTAL** de la packing list est comparée aux pièces lues, et le **récapitulatif** sous le total est comparé **taille par taille**, pour chaque référence-couleur (cartons rangés et mis de côté).",
              "**Cases** : deux cartons dans la même case, une case qui n'existe pas dans le plan, ou une case déjà occupée par un autre lot. Plus de 2 cartons d'une même taille remis en rayon à la main : signalé en orange (les autres vont au dépôt 2). Les cartons déjà en rayon d'un placement précédent comptent dans ces 2.",
              "Les pièces du **dépôt 2** comptent dans le bilan : rangées + dépôt 2 + de côté = pièces lues.",
            ],
            tip: "Une packing list sans ligne TOTAL ni récapitulatif est seulement contrôlée ligne par ligne (colonne Qty) : la carte le précise.",
          },
          {
            h: "Les avertissements de regroupement",
            lines: [
              "Une référence-couleur sur **deux colonnes** : plus de cartons qu'une colonne n'en contient ; colonne en partie occupée par un autre lot ; départ au milieu d'une colonne ; fin d'allée ; ou aucune autre combinaison de références ne remplissait la colonne sans trop de vides.",
              "**Déplacé à la main** : la référence n'est plus d'un seul bloc, une case vide est restée au milieu, ou les tailles ne sont plus dans l'ordre. Le calcul automatique ne fait jamais cela : c'est une correction qui l'a causé.",
              "Des cartons de la référence **restés hors étagères** : autre format de carton, ou plus de place dans le plan.",
              "**Réassort** (orange) : la référence a rejoint ses cartons déjà en rayon. Le message dit où, et combien de cartons d'autres références ont été décalés ou déplacés. C'est normal, il sert de rappel.",
            ],
            tip: "Un avertissement orange peut être normal (une grosse référence tient forcément sur deux colonnes). Lis la raison : si elle te convient, tu peux ranger.",
          },
        ],
      },
      {
        id: "photos-etiquettes",
        icon: "\ud83d\udcf7",
        title: "Renommage photos",
        keywords: "photo photos renommer renommage etiquette manuscrite reference couleur zip shooting",
        screen: "/photos-etiquettes",
        sections: [
          {
            lines: [
              "**Marchandise \u2192 Renommage photos** : renomme une série de photos produit d'après l'étiquette écrite à la main.",
              "Pendant la prise de vue, photographie d'abord l'**étiquette** (ligne 1 : la référence, ligne 2 : le code et le nom de la couleur), puis les photos du vêtement. Recommence pour le produit suivant.",
              "Dépose toutes les photos, clique **Lire les étiquettes**, vérifie, puis **Télécharger le ZIP renommé**. Exemple : `THTMANT_901-209-1.jpg`, `THTMANT_901-209-2.jpg`.",
            ],
            tip: "Les photos sont prises dans l'ordre de leur nom de fichier : ne les renomme pas avant. \ud83d\udcf7",
          },
          {
            h: "Vérifier avant de télécharger",
            lines: [
              "Les étiquettes sont encadrées en bleu : corrige la référence ou le code couleur directement dans les cases si l'IA a mal lu.",
              "Le bouton **Étiquette / Vêtement** corrige une photo mal classée.",
              "\u26a0\ufe0f Une photo **sans étiquette** avant elle garde son nom d'origine.",
              "Les photos d'étiquette ne sont pas dans le ZIP, sauf si tu actives **Inclure les photos d'étiquette**.",
            ],
          },
        ],
      },
      {
        id: "export-ean-fournisseurs",
        icon: "\ud83c\udfed",
        title: "Commandes par fournisseur (EAN)",
        keywords: "fournisseur onglet ean sku taille export commandes ean csv excel prix donn\u00e9es personnelles",
        screen: "/export",
        sections: [
          {
            lines: [
              "Dans **Exports**, d\u00e9pose l'export **commandes EAN** : GestLog te rend un classeur avec **un onglet par fournisseur**, **une ligne par taille** avec son **EAN** et son **SKU**.",
              "Le **fichier** donne les lignes, la **base** donne le fournisseur : les correspondances que tu as import\u00e9es d'abord, puis les commandes fournisseurs.",
            ],
            tip: "Le fichier est lu dans ton navigateur : seule la **liste des r\u00e9f\u00e9rences** part au serveur pour retrouver les fournisseurs. \ud83d\udd12",
          },
          {
            h: "Ce qui ne part PAS chez le fournisseur",
            lines: [
              "\ud83d\udd34 Les colonnes **nominatives** du fichier ne sont **jamais** reprises : nom, pr\u00e9nom, genre et e-mail du client, le responsable commercial, les adresses de facturation. C'est un choix assum\u00e9, pas un oubli \u2014 l'onglet **Crit\u00e8res** le rappelle.",
              "\ud83d\udd34 Le **prix \u00e0 la variation** reste dehors par d\u00e9faut : c'est le prix pay\u00e9 par la **boutique**. La case *Inclure le prix* permet de l'ajouter quand le classeur reste en interne.",
              "Le classeur garde ce dont un fournisseur a besoin : boutique, n\u00b0 de commande, catalogue, produit, couleur, taille, SKU, EAN, quantit\u00e9.",
            ],
          },
          {
            h: "Les r\u00e9f\u00e9rences sans fournisseur",
            lines: [
              "Un onglet **Sans fournisseur** est **toujours** produit et toujours **en dernier** : aucune ligne n'est \u00e9cart\u00e9e, un classeur amput\u00e9 aurait l'air complet.",
              "Pour les rattacher, importe la correspondance dans **Infos produits \u2192 Fournisseur \u2192 R\u00e9f\u00e9rence**, puis relance l'export.",
              "\u26a0\ufe0f Une r\u00e9f\u00e9rence connue chez **plusieurs** fournisseurs ne va que dans **un** onglet, et l'\u00e9cran te le dit : la recopier doublerait ses quantit\u00e9s.",
            ],
          },
        ],
      },
      {
        id: "export-descriptions",
        icon: "\ud83d\udcc4",
        title: "Commandes clients + descriptif et montant",
        keywords: "description descriptif produit montant prix variation quantite total export tio commandes clients colonne excel csv",
        screen: "/export",
        sections: [
          {
            lines: [
              "Dans **Exports**, d\u00e9pose **n'importe quel export TIO** (commandes EAN, commandes \u00e0 la couleur\u2026) : tu le r\u00e9cup\u00e8res **\u00e0 l'identique**, toutes ses colonnes dans leur ordre, avec **deux colonnes de plus** : *Description produit* et *Montant*.",
              "*Description produit* se place **juste apr\u00e8s « Nom produit »**, *Montant* **juste apr\u00e8s « Quantit\u00e9 »**.",
              "**Montant = prix \u00e0 la variation \u00d7 quantit\u00e9**, pour chaque ligne, donc pour chaque taille. C'est un vrai nombre : Excel le somme, le filtre et l'accepte dans un tableau crois\u00e9. Le total est affich\u00e9 \u00e0 l'\u00e9cran avant le t\u00e9l\u00e9chargement.",
            ],
            tip: "Le fichier reste dans ton navigateur : seules les **r\u00e9f\u00e9rences** partent au serveur chercher les descriptifs. Les noms et e-mails de tes clients ne bougent pas. \ud83d\udd12",
          },
          {
            h: "Ce que le montant ne dit pas",
            lines: [
              "\ud83d\udd34 La colonne *R\u00e9duction \u00e0 la variation* n'est **pas** d\u00e9duite \u2014 et c'est juste : le prix du fichier la contient **d\u00e9j\u00e0** (79,80 \u20ac factur\u00e9s pour un tarif catalogue de 133 \u20ac et 40 % de remise). L'\u00e9cran compte quand m\u00eame ces lignes pour te le rappeler.",
              "\u26a0\ufe0f Une ligne **avec quantit\u00e9 mais sans prix** compte pour **0** : le total est alors sous-estim\u00e9, et l\u00e0 aussi l'\u00e9cran te le signale.",
              "\u26a0\ufe0f Si le fichier ne porte pas \u00e0 la fois le prix et la quantit\u00e9, la colonne **n'est pas cr\u00e9\u00e9e** \u2014 une colonne de z\u00e9ros ressemblerait \u00e0 un chiffre d'affaires nul.",
            ],
          },
          {
            h: "D'o\u00f9 vient le descriptif",
            lines: [
              "Du **r\u00e9f\u00e9rentiel produits**, aliment\u00e9 chaque nuit depuis TIO (\u00e0 5 h 05). C'est le descriptif que tu saisis dans TIO sur la fiche produit.",
              "Il arrive avec sa **mise en forme** (retours \u00e0 la ligne, listes) : GestLog la convertit en texte lisible dans une cellule Excel.",
              "\u26a0\ufe0f Une r\u00e9f\u00e9rence **sans descriptif** laisse la cellule **vide** \u2014 sa ligne n'est jamais retir\u00e9e. L'\u00e9cran te dit lesquelles. Renseigne-les dans TIO, elles arriveront \u00e0 la synchro suivante.",
            ],
          },
        ],
      },
      {
        id: "export-commandes-produits",
        icon: "\ud83d\udcca",
        title: "Commandes clients + infos produits et EAN",
        keywords:
            "ean code barres commande client code client enseigne prix wholesale prix de vente conseill\u00e9 cat\u00e9gorie taille export excel g\u00e9n\u00e9r\u00e9",
        screen: "/export",
        sections: [
          {
            lines: [
              "**Tout en bas de la page Exports.** Tu ne d\u00e9poses rien : **GestLog g\u00e9n\u00e8re le fichier** depuis ses propres donn\u00e9es, pour la saison choisie en haut de la page.",
              "Un fichier Excel de **14 colonnes** : **EAN**, r\u00e9f\u00e9rence, nom produit, libell\u00e9 couleur, code couleur, taille, quantit\u00e9 command\u00e9e, cat\u00e9gorie, sous-cat\u00e9gorie, **prix wholesale**, **prix de vente conseill\u00e9**, num\u00e9ro de commande, **code client**, enseigne.",
              "**Une ligne par taille**, donc une ligne par code-barres. Les tailles non command\u00e9es n'y sont pas.",
            ],
            tip: "L'\u00e9cran t'annonce le volume **avant** le t\u00e9l\u00e9chargement \u2014 « 39 102 lignes, 80 727 pi\u00e8ces » \u2014 et le fichier est fabriqu\u00e9 par le serveur, pas par ton navigateur. \u26a1",
          },
          {
            h: "Restreindre le fichier",
            lines: [
              "Quatre filtres : le **catalogue**, les **boutiques** (soit *seulement celles-ci*, soit *toutes sauf celles-ci*), les **commandes** et les **r\u00e9f\u00e9rences** (tu peux \u00e9crire `SMPTCH_C001`, ou juste `CCPE27` pour prendre tout ce qui commence par l\u00e0).",
              "Sans filtre, tu as toute la saison. Une saison compl\u00e8te fait entre 35 000 et 40 000 lignes \u2014 c'est normal.",
              "\u26a0\ufe0f Au-del\u00e0 de 150 000 lignes le fichier serait **tronqu\u00e9** : l'\u00e9cran te le dit avant, filtre alors par catalogue ou par boutique.",
            ],
          },
          {
            h: "Choisir une commande",
            lines: [
              "Deux fa\u00e7ons, et elles se **cumulent**. Soit tu **coches** dans la liste \u2014 si tu as d'abord s\u00e9lectionn\u00e9 une boutique, la liste ne montre que ses commandes. Soit tu **tapes** le num\u00e9ro dans le champ du dessous.",
              "**Le pr\u00e9fixe est facultatif** : `754287027085` retrouve `PO-754287027085`. Plusieurs num\u00e9ros se s\u00e9parent par une virgule ou un espace.",
              "\u26a0\ufe0f Si un num\u00e9ro ne correspond \u00e0 rien, l'\u00e9cran te le dit **avant** le t\u00e9l\u00e9chargement \u2014 et s'il existe dans une autre saison, il te dit **laquelle**. Une faute de frappe ne te donnera pas un fichier vide sans explication.",
              "Rien de coch\u00e9 ni de tap\u00e9 = toutes les commandes du p\u00e9rim\u00e8tre.",
            ],
          },
          {
            h: "Toutes les commandes d'une boutique, toutes saisons",
            lines: [
              "En haut de la carte, bascule sur **Plusieurs saisons** : une pastille par saison, plus **Toutes**. Tu sors alors d'un coup toutes les commandes de la boutique, quelle que soit la saison.",
              "Exemple r\u00e9el : *LE KORNER - Cap Sacr\u00e9 C\u0153ur* en toutes saisons \u2192 **670 lignes, 1 013 pi\u00e8ces, 6 commandes sur 4 saisons** (AH26, PE26, PE27 et R\u00e9assort).",
              "Le fichier gagne alors une **15\u1d49 colonne Saison**, en bout de ligne \u2014 sinon deux commandes de saisons diff\u00e9rentes seraient impossibles \u00e0 distinguer. Les 14 colonnes habituelles ne bougent pas d'un pouce.",
              "\u26a0\ufe0f Le filtre **catalogue** dispara\u00eet en multi-saisons : un catalogue appartient \u00e0 une seule saison.",
              "\u26a0\ufe0f **Toutes les saisons sans aucun filtre, c'est 341 875 lignes** \u2014 au-del\u00e0 du plafond, donc tronqu\u00e9. Filtre par boutique : l'exemple ci-dessus ne fait que 670 lignes. L'\u00e9cran t'annonce le volume avant le clic.",
            ],
          },
          {
            h: "Je ne vois qu'une commande pour ma boutique",
            lines: [
              "Si tu es en mode **La saison de la page**, l'export ne porte que sur **UNE saison** \u2014 celle choisie tout en haut. Les autres commandes de la boutique sont tr\u00e8s probablement dans une autre saison : bascule sur **Plusieurs saisons**.",
              "D\u00e8s que tu s\u00e9lectionnes une ou plusieurs boutiques, un **bandeau bleu** te dit combien de commandes elles ont ailleurs, et dans quelles saisons. Exemple r\u00e9el : *LE KORNER - Cap Sacr\u00e9 C\u0153ur* a 1 commande en PE27, 1 en PE26 et **3 en R\u00e9assort**.",
              "\u26a0\ufe0f Si la saison porte des commandes **TEXAS** et **TIO**, seules les TEXAS sortent : ce sont les m\u00eames commandes, vues deux fois. Le bandeau le pr\u00e9cise \u00e0 part.",
              "\u26a0\ufe0f Deux boutiques d'une m\u00eame enseigne sont **deux fiches distinctes** (*LE KORNER* existe en Cap Sacr\u00e9 C\u0153ur, Saint-Leu et Saint-Paul). Cocher l'une ne prend pas les autres.",
            ],
          },
          {
            h: "Quel prix wholesale ?",
            lines: [
              "**Prix de la commande** : le prix r\u00e9ellement pay\u00e9 sur cette ligne. **Tarif de gros du catalogue** : le tarif de base, hors remise.",
              "\ud83d\udd34 Sur une saison dont les commandes viennent de **TEXAS**, le prix de la commande est **indisponible** et le bouton est gris\u00e9. La raison : l'import Texas r\u00e9partit le total de la commande au prorata des pi\u00e8ces, donc toutes les lignes ressortent au m\u00eame prix \u2014 un blouson cuir et un pull sortiraient tous les deux \u00e0 37,75 \u20ac. Le tarif catalogue est utilis\u00e9 \u00e0 la place, et le fichier l'\u00e9crit.",
              "L'onglet **Crit\u00e8res** du fichier dit toujours lequel des deux a servi.",
            ],
          },
          {
            h: "Ce qui peut rester vide",
            lines: [
              "\u26a0\ufe0f **Prix de vente conseill\u00e9** : il n'existe pas sur tous les catalogues. En PE27, **6 262 lignes sur 39 102** n'en ont pas (57 r\u00e9f\u00e9rences, toutes les `CCPE27_`).",
              "\u26a0\ufe0f **EAN** : aujourd'hui **aucune** ligne n'en manque, mais si une taille n'avait pas de code-barres la cellule resterait **vide** \u2014 un code invent\u00e9 serait scann\u00e9 en caisse sur le mauvais article.",
              "Une cellule vide ne fait **jamais** dispara\u00eetre la ligne, et l'\u00e9cran te dit combien il y en a.",
            ],
          },
          {
            h: "Quelles commandes sont dedans",
            lines: [
              "Les **commandes** de la saison (les VSS sont hors p\u00e9rim\u00e8tre), avec les quantit\u00e9s **command\u00e9es** : les pi\u00e8ces sold\u00e9es ne sont pas d\u00e9duites.",
              "\u26a0\ufe0f Si la saison porte \u00e0 la fois des commandes **TEXAS** et **TIO** \u2014 c'est le cas d'AH26 \u2014 seules les TEXAS sortent. Les compter toutes les deux doublerait les quantit\u00e9s. La source retenue est affich\u00e9e \u00e0 l'\u00e9cran.",
              "Les tailles sont rang\u00e9es dans l'ordre de la **grille du produit** (S, M, L, XL\u2026), pas par ordre alphab\u00e9tique.",
            ],
          },
        ],
      },
      {
        id: "export-recoupement",
        icon: "\ud83d\udd33",
        title: "Recoupement modèle × couleurs",
        keywords: "recoupement tableau croisé modèle couleur pantalon bermuda csv commandes à la couleur export",
        screen: "/export",
        sections: [
          {
            lines: [
              "Dans **Exports**, dépose soit l'export **commandes à la couleur** (CSV), soit un classeur **Lancement de commande** (xlsx, un onglet par catégorie) : GestLog te retourne un **tableau croisé**.",
              "Une **ligne par modèle**, une **colonne par couleur**, le **Total Modèle** au bout de chaque ligne et le **Total Couleurs** en bas.",
            ],
            tip: "Tout se passe dans ton navigateur : le fichier n'est ni envoyé ni enregistré. Aucune saison à choisir. 🔒",
          },
          {
            h: "Cumuler plusieurs fichiers",
            lines: [
              "Tu peux déposer **plusieurs fichiers** : le bouton **Ajouter un fichier** les empile et le tableau devient leur **cumul**. Les deux formats se mélangent.",
              "Chaque fichier est listé avec son nombre de pièces et peut être **retiré** seul. L'onglet **Critères** du fichier exporté nomme les sources utilisées.",
              "🔴 **Le cumul additionne.** Si deux fichiers décrivent la **même commande**, elle est comptée **deux fois**. GestLog repère les références présentes dans plusieurs fichiers et te le dit en rouge, avec le nombre de pièces concernées.",
              "Cumuler deux **lots différents** (deux saisons, deux commandes) ne déclenche aucun avertissement : c'est le cas normal.",
            ],
            tip: "Les deux formats ne comptent pas la même chose : le CSV donne le **commandé**, le classeur le **total** (commandé + site + réa). Les cumuler mélange deux natures de chiffre. ⚖️",
          },
          {
            h: "Si le fichier se contredit",
            lines: [
              "Dans un classeur **Lancement de commande**, chaque produit porte un sous-total, suivi du détail de ses coloris. Quand les deux ne collent pas, GestLog te le **signale en orange** avec l'écart exact.",
              "Le tableau reprend alors les **coloris** tels quels et ne corrige rien : c'est à toi de vérifier le fichier d'origine.",
              "⚠️ Le classeur ne porte pas la **sous-catégorie** : ce filtre n'apparaît qu'avec le CSV.",
              "⚠️ Le classeur contient quatre colonnes de quantité : **commandé**, **site**, **réa** et **total**. GestLog lit le **total** (la commande finale) et te l'affiche à côté du nom du fichier.",
            ],
          },
          {
            h: "Filtrer avant d'exporter",
            lines: [
              "**Catégories** puis **Sous-catégories** (elles s'adaptent aux catégories cochées), et une **recherche produit** sur la référence ou la désignation.",
              "Le compteur t'annonce combien de modèles et de couleurs sortiront, et un aperçu du tableau s'affiche avant le téléchargement.",
              "Exemple : coche *Pantalons* et *Bermudas* et tu obtiens 17 modèles × 14 couleurs.",
            ],
          },
          {
            h: "Deux choses à savoir",
            lines: [
              "Une case **vide** signifie que le modèle n'a pas été commandé dans cette couleur. C'est volontaire : un tableau rempli de zéros ne se lit plus.",
              "Modèles et couleurs sont classés du **plus gros volume au plus petit**, pour avoir les porteurs en haut et à gauche.",
              "La quantité utilisée est celle de la colonne **Quantité à la couleur** du CSV — c'est la seule fiable, certaines lignes ayant leurs tailles à zéro.",
            ],
          },
        ],
      },
      {
        id: "export-quantites",
        icon: "\ud83d\udcca",
        title: "Quantités commandées (tableau par taille)",
        keywords: "export quantités commandées taille couleur coloris boutique catalogue période sku référence tableau croisé excel somme total",
        screen: "/export",
        sections: [
          {
            lines: [
              "Dans **Exports**, cet export sort un **tableau des quantités commandées** par les boutiques : une ligne par **référence + coloris**, et **une colonne par taille**.",
              "Les premières colonnes : **Référence**, **Libellé 1** (le titre du produit), **Catégorie**, **Coloris** et **Libellé coloris**.",
              "En bout de ligne, le **total du coloris**. En bas, la **somme par taille** et le **total général**.",
            ],
            tip: "Le compteur au-dessus du bouton annonce combien de références et de pièces sortiront — tu vois le résultat **avant** de télécharger. 🔢",
          },
          {
            h: "Choisir ce qui sort",
            lines: [
              "**Saison** : celle choisie en haut de l'écran Exports.",
              "**Catalogue** : tous, ou un seul.",
              "**Période** : les dates de commande.",
              "**SKU / référence** : tape une ou plusieurs références séparées par des virgules. Un début de référence suffit (`RM` sort tout ce qui commence par RM).",
            ],
          },
          {
            h: "Les deux règles de boutiques",
            lines: [
              "**Aucune sauf…** : seules les boutiques cochées sortent.",
              "**Toutes sauf…** : toutes les boutiques sortent, sauf celles cochées.",
              "Ne rien cocher = toutes les boutiques, quel que soit le mode.",
            ],
          },
          {
            h: "Avec ou sans détail boutique",
            lines: [
              "**Décoché** : le **global** — une ligne par référence et coloris, sans savoir qui a commandé.",
              "**Coché** : **une ligne par boutique**, regroupée par référence + coloris, avec un **sous-total** à la fin de chaque groupe.",
              "La référence et le coloris sont **répétés sur chaque ligne** : c'est fait exprès, ça permet de filtrer et de faire des tableaux croisés dans Excel.",
            ],
            tip: "La ligne **TOTAL** du bas ne compte pas les sous-totaux — elle donne bien le vrai total, pas le double. ✅",
          },
          {
            h: "Deux choses à savoir ⚠️",
            lines: [
              "Ce sont les quantités **commandées** : les pièces **soldées** ne sont pas déduites, et les commandes VSS ne sont pas comptées.",
              "**Certaines commandes n'ont pas de date** (c'est le cas de toutes les commandes Texas d'AH26). Si tu mets une période, elles disparaissent. L'écran te prévient en orange — vide les dates pour les récupérer.",
              "L'onglet **Critères** du fichier rappelle tous les filtres utilisés, plus la source des commandes (TIO ou Texas).",
            ],
          },
        ],
      },
      {
        id: "export-reception",
        icon: "🔢",
        title: "L'export des réceptions (EAN / quantité)",
        keywords: "export réception ean quantité csv saison commande sélecteur vide zip fournisseur fichier",
        screen: "/export",
        sections: [
          {
            h: "Le format",
            lines: [
              "Une valeur par ligne, collée sans espace : **[saison 3c][n° commande 11c][EAN 13c][quantité]**.",
              "Le n° de commande est complété par des 0 à gauche ; les quantités à 0 sont retirées.",
            ],
          },
          {
            h: "Choisir les réceptions",
            lines: [
              "Un **sélecteur** permet de choisir précisément quelles réceptions exporter (multi-sélection + recherche par fournisseur). Aucune sélection = toutes.",
            ],
            tip: "Export **vide** ? Le code saison vient du **fichier commande fournisseur**. S'il manque, **réimporte la commande fournisseur** puis réessaie — le message te le dira.",
          },
          {
            h: "Un seul fichier, ou un par fournisseur",
            lines: [
              "Le sélecteur **Fichiers** te laisse choisir : **un seul fichier** avec toutes les réceptions sélectionnées, ou **un fichier par fournisseur**.",
              "En mode « un par fournisseur », les fichiers arrivent dans un **.zip** — les navigateurs bloquent les téléchargements en rafale, c'est le seul envoi fiable. Chaque fichier porte le code du fournisseur dans son nom.",
              "Le **contenu total est le même** dans les deux cas : seul le découpage change.",
            ],
            tip: "Pratique quand chaque fournisseur doit recevoir **son** fichier : plus besoin de sélectionner ses réceptions à la main puis de recommencer pour le suivant. 📦",
          },
        ],
      },
      {
        id: "conditionnelle",
        icon: "\ud83e\udd1d",
        title: "Vente en conditionnelle (dépôt-vente)",
        keywords: "conditionnelle depot vente livraison declaration retour solde facturer ean ecart",
        screen: "/conditionnelle",
        sections: [
          {
            lines: [
              "La conditionnelle, c'est du **dépôt-vente** : on livre de la marchandise chez un client, il déclare au fil des mois ce qu'il a vendu, et il nous **rend le reste** à la fin.",
              "L'écran suit ce cycle en continu. À tout moment : **reste = livré − vendu − rendu**, produit par produit et taille par taille.",
            ],
            tip: "Une opération = **un client + un libellé** que tu choisis (ex. « TALANGE été 2026 »). Un même client peut en avoir plusieurs en parallèle. 🤝",
          },
          {
            h: "Créer l'opération",
            lines: [
              "Le champ **Client** est une recherche : tape quelques lettres du nom ou du code, et choisis dans les suggestions.",
              "Tant que tu n'as pas retenu une suggestion, GestLog te le signale — il faut un client de la liste, pas un texte libre.",
              "Donne ensuite un **libellé** à l'opération pour la retrouver facilement.",
            ],
          },
          {
            h: "Les trois imports",
            lines: [
              "**1. Livraison** — ce qu'on dépose chez le client. Tu peux en importer **plusieurs** : si tu recomplètes le dépôt en cours de route, les quantités s'ajoutent.",
              "**2. Ventes déclarées** — le relevé que le client envoie. À importer à chaque fois qu'il en envoie un : les imports **se cumulent** et se déduisent du dépôt.",
              "**3. Retour** — ce qu'il nous rend à la fin. Normalement, ça solde tout ce qui restait.",
            ],
            tip: "Erreur de fichier ? Chaque import se **supprime à l'unité** (l'icône corbeille) et le solde se recalcule tout seul. Rien n'est figé. 🗑️",
          },
          {
            h: "Les fichiers acceptés",
            lines: [
              "Excel ou CSV. GestLog cherche les colonnes **par leur nom** : un identifiant produit (**EAN**, ou **référence + couleur + taille**) et une **quantité**.",
              "L'**EAN est prioritaire** : il suffit à lui seul, puisqu'il désigne déjà la référence, la couleur et la taille. Sans EAN, GestLog utilise référence + couleur + taille.",
              "L'en-tête n'a pas besoin d'être en première ligne — un titre au-dessus ne gêne pas.",
            ],
          },
          {
            h: "Les alertes",
            lines: [
              "**Produit jamais livré** : le client déclare un article qui n'a jamais fait partie du dépôt. La ligne apparaît en **rouge**.",
              "**Déclaré en trop** : il annonce plus de pièces qu'il n'en a reçues — le reste passe en négatif. Ligne en **orange**.",
              "**Clôture non soldée** : si le retour ne couvre pas tout, GestLog demande confirmation avant de clôturer et garde l'écart affiché.",
            ],
            tip: "Ces lignes sont **conservées**, jamais écartées : aucune quantité ne disparaît, tu gardes la main pour arbitrer avec le client. ⚠️",
          },
          {
            h: "Ce que tu peux sortir",
            lines: [
              "**Ventes (EAN)** — le fichier de facturation : EAN, référence, couleur, taille, quantité vendue, prix de gros et montant, avec une ligne TOTAL.",
              "**Rapport d'écarts** — tout ce qui n'est pas soldé, avec le motif : jamais livré, déclaré en trop, ou reste en dépôt.",
              "Le **montant à facturer** affiché en haut correspond aux ventes déclarées valorisées au **prix de gros** du référentiel.",
            ],
          },
        ],
      },
      {
        id: "a-vendre",
        icon: "🏷️",
        title: "À vendre : écouler le stock",
        keywords: "a vendre stock ecouler destockage trou taille remise pourcentage disponible entrepot solde",
        screen: "/a-vendre",
        sections: [
          {
            h: "Les collections (plus de Réassort ni Hors-saison)",
            lines: [
              "Le filtre **Collections** ne propose que des saisons **PE** et **AH**. « Réassort » et « Hors-saison » ont disparu de cet écran : un stock à écouler appartient toujours à une collection.",
              "Chaque produit affiche sa **collection de lancement** — la plus ancienne où il a été commandé. Un produit lancé en PE25 et recommandé en AH26 reste un produit PE25, mais il **ressort sur les deux filtres**.",
              "Quand la collection n'est pas connue par les commandes, l'outil la retrouve via un **autre coloris de la même référence**, puis via la **lettre de la référence** (R = AH26, S = PE27, Q = PE26…).",
            ],
            tip: "Une collection **déduite** est affichée en orange avec un **?**, et suivie de « (déduit) » dans l'export. Une supposition ne doit jamais se lire comme une certitude. 🟠",
          },
          {
            h: "Les produits marqués « — »",
            lines: [
              "Une trentaine de produits n'ont **aucune collection identifiable** : ce sont des collections antérieures à PE23, dont GestLog n'a pas l'historique.",
              "Ils restent visibles dans la liste, mais ne ressortent sur **aucun filtre de collection**. Un compteur au-dessus des filtres te dit combien il y en a.",
              "Ils ne sont volontairement pas rangés dans une collection au hasard : mieux vaut un « — » honnête qu'une saison inventée.",
            ],
          },
          {
            lines: [
              "Cet écran répond à une question simple : **qu'est-ce qu'on a en stock, et qu'est-ce qui partira le plus facilement ?**",
              "Tu poses tes critères, la liste s'affiche avec les tailles disponibles, et tu vois immédiatement **combien de pièces** et **quel montant** ça représente.",
            ],
            tip: "Tout est exportable en Excel — l'écran n'affiche que les 300 premières lignes, l'export contient tout. 📄",
          },
          {
            h: "Le critère clé : les trous de tailles",
            lines: [
              "Un produit dont il reste **toutes les tailles à la suite** se vend bien. Un produit dépareillé — du S, plus de M, un peu de L — beaucoup moins.",
              "Un **trou**, c'est une taille à zéro **encadrée** par des tailles en stock. Exemple : `S:15 · M:0 · L:7 · XL:6` → **1 trou** (le M manque au milieu).",
              "⚠️ Les tailles absentes **en bout de gamme ne comptent pas** : `S:5 · M:13 · L:17 · XL:14 · 3XL:0` → **0 trou**. La gamme s'arrête simplement plus tôt, elle n'est pas trouée.",
              "Le réglage **Trous de tailles autorisés** fait le tri : **Non** ne garde que les gammes continues, **Oui** affiche tout le stock, dépareillé compris.",
            ],
            tip: "Sur le stock actuel, environ **2 produits sur 3** n'ont aucun trou. 👍",
          },
          {
            h: "Simuler une remise",
            lines: [
              "Saisis un pourcentage : les prix et le montant total se recalculent instantanément.",
              "La remise s'applique au **prix de gros** — celui auquel les boutiques sont facturées, donc celui qu'on brade pour écouler du stock.",
              "Le **prix public** reste affiché au plein tarif : il ne bouge pas, il sert de repère pour situer le positionnement du produit.",
              "Le **Montant** est donc directement ce que rapporterait l'opération, remise déduite.",
            ],
          },
          {
            h: "Bon à savoir",
            lines: [
              "Le stock affiché est le **stock physique de l'entrepôt**, synchronisé depuis TIO.",
              "⚠️ Ce n'est **pas** le même « disponible » que dans la Répartition : là-bas, c'est ce qui reste à distribuer aux boutiques (reçu moins ce qui est déjà réparti). Ici, c'est ce qu'il y a réellement en stock. Les deux chiffres n'ont pas à être identiques.",
              "Le filtre **saison** retient les produits **commandés** dans les saisons choisies. Un produit permanent, commandé sur plusieurs saisons, peut donc apparaître dans plusieurs.",
              "Tous les produits en stock ont un prix de gros, donc le montant est complet. Si un produit venait à en manquer, ses pièces seraient comptées mais **non valorisées**, et l'écran te le signalerait.",
            ],
          },
        ],
      },
      {
        id: "lancement-commande",
        icon: "🚀",
        title: "Lancement de commande",
        keywords: "lancement commande csv couleur categorie onglet taille rea site total achat tcd sans taille statut validated created panier ecart",
        screen: "/lancement-commande",
        sections: [
          {
            lines: [
              "Cet écran transforme l'export **« commandes à la couleur »** (le CSV sorti de TIO) en **tableaux de lancement** prêts pour le service achat.",
              "Dépose le fichier : GestLog le lit, affiche un aperçu par catégorie, puis génère le classeur Excel.",
            ],
            tip: "C'est le remplaçant du tableau croisé dynamique fait à la main : même structure, mêmes en-têtes, mêmes formules. 📊",
          },
          {
            h: "Ce que contient le fichier généré",
            lines: [
              "**Un onglet par catégorie** (Jersey, Chemise, Denim, Accessoires…), le plus gros volume en premier.",
              "Dans chaque onglet : une ligne de **total catégorie**, puis les **produits triés de la plus grande à la plus petite quantité**, et sous chacun le détail **par couleur** (également trié).",
              "Les colonnes de tailles s'adaptent à la catégorie : `S → 4XL` pour le haut, `29 → 44` pour les pantalons, `TU` pour les accessoires.",
            ],
          },
          {
            h: "Les colonnes de travail",
            lines: [
              "**Commandé** (bleu) : ce qui a été commandé par les boutiques, par taille, plus le total.",
              "**site** (jaune) : **laissé vide, à toi de le remplir** dans Excel — les quantités destinées au site.",
              "**% réa** (cyan) : la part de chaque taille dans le total de la ligne. Formule automatique.",
              "**rea** : la proposition de réassort, calculée par `=ARRONDI.SUP((total × 10 %) × % réa ; 0,5)`. Tu peux écraser la formule si tu veux fixer une quantité.",
              "**total** (orange) : `commandé + site + réa`. Il se recalcule tout seul dès que tu saisis une valeur dans « site » ou que tu modifies un réassort.",
            ],
            tip: "Les formules ne sont posées que sur les lignes **couleur** — c'est là que se fait le lancement. Les lignes produit et catégorie sont des totaux. ✍️",
          },
          {
            h: "D'où viennent les tailles",
            lines: [
              "Dans le CSV, les quantités sont dans des colonnes `T0`, `T1`, `T2`… qui ne portent **aucun nom de taille** : ce sont des **positions**.",
              "GestLog les traduit avec la **grille du produit** au référentiel : `T0` = 1ʳᵉ taille du produit, `T1` = 2ᵉ, etc. C'est pour ça que le même `T0` vaut `S` pour un polo et `29` pour un jean.",
              "Si une référence est **introuvable au référentiel**, l'écran te le signale et laisse ses colonnes nommées `T0`, `T1`… : **aucune pièce n'est perdue**, mais les tailles ne sont pas nommées.",
            ],
            tip: "Une référence signalée = un produit pas encore synchronisé depuis TIO. Vérifie l'écran **Infos produits**. 🔎",
          },
          {
            h: "Vérifier que le total est le bon",
            lines: [
              "En haut de l'écran, **« Pièces commandées »** (ce qui part dans le classeur) est affiché à côté de **« Pièces dans le fichier »**. Les deux doivent être **identiques** — sinon la carte passe en **rouge** et affiche l'écart.",
              "Certaines lignes du CSV portent une quantité **sans aucune taille**. Elles ne sont pas perdues : elles vont dans une colonne **« Sans taille »**, placée en **dernier** dans l'onglet. À toi de les ventiler dans Excel.",
              "Le classeur généré contient une dernière feuille **« Source »** : le fichier d'origine, la date et l'heure de génération, et le détail des totaux.",
            ],
            tip: "Si un modèle te paraît trop gros, regarde d'abord la **date de génération** dans la feuille Source : le classeur vient peut-être d'un export plus ancien. 🕒",
          },
          {
            h: "Commandes validées ou paniers en cours ?",
            lines: [
              "L'export TIO contient les commandes **validées** *et* les paniers encore au statut **`created`**. L'écran affiche le poids de chacun en pièces.",
              "⚠️ Un panier `created` est **en cours de saisie** : la boutique y ajoute et en retire des lignes jusqu'à la validation. C'est la cause la plus fréquente d'un total qui « bouge » entre deux lancements.",
              "Exemple vécu : une commande passée de 1 099 à 925 pièces en une nuit, en perdant 16 lignes au moment d'être validée. Les commandes validées, elles, ne bougent plus.",
              "L'interrupteur **« Ne garder que les commandes validées »** relance le calcul immédiatement, sans recharger le fichier.",
            ],
          },
        ],
      },
      {
        id: "integration-cc",
        icon: "🧾",
        title: "Fichier d'intégration CC",
        keywords: "intégration cc client fichier ean bl texas document ville livraison prix revient",
        screen: "/integration-cc",
        sections: [
          {
            lines: [
              "Cet écran transforme un **export EAN / BL** (le fichier large issu de Texas) en **fichier d'intégration** prêt à envoyer au client — 14 colonnes, propre.",
              "Dépose le fichier : GestLog le lit, te montre un aperçu, et génère **un fichier par numéro de document**.",
            ],
          },
          {
            h: "Un fichier par document",
            lines: [
              "Un export Texas contient parfois **plusieurs BL empilés** (et donc plusieurs clients). L'écran les détecte, **liste chaque document** et affiche un avertissement.",
              "Chaque document a une **case à cocher** : décoche ceux que tu ne veux pas générer. S'il en reste plusieurs, le téléchargement se fait en **zip**.",
            ],
            tip: "Si tu obtiens un document inattendu, ouvre ton fichier source : les lignes du BL précédent y sont probablement encore, parfois **masquées** dans Excel. 👀",
          },
          {
            h: "Le nom du fichier",
            lines: [
              "Il est composé automatiquement : **Fichier intégration + VILLE + N° document + date d'import** (ex. `Fichier intégration ROMANS SUR ISERE 143161 23-07-26.xlsx`).",
              "La **ville** est celle de **livraison** du client, retrouvée à partir du code client (elle est synchronisée depuis TIO chaque nuit).",
              "La **date** est celle du **dépôt du fichier**, pas de la génération : régénérer plus tard redonne le même nom.",
            ],
            tip: "Ville manquante ? L'écran te le signale et génère le nom **sans** la ville plutôt que d'inventer. 🏙️",
          },
          {
            h: "Ce qui est repris",
            lines: [
              "**Toutes les marques** sont reprises ; la colonne *fournisseur* porte la marque de chaque ligne.",
              "Le **prix** est celui **du document** — aucun prix n'est recalculé — simplement **arrondi à 2 décimales**.",
              "Les lignes à **quantité nulle** sont ignorées.",
            ],
          },
        ],
      },
      {
        id: "texas-creation",
        icon: "🧵",
        title: "Création produits Texas",
        keywords: "création produit texas trame import pftarif compléments description google sheet collection famille compta coloris",
        screen: "/texas-creation",
        sections: [
          {
            lines: [
              "Génère les **deux fichiers d'import de Texas Win** — la trame **produits** (PFTarif) et la trame **descriptions** (ComplémentsPF) — à partir de la **Google Sheet collection**.",
              "Dans Google Sheets : **Fichier → Télécharger → Microsoft Excel**, puis dépose le fichier dans l'onglet « Créer des produits ». La saison (W27, S28…) est devinée depuis le nom du fichier.",
            ],
          },
          {
            h: "D'où viennent les codes Texas ?",
            lines: [
              "Il n'y a **pas de fichier de correspondance** : GestLog **apprend** des produits déjà créés dans Texas. Le type inscrit dans la référence (TM**PULL**_W001) donne la famille, la sous-famille, la famille comptable, le code douane et la gamme de tailles.",
              "La couleur « Marine 752 » donne le coloris **752** ; « S au 4XL » donne la gamme et les tailles début / fin ; la composition est retrouvée dans la liste Texas ; le fournisseur donne le pays d'origine.",
              "Chaque case a une couleur : **blanche** = sûre, **orange** = devinée (à relire), **rouge** = introuvable (la ligne ne peut pas être générée). Survole une case pour voir d'où vient la valeur.",
            ],
          },
          {
            h: "Corriger",
            lines: [
              "Clique sur une ligne pour ouvrir sa fiche. Les corrections sont **mémorisées** : corriger la famille d'un type s'applique à toutes les références de ce type, maintenant et aux saisons suivantes.",
              "Coche « Seulement pour ce produit » pour une exception qui ne doit pas devenir une règle.",
              "Une composition qui n'existe pas dans Texas doit d'abord y être **créée**, puis la liste Composit redéposée.",
            ],
          },
          {
            h: "Référentiels Texas",
            lines: [
              "L'onglet « Référentiels Texas » reçoit les exports de Texas : listes (CFamCol, FamStat, SFamStat, FamVCpta, GTaille, Marque, Origine, Composit) et exports produits (ExpPFTar, ExpPFComplements). Tout peut être déposé d'un coup.",
              "Plus l'export **ExpPFTar couvre de saisons**, plus GestLog devine juste.",
            ],
            tip: "Les codes déjà présents dans Texas (produits permanents d'une autre saison) sont **décochés** : ils ne sont pas recréés par erreur. ✅",
          },
        ],
      },
      {
        id: "repartition-magasin",
        icon: "🏪",
        title: "Répartition magasin (1 onglet par fournisseur)",
        keywords: "répartition magasin export onglet fournisseur excel tio grille tailles",
        screen: "/repartition",
        sections: [
          {
            lines: [
              "Transforme un export commande client TIO en un **Excel avec un onglet par fournisseur**, quantités replacées sous les bons libellés de taille.",
            ],
            tip: "À ne pas confondre avec la **Répartition (allocation)** qui partage le stock reçu entre boutiques. Ici, on **découpe un fichier** par fournisseur.",
          },
        ],
      },
    ],
  },

  // ─────────────────────────────────────────── BtoC
  {
    id: "btoc",
    emoji: "🛒",
    title: "BtoC (boutique en ligne)",
    blurb: "Le e-commerce WooCommerce et les clients VIP.",
    articles: [
      {
        id: "btoc-overview",
        icon: "🛍️",
        title: "La boutique en ligne",
        keywords: "btoc woocommerce ventes ca statistiques export clients paramètres",
        screen: "/btoc",
        sections: [
          {
            lines: [
              "L'espace **BtoC** analyse les ventes du site (CA, commandes, panier moyen, top produits/catégories/pays) et propose des **exports** (produits, ventes, clients, meilleures ventes).",
              "Les données viennent de **WooCommerce** (synchronisées automatiquement).",
            ],
          },
        ],
      },
      {
        id: "btoc-cat-globale",
        icon: "\ud83c\udff7\ufe0f",
        title: "Le filtre « Cat. globale »",
        keywords: "btoc stats statistiques catégorie globale titre produit pantalon chemise filtre woocommerce",
        screen: "/btoc",
        sections: [
          {
            lines: [
              "Dans **BtoC → Statistiques**, le filtre **Cat. globale** classe les produits par **type d'article, lu dans leur titre** : si le titre contient « pantalon », c'est un Pantalon.",
              "Il ignore la **casse**, les **accents** et le **pluriel** : « PANTALONS », « pantalon » et « Pantalon » vont au même endroit.",
            ],
            tip: "Le nombre entre parenthèses dans la liste, c'est le nombre de produits du catalogue dans cette catégorie. 🔢",
          },
          {
            h: "Pourquoi il ne faut plus utiliser « Catégorie WooCommerce »",
            lines: [
              "Un même produit porte jusqu'à **onze** catégories WooCommerce, qui mélangent le type d'article et le marketing : *Collection été 50%, FB FR, FR, Non soldés, Pantalon, Pantalon chino, Pantalons, shoppingfeed, Ventes privées, Voir tout pantalon*.",
              "Filtrer là-dessus revient à filtrer sur des opérations commerciales et des canaux de diffusion, pas sur des vêtements.",
              "L'ancien filtre reste disponible sous le nom **Catégorie WooCommerce**, mais pour analyser des ventes, **Cat. globale** est le bon.",
            ],
          },
          {
            h: "Comment le classement décide",
            lines: [
              "Il lit le titre **de gauche à droite** et retient le **premier type d'article reconnu**. C'est ce qui fait qu'une **« Veste en jean »** est une veste et un **« Bermuda en jean »** un bermuda — et pas des jeans.",
              "Une **surchemise** n'est pas une chemise : ce sont deux catégories distinctes.",
              "Les familles proches sont regroupées : blazer et saharienne dans **Veste**, parka et doudoune dans **Manteau**, sacs et portefeuilles dans **Maroquinerie**.",
              "Les rares articles qui ne sont pas des vêtements (carte cadeau, mug…) tombent dans **Autres**.",
            ],
          },
        ],
      },
      {
        id: "btoc-segmentation",
        icon: "\ud83e\udde9",
        title: "Segmentation clientèle",
        keywords: "btoc segmentation client fidélité fréquence achat promo soldes black friday panier taille récurrent",
        screen: "/btoc",
        sections: [
          {
            lines: [
              "L'onglet **Segmentation** répond à une question simple : **qui sont nos clients ?** Combien il y en a, combien de fois ils achètent, à quel prix, dans quelles tailles, et s'ils attendent les promos.",
              "Un **client = une adresse e-mail**, pas un compte : environ **une commande sur deux est passée sans créer de compte**. Compter les comptes ferait disparaître tous ces acheteurs.",
            ],
            tip: "Choisis une **période** en haut de l'écran, ou laisse vide pour tout l'historique. Le bouton **Exporter Excel** sort les 5 tableaux en 5 onglets. 📊",
          },
          {
            h: "Fréquence d'achat",
            lines: [
              "Le nombre de clients qui ont acheté **1 fois, 2 fois, 3 fois, 4 fois, 5 fois et plus**, avec le chiffre d'affaires de chaque groupe.",
              "En bas, deux chiffres à surveiller : les **clients fidélisés** (2 achats et plus) et les **clients à achat unique**.",
            ],
            tip: "C'est l'indicateur de fidélité le plus parlant : faire repasser un client à l'achat unique coûte bien moins cher que d'en trouver un nouveau. 🎯",
          },
          {
            h: "Achats en promotion — deux lectures ⚠️",
            lines: [
              "**Commandes réellement remisées** (encadré rose) : la commande porte un **code promo** ou une **remise**. C'est le chiffre fiable.",
              "**Par période commerciale** : les commandes tombées pendant le **Black Friday** (20–30 nov.), les **soldes** (janvier, 20 juin → juillet) ou la **fin de mois** (du 25 au 31).",
              "⚠️ Les deux ne disent pas la même chose : une commande passée pendant les soldes peut être **au plein tarif**, et une remise peut tomber **hors période**. Ne les additionne pas.",
            ],
          },
          {
            h: "Qui achète en promo ?",
            lines: [
              "**Clients qui n'achètent QUE en promo** : toutes leurs commandes sont remisées. Ils ne reviendront pas au plein tarif — inutile de leur pousser du nouveau produit au prix fort.",
              "**Clients jamais en promo** : ils paient plein pot. C'est la clientèle à protéger, et à ne surtout pas habituer aux remises.",
            ],
          },
          {
            h: "Montants et tailles",
            lines: [
              "**Montant des commandes** : la répartition des paniers (moins de 50 €, 50–100, 100–150, 150–250, 250 € et plus), en nombre de commandes et en CA.",
              "**Tailles commandées** : les tailles classées de la plus vendue à la moins vendue, en pièces. L'écran affiche les 14 premières, l'**export Excel contient tout**.",
            ],
          },
          {
            h: "Cliquer pour voir QUI se cache derrière un chiffre",
            lines: [
              "**Chaque ligne chiffrée de l'écran est cliquable** : une fréquence d'achat, une période de promo, une tranche de panier, une taille, la tuile Clients… Le clic ouvre la **liste des clients concernés**.",
              "Dans cette liste : nom, e-mail, téléphone, ville, nb de commandes, total dépensé, panier moyen, tailles achetées et date du dernier achat.",
              "Un champ **Rechercher** permet de retrouver un **e-mail ou un nom** précis dans le segment — la recherche porte sur **tout le segment**, pas seulement sur les lignes affichées.",
              "Le bouton **Exporter** sort ce sous-ensemble en Excel, avec les mêmes colonnes que l'export ciblé.",
            ],
            tip: "La liste s'affiche par 200 clients ; le bouton en bas en charge davantage. L'export, lui, contient **tout** le segment quoi qu'il arrive. 📄",
          },
          {
            h: "Pourquoi le détail affiche moins que le bloc ⚠️",
            lines: [
              "Les blocs **Promotions** et **Montant des commandes** comptent des **commandes**. Le détail, lui, liste des **clients**.",
              "Un client qui a commandé trois fois pendant les soldes compte pour **3 commandes** dans le bloc mais pour **1 client** dans le détail.",
              "*Exemple réel : la fenêtre soldes affiche 2 373 commandes, et le détail 1 892 clients.* Ce n'est pas une erreur.",
              "Pour les mêmes raisons, cliquer sur une tranche de panier donne les clients qui ont **au moins une** commande dans cette tranche — ils peuvent en avoir d'autres ailleurs.",
            ],
          },
          {
            h: "Export ciblé — sortir SES clients",
            lines: [
              "Le bloc **Export ciblé** sert à ça : tu poses tes critères, GestLog te sort le **fichier complet des clients qui correspondent** (nom, e-mail, téléphone, adresses de facturation et de livraison, totaux, tailles achetées).",
              "Les critères se **cumulent** : *Total dépensé min 500 €* + tailles *3XL* et *4XL* en mode « Uniquement celles-ci » = les gros acheteurs qui ne prennent que ces deux tailles.",
              "Le compteur se met à jour tout seul (**X clients · Y commandes · Z €**) et un aperçu montre les plus gros acheteurs de la sélection — tu vois le résultat **avant** de télécharger.",
            ],
            tip: "Le fichier contient un 2e onglet **Critères** qui rappelle le filtre utilisé. Retrouvé six mois plus tard, l'export reste lisible. 🗂️",
          },
          {
            h: "Les trois modes de taille ⚠️",
            lines: [
              "**Au moins une** : le client a acheté au moins une des tailles cochées — mais il a pu en acheter d'autres.",
              "**Uniquement celles-ci** : il n'a **jamais** acheté d'autre taille. C'est le bon mode pour cibler une morphologie.",
              "**Toutes celles-ci** : il a acheté **chacune** des tailles cochées.",
              "⚠️ L'écart est énorme : sur 2026, « au moins une 3XL/4XL » donne **315 clients**, « uniquement 3XL/4XL » **218**, et « 3XL et 4XL » seulement **19**. Le premier mode ramène aussi les gens qui ont commandé une grande taille **pour quelqu'un d'autre**.",
            ],
          },
          {
            h: "Ce qu'il faut savoir sur les coordonnées",
            lines: [
              "Les coordonnées sont celles de la **dernière commande** du client — les plus à jour.",
              "**Téléphone**, **société** et **VIP** ne sont remplis que si le client a un **compte** sur le site. Un acheteur invité aura ces colonnes vides.",
              "Quelques adresses manquent : elles sont **vides dans WooCommerce** aussi.",
            ],
          },
          {
            h: "Comment sont calculés les montants",
            lines: [
              "Le CA affiché est le montant **réellement encaissé** : total de la commande **moins les remboursements**.",
              "Par défaut, les commandes **annulées, remboursées et en échec** sont exclues.",
              "Les périodes sont calculées en **heure de Paris**, comme dans WooCommerce.",
            ],
          },
        ],
      },
      {
        id: "btoc-parents",
        icon: "\ud83d\udce6",
        title: "Export Produits parents",
        keywords: "btoc export produits parents sku woocommerce reimport prefixe inclure exclure",
        screen: "/btoc",
        sections: [
          {
            lines: [
              "Dans **BtoC → Export**, cet export sort la liste des **produits parents** de WooCommerce — le produit qui porte les déclinaisons de taille et de couleur, pas les variations elles-mêmes.",
              "Il sert à préparer un **fichier de ré-import** : GestLog remplit les SKU, tu complètes le reste dans Excel.",
            ],
          },
          {
            h: "Choisir les références",
            lines: [
              "**Inclure** : tape un préfixe (ex. `RM`) et tu obtiens tous les parents qui commencent par RM.",
              "**Exclure** : le même préfixe donne cette fois **tout sauf** ces références.",
              "Tu peux en mettre plusieurs, séparés par des virgules (`RM, PM`). Les préfixes existants sont proposés juste en dessous avec leur nombre — clique dessus pour les ajouter.",
              "Sans aucun préfixe, tu obtiens la liste complète.",
            ],
            tip: "Le compteur au-dessus du bouton t'annonce combien de produits seront exportés **avant** de télécharger. 🔢",
          },
          {
            h: "Le fichier obtenu",
            lines: [
              "Cinq colonnes : **SKU**, *SKU produits liés*, *SKU ventes croisées*, *ranking*, *slug de catégories*.",
              "⚠️ **Seule la colonne SKU est remplie** — c'est voulu. Les quatre autres n'ont que leur en-tête et sont à compléter dans Excel avant le ré-import.",
              "Le filtre **Statut** est sur « Publiés » par défaut ; bascule sur « Tous » si tu veux aussi les brouillons.",
            ],
          },
        ],
      },
      {
        id: "btoc-ventes-details",
        icon: "📍",
        title: "Export Ventes détaillées (adresses + paiement)",
        keywords: "btoc export ventes détaillées adresse facturation livraison paiement paypal monetico",
        screen: "/btoc",
        sections: [
          {
            lines: [
              "Dans **BtoC → Export**, l'export **Ventes détaillées** sort **une ligne par commande** avec les coordonnées complètes et le moyen de paiement.",
            ],
          },
          {
            h: "Les colonnes",
            lines: [
              "**Facturation** et **Livraison**, séparément : prénom, nom, adresse, code postal, ville, pays.",
              "**Paiement** : le libellé lisible (PayPal, Monetico…) et son code interne.",
              "**Commande** : n°, date, statut, e-mail, total TTC, TVA, frais de port, remboursé, devise.",
              "Filtres : **plage de dates** et **statuts** (le sélecteur partagé en haut de l'onglet).",
            ],
            tip: "Si une commande n'a pas d'adresse de livraison distincte, les colonnes Livraison **reprennent la facturation**, et une colonne le signale. 📦",
          },
          {
            h: "Bon à savoir",
            lines: [
              "Ces coordonnées ont été **récupérées pour tout l'historique** depuis le 01/01/2026 ; les nouvelles commandes se remplissent automatiquement.",
              "Quelques commandes anciennes peuvent avoir des champs vides : c'est qu'ils sont **vides dans WooCommerce** aussi.",
            ],
          },
        ],
      },
      {
        id: "btoc-vip",
        icon: "⭐",
        title: "Les clients VIP (Brevo)",
        keywords: "vip brevo marketing seuil client fidèle email",
        screen: "/btoc",
        sections: [
          {
            lines: [
              "Les clients qui **dépassent un certain montant dépensé** sont détectés comme **VIP** et poussés vers **Brevo** (marketing) automatiquement après chaque synchro.",
            ],
          },
        ],
      },
    ],
  },

  // ─────────────────────────────────────────── Réglages & accès
  {
    id: "reglages",
    emoji: "⚙️",
    title: "Réglages & accès",
    blurb: "Référentiel produit, utilisateurs, ton compte.",
    articles: [
      {
        id: "infos-produits",
        icon: "🔖",
        title: "Infos produits (référentiel)",
        keywords: "infos produits référentiel ean types tailles fournisseur correspondance",
        screen: "/product-info",
        sections: [
          {
            lines: [
              "Le référentiel **trans-saison** : les **types de taille**, les **correspondances Fournisseur → Référence**, et la **base EAN**. On l'alimente par import Excel/CSV.",
              "Ces données servent à **apparier les produits** dans tous les imports et exports (EAN, tailles).",
            ],
          },
        ],
      },
      {
        id: "export-quantites-fournisseur",
        icon: "🏷️",
        title: "Export des quantités commandées, un onglet par fournisseur",
        keywords: "export quantités commandées onglet fournisseur excel tailles colonnes boutique sans fournisseur",
        screen: "/export",
        sections: [
          {
            lines: [
              "**Exports → Quantités commandées**, puis coche **« Un onglet par fournisseur »**.",
              "Tu obtiens un classeur avec **un onglet par fournisseur**, du plus gros volume au plus petit : produits en lignes coloris, tailles en colonnes, et les mêmes filtres que d'habitude (saison, catalogue, période, SKU, boutiques).",
            ],
            tip: "Combine avec « Avec le détail boutique » pour voir qui a commandé quoi chez chaque fournisseur. 🧾",
          },
          {
            h: "Chaque onglet a ses propres tailles",
            lines: [
              "Un jeanier sort en `29 → 44`, un chemisier en `S → 4XL`, un chausseur en `39-42 / 43-46`. Une grille commune rendrait chaque onglet aux trois quarts vide.",
              "Un fournisseur qui fabrique plusieurs familles aura donc beaucoup de colonnes : c'est normal.",
            ],
          },
          {
            h: "L'onglet « Sans fournisseur »",
            lines: [
              "Le fournisseur est cherché **d'abord dans les correspondances importées** (Infos produits → Fournisseur → Réf), **puis dans les commandes fournisseurs** déjà saisies.",
              "Tout ce que ni l'une ni l'autre ne couvre va dans un onglet **« Sans fournisseur »**, placé en dernier. **Rien n'est jamais écarté** : le total du classeur est toujours égal à celui de la feuille unique.",
              "Cet onglet se vide à mesure que tu importes les fichiers CodesBarres des autres saisons.",
            ],
            tip: "Un message te dit combien de références sont sans fournisseur au moment de l'export — pas besoin d'ouvrir le fichier pour le savoir. 👀",
          },
        ],
      },
      {
        id: "sources-tio-texas",
        icon: "⚖️",
        title: "Comparer les commandes TIO et Texas",
        keywords: "tio texas source comparaison commandes importées écart double fiche boutique",
        screen: "/statistics",
        sections: [
          {
            lines: [
              "**Statistiques → onglet « TIO / Texas ».** Les commandes importées des deux côtés, en commandes, lignes, pièces et euros, par catalogue et par boutique.",
              "⚠️ **C'est le seul écran qui montre les deux.** Partout ailleurs, GestLog ne lit qu'une source par saison — **Texas dès qu'elle existe**, TIO sinon. Ce que porte l'autre n'apparaît nulle part.",
            ],
            tip: "L'écran te rappelle laquelle est lue ailleurs, avec une pastille « source lue ». 🔎",
          },
          {
            h: "Comment les commandes sont rapprochées",
            lines: [
              "Les **numéros de commande ne se recoupent pas** : chaque source a sa numérotation. Le lien se fait par le **n° de commande TIO** que les deux portent.",
              "Les volumes, eux, se comparent par **boutique** et par **catalogue** : c'est là qu'on voit ce qui diffère.",
            ],
          },
          {
            h: "« Sans catalogue », c'est quoi ?",
            lines: [
              "Ce n'est **pas un catalogue** : c'est la ligne qui regroupe les commandes dont le champ catalogue est vide, pour qu'elles n'échappent pas au tableau.",
              "Côté **TIO**, le catalogue vient de la colonne « Nom du catalogue de vente » du fichier importé : vide, rien n'est rattaché. En pratique ce sont des **mises à disposition de stock**, sans chiffre d'affaires.",
              "Côté **Texas**, les fichiers ne portent aucun catalogue : GestLog le reprend de la commande TIO correspondante. Sans correspondance, pas de catalogue — ce sont surtout des **réassorts**, et c'est normal.",
            ],
            tip: "L'écart de cette ligne ne compare donc pas la même chose des deux côtés : à lire avec prudence. ⚠️",
          },
          {
            h: "Attention aux fiches boutique en double",
            lines: [
              "Une même boutique peut avoir **deux fiches client**, une vue par TIO et l'autre par Texas. Leurs volumes sont alors comptés séparément, et chacune paraît absente de l'autre source.",
              "L'écran signale ces cas sous le nom de la boutique — « même nom que… » quand c'est rigoureusement identique, « ressemble à… » sinon.",
              "**Rien n'est fusionné automatiquement** : deux boutiques d'une même enseigne peuvent porter des noms voisins sans être la même.",
            ],
            tip: "Coche « Seulement les écarts » pour ne garder que les lignes qui divergent. 🎯",
          },
        ],
      },
      {
        id: "montants-repartition",
        icon: "💶",
        title: "Montants commandés, livrés et manquants",
        keywords: "statistiques montants euros commandé réparti manquant boutique catalogue taux répartition",
        screen: "/statistics",
        sections: [
          {
            lines: [
              "**Statistiques → onglet « Montants livraison ».** Quatre chiffres en haut : **commandé**, **livré**, **manquant** et **réparti**. Puis le détail **par catalogue** et **par boutique**, filtrables.",
              "Tout est en euros. Le **livré** vient des **bons de livraison de l'entrepôt**, le **réparti** de ce que GestLog a attribué : ce ne sont pas la même chose, et voir les deux côte à côte est tout l'intérêt.",
            ],
            tip: "Le taux est colorié : vert au-dessus de 80 %, orange entre 40 et 80, rouge en dessous. On repère d'un coup d'œil qui n'a rien reçu. 🚦",
          },
          {
            h: "Ce que « réparti » veut dire ici",
            lines: [
              "**Livré** = les bons de livraison de l'entrepôt, ce qui est réellement parti. **Réparti** = ce que GestLog a décidé d'attribuer. Une boutique peut être livrée sans avoir jamais été répartie, et l'inverse.",
              "Les répartitions **annulées** ne comptent pas.",
              "⚠️ Aucun montant n'est enregistré sur une quantité répartie : le montant est **déduit au prorata de la pièce** à partir du montant de la ligne de commande.",
            ],
          },
          {
            h: "Comment lire « manquant »",
            lines: [
              "**Manquant = commandé − soldé − livré.** Les pièces soldées sont retirées : elles ne seront jamais livrées, donc elles ne manquent pas. Une pièce répartie mais pas encore expédiée manque toujours.",
              "⚠️ Un catalogue à **0 % livré** peut simplement vouloir dire que ses BL ne sont pas encore importés. Vérifie dans **Livraisons** avant de conclure.",
              "Des pièces livrées à une boutique pour un produit qu'elle n'a pas commandé ne peuvent pas être valorisées : l'écran les compte à part.",
              "Si un montant devient **négatif**, c'est qu'une répartition a attribué plus que la quantité commandée. L'écran le signale et ne corrige rien, pour que l'anomalie se voie.",
            ],
            tip: "Aucun montant n'est stocké sur une quantité livrée : il est déduit au prorata de la pièce, **au prix de la commande**, pour que commandé et livré se comparent sur la même base. 💶",
          },
        ],
      },
      {
        id: "import-livraisons",
        icon: "🚚",
        title: "Importer un fichier de livraisons",
        keywords: "import livraison BL bon de livraison entrepôt xlsx codesbarres manuel rattrapage",
        screen: "/shipments",
        sections: [
          {
            lines: [
              "**Livraisons → « Importer un fichier de livraisons ».** Dépose l'export **CodesBarres** de l'entrepôt : il peut contenir **un seul BL ou plusieurs centaines**, GestLog les découpe par **N° Document**.",
              "Normalement les BL arrivent tout seuls par le dépôt FTP de l'entrepôt. Cet écran sert à **rattraper** quand ce dépôt s'est arrêté.",
            ],
            tip: "Rien n'est écrit tant que tu n'as pas cliqué une seconde fois : le premier dépôt ne fait qu'analyser. 🔍",
          },
          {
            h: "Ce que l'aperçu te montre",
            lines: [
              "Le nombre de **documents**, de **pièces**, de **lignes** et de **boutiques**, ainsi que la **période de livraison** couverte.",
              "Les documents **déjà en base** : ils seront **remplacés**, pas doublés. Réimporter deux fois le même fichier ne change rien.",
              "Les **types de traitement** présents (`LIV`, `LIC`…) : tout est coché, décoche ce que tu ne veux pas importer.",
            ],
          },
          {
            h: "Une limite à connaître",
            lines: [
              "Quand les BL arrivent par le FTP, leur nom de fichier porte la référence de commande (`IS-…` ou `PO-…`), ce qui relie le BL à la commande TIO.",
              "Un export groupé n'a pas cette information : les documents seront rattachés aux **boutiques** par leur code client, mais **pas à une commande précise**. L'écran te le signale avant l'import.",
            ],
          },
        ],
      },
      {
        id: "fournisseur-reference",
        icon: "🏭",
        title: "Rattacher les produits à leur fournisseur",
        keywords: "fournisseur produit référence import excel correspondance sourcing fabricant qui fabrique",
        screen: "/product-info",
        sections: [
          {
            lines: [
              "**Marchandise → Infos produits → onglet « Fournisseur → Réf ».** C'est là qu'on enregistre **quel fournisseur fabrique quelle référence**.",
              "⚠️ Information **sensible** : elle est consultable ici, et **nulle part ailleurs dans GestLog**. L'écran et ses données sont réservés aux comptes qui ont le droit « Infos produits ».",
            ],
            tip: "À ne pas confondre avec le fournisseur affiché en répartition ou en réception : celui-là vient des **commandes fournisseurs**, pas de cette table. 🧭",
          },
          {
            h: "Le fichier à déposer",
            lines: [
              "Un Excel ou un CSV avec au minimum **deux colonnes** : le **code fournisseur** et la **référence produit**. Une troisième colonne de **nom** est acceptée, sinon le code sert de nom.",
              "Les colonnes sont **reconnues toutes seules** à partir de leur titre ; tu peux les corriger à la main avant de valider.",
            ],
          },
          {
            h: "Ce que l'import vérifie pour toi",
            lines: [
              "**Il rattache aux fournisseurs déjà connus** sans se laisser piéger par la casse ou les accents : « Enteks » retrouve **ENTEKS** et n'en crée pas un deuxième. Le compte-rendu liste ces rapprochements.",
              "**Il annonce tout fournisseur créé** : si un nom apparaît là, vérifie que c'est bien un nouveau fournisseur et pas une autre écriture d'un fournisseur existant.",
              "**Il signale en rouge les codes tronqués** : `RASEN` à côté de `RASENTEKSTIL`, par exemple. Rien n'est fusionné tout seul — à toi de corriger le fichier ou de laisser.",
              "Si ton fichier a une **colonne sans titre** (c'est le cas du fournisseur dans l'export Texas « CodesBarres »), elle apparaît comme **« (colonne sans titre) — ex. « KESSLY » »** : choisis-la à la main, la détection automatique ne peut pas deviner.",
              "**Il signale les références inconnues au catalogue** — elles sont conservées (un produit peut arriver avant sa synchro TIO), mais une coquille ne correspondra jamais à rien.",
              "Il relève aussi les **doublons du fichier** et les références rattachées à **plusieurs fournisseurs** (légitime en double sourcing).",
            ],
          },
          {
            h: "Réimporter un fichier corrigé",
            lines: [
              "Par défaut, un import **s'ajoute** à ce qui existe : réimporter un fichier corrigé laisserait les lignes fautives du premier passage en place.",
              "Coche **« Remplacer les correspondances existantes »** pour repartir du fichier seul. Les fournisseurs, eux, ne sont jamais supprimés.",
            ],
            tip: "Le même fichier importé deux fois sans cette case ne crée pas de doublon : les correspondances déjà présentes sont simplement ignorées. 👍",
          },
        ],
      },
      {
        id: "equivalences-couleur",
        icon: "🎨",
        title: "Équivalences de code couleur (produit introuvable)",
        keywords: "équivalence couleur code sss 000 produit introuvable import texas tio ean",
        screen: "/product-info",
        sections: [
          {
            h: "Le problème",
            lines: [
              "Un même coloris peut avoir **deux codes différents** : par exemple « sans couleur » est **SSS** dans Texas mais **000** dans TIO (le référentiel).",
              "Résultat : à l'import, l'outil ne trouve pas le produit → **« Produit introuvable »**, et la ligne est ignorée.",
            ],
          },
          {
            h: "La solution",
            lines: [
              "Va dans **Infos produits → Équivalences couleur** et crée l'équivalence : code des fichiers = **SSS**, code du référentiel = **000** (libellé « Sans » en option).",
              "À l'import suivant, l'outil cherchera le produit sous **000**, puis le **basculera** sous **SSS**.",
            ],
            tip: "Résultat : **SSS s'affiche partout** (le code de tes commandes), tout en gardant les **EAN** et la **grille de tailles** d'origine. Rien n'est perdu. ✨",
          },
          {
            h: "Bon à savoir",
            lines: [
              "La bascule est **prudente** : seules les références réellement rencontrées en SSS changent. Les autres produits en 000 ne bougent pas.",
              "Elle se fait **au moment de l'import** — il faut donc **réimporter** le fichier après avoir créé l'équivalence.",
              "Supprimer une équivalence n'annule pas les bascules déjà faites.",
            ],
          },
        ],
      },
      {
        id: "utilisateurs",
        icon: "👥",
        title: "Les utilisateurs & permissions",
        keywords: "utilisateurs admin permissions écran code connexion rôle accès",
        screen: "/users",
        sections: [
          {
            lines: [
              "Réservé aux **administrateurs** : créer des comptes (nom + **code de connexion** + rôle) et choisir **à quels écrans** chaque utilisateur a accès.",
            ],
            tip: "Un **administrateur voit tout**. Les restrictions d'écran ne s'appliquent qu'aux comptes **Utilisateur**.",
          },
          {
            h: "Choisir les écrans",
            lines: [
              "Les cases à cocher sont rangées **dans les mêmes groupes que le menu** (Marchandise, Commandes, Répartition & expédition…), avec un compteur du type **12/23** en haut.",
              "Chaque groupe a son raccourci **Tous / Aucun**, et la mention **(partiel)** signale un groupe où seuls certains écrans sont cochés.",
              "Cocher **Import** donne aussi **Correction réception** : c'est le même écran, vu sous deux angles.",
            ],
            tip: "Côté utilisateur, le menu s'adapte tout seul : un groupe sans aucun écran autorisé disparaît, et un groupe à un seul écran s'affiche directement en ligne. 🧭",
          },
        ],
      },
      {
        id: "mon-compte",
        icon: "🙋",
        title: "Mon compte",
        keywords: "compte code connexion nom déconnexion mot de passe",
        screen: "/account",
        sections: [
          {
            lines: [
              "Modifie ton **nom affiché**, change ton **code de connexion** (4 chiffres), ou **déconnecte-toi**.",
            ],
            tip: "Il n'y a pas de mot de passe : la connexion se fait avec un **code numérique**. Garde-le pour toi. 🔒",
          },
        ],
      },
    ],
  },

  // ─────────────────────────────────────────── Concepts clés
  {
    id: "concepts",
    emoji: "🧠",
    title: "Concepts clés",
    blurb: "À comprendre une fois pour ne plus jamais se tromper.",
    articles: [
      {
        id: "tio-vs-texas",
        icon: "⚔️",
        title: "TIO vs Texas : qui gagne ?",
        keywords: "tio texas source vérité archive bascule repli double",
        sections: [
          {
            lines: [
              "**Texas gagne** dès qu'une saison a des commandes Texas importées : tous les écrans B2B basculent dessus (c'est la **vérité**).",
              "**TIO** reste en **archive**. Tant qu'il n'y a pas de Texas pour la saison, tu vois TIO (**repli automatique**).",
            ],
            tip: "Un chiffre te semble faux après un import Texas ? Vérifie que tu regardes la **bonne saison**, et signale l'écran concerné à l'admin.",
          },
        ],
      },
      {
        id: "deux-livre",
        icon: "📦",
        title: "Les deux « livré » (ne pas confondre)",
        keywords: "livré différence bl entrepôt delivery interne récap réassort",
        sections: [
          {
            lines: [
              "**Livré = BL entrepôt** (Réassort, Statistiques) : ce que l'entrepôt a réellement expédié, remonté par les bons de livraison.",
              "**Livré = livraisons internes** (Récap clients) : les livraisons que **tu as générées** dans GestLog (statut Expédiée/Validée dépôt).",
            ],
            tip: "Ces deux chiffres peuvent **différer** : l'un vient de l'entrepôt, l'autre de ton flux de préparation. C'est normal.",
          },
        ],
      },
      {
        id: "depot-vs-livraisons",
        icon: "🔁",
        title: "Dépôt vs Livraisons",
        keywords: "dépôt livraisons différence interne ftp bl document",
        sections: [
          {
            lines: [
              "**Vue dépôt** : les livraisons **internes** que tu as générées, à valider physiquement.",
              "**Livraisons** : les **BL/factures importés de l'entrepôt** (via FTP), pour consultation.",
            ],
          },
        ],
      },
      {
        id: "ean-gammes",
        icon: "🔠",
        title: "EAN, gammes et tailles",
        keywords: "ean gamme taille grille code barre décodage couleur",
        sections: [
          {
            lines: [
              "Un **EAN** est le code-barres d'un produit précis (référence + couleur + taille). Il sert aux exports vers le dépôt et la caisse.",
              "Une **gamme** est un barème de tailles (ex. S,M,L,XL…). Les imports décodent les quantités grâce à la gamme du produit.",
              "La **couleur** est le code avant le tiret : « 208-Cognac » → **208**.",
            ],
          },
        ],
      },
      {
        id: "ca-origine",
        icon: "💶",
        title: "Le CA : d'où vient le chiffre ?",
        keywords: "ca chiffre affaires facturé commande montant différence statistiques comparaison",
        sections: [
          {
            lines: [
              "**Statistiques / Dashboard** : le CA = **montant facturé HT** (issu des factures).",
              "**Comparaison saisons / clients** : le CA = **montant de la commande** (ce qui a été commandé).",
            ],
            tip: "Deux angles différents : l'un mesure ce qui est **réellement facturé**, l'autre ce qui a été **commandé**. Compare toujours des écrans de même nature.",
          },
        ],
      },
    ],
  },
];
