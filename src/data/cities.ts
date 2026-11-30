/**
 * Organisation FICTIVE de démo : 5 régions x 5 secteurs x 20 centres = 500 centres.
 * Format des villes : "département:Ville,Ville;département:Ville..."
 * Le premier secteur (Paris) est généré : 1 centre par arrondissement.
 */
export interface SectorDef {
  sector: string
  cities: string // vide pour Paris (généré)
}
export interface RegionDef {
  name: string
  sectors: SectorDef[]
}

export const ORG: RegionDef[] = [
  {
    name: 'Île-de-France & Centre',
    sectors: [
      { sector: 'Paris', cities: '' },
      {
        sector: 'Hauts-de-Seine & Yvelines',
        cities:
          '92:Boulogne-Billancourt,Nanterre,Courbevoie,Colombes,Asnières-sur-Seine,Issy-les-Moulineaux,Levallois-Perret,Neuilly-sur-Seine,Clamart,Rueil-Malmaison;78:Versailles,Saint-Germain-en-Laye,Poissy,Mantes-la-Jolie,Sartrouville,Montigny-le-Bretonneux,Rambouillet,Houilles,Chatou,Le Chesnay-Rocquencourt',
      },
      {
        sector: "Seine-Saint-Denis, Val-de-Marne & Val-d'Oise",
        cities:
          "93:Saint-Denis,Montreuil,Aubervilliers,Drancy,Bondy,Rosny-sous-Bois,Livry-Gargan;94:Créteil,Vitry-sur-Seine,Saint-Maur-des-Fossés,Champigny-sur-Marne,Ivry-sur-Seine,Vincennes;95:Cergy,Argenteuil,Sarcelles,Enghien-les-Bains,Montmorency,Pontoise,Garges-lès-Gonesse",
      },
      {
        sector: 'Seine-et-Marne & Essonne',
        cities:
          '77:Meaux,Melun,Chelles,Pontault-Combault,Fontainebleau,Provins,Torcy,Savigny-le-Temple;91:Évry-Courcouronnes,Corbeil-Essonnes,Massy,Palaiseau,Savigny-sur-Orge,Sainte-Geneviève-des-Bois,Étampes,Athis-Mons,Brétigny-sur-Orge,Les Ulis,Longjumeau,Draveil',
      },
      {
        sector: 'Centre-Val de Loire',
        cities:
          '45:Orléans,Montargis,Olivet,Gien,Pithiviers;37:Tours,Amboise,Joué-lès-Tours,Saint-Cyr-sur-Loire,Loches;41:Blois,Vendôme,Romorantin-Lanthenay;18:Bourges,Vierzon;28:Chartres,Dreux,Châteaudun;36:Châteauroux,Issoudun',
      },
    ],
  },
  {
    name: 'Nord & Est',
    sectors: [
      {
        sector: 'Nord',
        cities:
          "59:Lille,Roubaix,Tourcoing,Villeneuve-d'Ascq,Dunkerque,Valenciennes,Douai,Cambrai,Maubeuge,Armentières;62:Calais,Boulogne-sur-Mer,Arras,Lens,Béthune,Liévin,Hénin-Beaumont,Saint-Omer,Le Touquet-Paris-Plage,Berck",
      },
      {
        sector: 'Picardie & Champagne',
        cities:
          '80:Amiens,Abbeville;60:Beauvais,Compiègne,Creil,Senlis;02:Saint-Quentin,Laon,Soissons,Château-Thierry;51:Reims,Épernay,Châlons-en-Champagne,Vitry-le-François;10:Troyes,Romilly-sur-Seine;52:Chaumont,Saint-Dizier;08:Charleville-Mézières,Sedan',
      },
      {
        sector: 'Normandie',
        cities:
          "76:Rouen,Le Havre,Dieppe,Elbeuf,Fécamp;27:Évreux,Vernon,Louviers;14:Caen,Bayeux,Lisieux,Deauville,Hérouville-Saint-Clair;50:Cherbourg-en-Cotentin,Saint-Lô,Granville,Avranches;61:Alençon,Flers,L'Aigle",
      },
      {
        sector: 'Lorraine & Alsace',
        cities:
          '57:Metz,Thionville,Forbach,Sarreguemines;54:Nancy,Lunéville,Toul;88:Épinal,Saint-Dié-des-Vosges;55:Bar-le-Duc,Verdun;67:Strasbourg,Haguenau,Sélestat,Saverne,Schiltigheim;68:Colmar,Mulhouse,Saint-Louis,Thann',
      },
      {
        sector: 'Bourgogne & Franche-Comté',
        cities:
          '21:Dijon,Beaune,Chenôve;89:Auxerre,Sens,Joigny;58:Nevers,Cosne-Cours-sur-Loire;71:Mâcon,Chalon-sur-Saône,Le Creusot,Autun,Montceau-les-Mines;25:Besançon,Montbéliard,Pontarlier;90:Belfort;70:Vesoul;39:Lons-le-Saunier,Dole',
      },
    ],
  },
  {
    name: 'Ouest',
    sectors: [
      {
        sector: 'Bretagne',
        cities:
          '35:Rennes,Saint-Malo,Fougères,Vitré;29:Brest,Quimper,Morlaix,Concarneau,Landerneau;56:Lorient,Vannes,Pontivy,Auray,Ploërmel;22:Saint-Brieuc,Lannion,Dinan,Guingamp,Loudéac,Lamballe-Armor',
      },
      {
        sector: 'Pays de la Loire',
        cities:
          '44:Nantes,Saint-Nazaire,Rezé,Saint-Herblain,La Baule-Escoublac,Pornic,Ancenis-Saint-Géréon,Châteaubriant;49:Cholet,Angers,Saumur,Segré-en-Anjou-Bleu;72:Le Mans,La Flèche,Sablé-sur-Sarthe,Mamers;53:Laval,Mayenne,Château-Gontier-sur-Mayenne,Craon',
      },
      {
        sector: 'Vendée & Poitou-Charentes',
        cities:
          "85:La Roche-sur-Yon,Les Sables-d'Olonne,Challans,Fontenay-le-Comte,Luçon;86:Poitiers,Châtellerault,Loudun;79:Niort,Parthenay,Bressuire,Thouars;17:La Rochelle,Rochefort,Saintes,Royan,Saint-Martin-de-Ré;16:Angoulême,Cognac,Ruffec",
      },
      {
        sector: 'Gironde & Landes',
        cities:
          '33:Bordeaux,Mérignac,Pessac,Talence,Arcachon,Libourne,Bègles,Lormont,Villenave-d\'Ornon,Langon;40:Mont-de-Marsan,Dax,Biscarrosse,Saint-Paul-lès-Dax;24:Périgueux,Bergerac,Sarlat-la-Canéda;47:Agen,Villeneuve-sur-Lot,Marmande',
      },
      {
        sector: 'Limousin & Auvergne Ouest',
        cities:
          '87:Limoges,Saint-Junien,Panazol;19:Brive-la-Gaillarde,Tulle,Ussel;23:Guéret,Aubusson;63:Clermont-Ferrand,Riom,Issoire,Thiers,Cournon-d\'Auvergne;03:Vichy,Montluçon,Moulins,Yzeure;15:Aurillac,Saint-Flour;43:Le Puy-en-Velay',
      },
    ],
  },
  {
    name: 'Sud-Ouest & Provence',
    sectors: [
      {
        sector: 'Pays Basque & Béarn',
        cities:
          "64:Bayonne,Biarritz,Anglet,Saint-Jean-de-Luz,Hendaye,Pau,Oloron-Sainte-Marie,Orthez,Lescar,Mourenx,Saint-Palais,Mauléon-Licharre,Gan;65:Tarbes,Lourdes,Bagnères-de-Bigorre,Lannemezan;32:Auch,Condom,L'Isle-Jourdain",
      },
      {
        sector: 'Toulouse & Haute-Garonne',
        cities:
          "31:Toulouse,Blagnac,Colomiers,Tournefeuille,Muret,Balma,Ramonville-Saint-Agne,Saint-Gaudens,Castanet-Tolosan,L'Union,Cugnaux,Villefranche-de-Lauragais,Revel;82:Montauban,Castelsarrasin,Moissac;09:Foix,Pamiers,Saint-Girons;81:Lavaur",
      },
      {
        sector: 'Tarn, Aveyron & Lot',
        cities:
          '81:Albi,Castres,Gaillac,Mazamet,Carmaux,Graulhet;12:Rodez,Millau,Villefranche-de-Rouergue,Decazeville,Onet-le-Château,Saint-Affrique;46:Cahors,Figeac,Gourdon;48:Mende,Marvejols;11:Carcassonne,Castelnaudary,Limoux',
      },
      {
        sector: 'Languedoc',
        cities:
          '34:Montpellier,Béziers,Sète,Agde,Lunel,Lattes,Castelnau-le-Lez,Pézenas;30:Nîmes,Alès,Bagnols-sur-Cèze,Uzès,Beaucaire,Le Grau-du-Roi;11:Narbonne;66:Perpignan,Canet-en-Roussillon,Céret,Prades,Saint-Estève',
      },
      {
        sector: 'Provence Ouest',
        cities:
          "13:Marseille,Aix-en-Provence,Aubagne,La Ciotat,Martigues,Salon-de-Provence,Arles,Istres,Vitrolles,Marignane;84:Avignon,Carpentras,Cavaillon,Orange,Apt,Pertuis,L'Isle-sur-la-Sorgue;04:Digne-les-Bains,Manosque,Sisteron",
      },
    ],
  },
  {
    name: 'Sud-Est & Alpes',
    sectors: [
      {
        sector: "Côte d'Azur",
        cities:
          '06:Nice,Cannes,Antibes,Grasse,Cagnes-sur-Mer,Menton,Le Cannet,Vence,Saint-Laurent-du-Var,Mandelieu-la-Napoule;83:Toulon,La Seyne-sur-Mer,Hyères,Fréjus,Draguignan,Saint-Raphaël,Brignoles,Six-Fours-les-Plages,Sanary-sur-Mer,Sainte-Maxime',
      },
      {
        sector: 'Rhône',
        cities:
          '69:Lyon,Villeurbanne,Vénissieux,Caluire-et-Cuire,Bron,Saint-Priest,Vaulx-en-Velin,Décines-Charpieu,Tassin-la-Demi-Lune,Écully,Oullins-Pierre-Bénite,Givors,Villefranche-sur-Saône,L\'Arbresle,Tarare,Mions,Meyzieu,Rillieux-la-Pape,Sainte-Foy-lès-Lyon,Francheville',
      },
      {
        sector: 'Alpes',
        cities:
          "38:Grenoble,Échirolles,Meylan,Voiron,Vienne,Bourgoin-Jallieu,Saint-Martin-d'Hères;74:Annecy,Annemasse,Thonon-les-Bains,Cluses,Chamonix-Mont-Blanc,Sallanches,Bonneville;73:Chambéry,Aix-les-Bains,Albertville,Saint-Jean-de-Maurienne;05:Gap,Briançon",
      },
      {
        sector: 'Loire, Ain & Drôme-Ardèche',
        cities:
          '42:Saint-Étienne,Saint-Chamond,Roanne,Firminy,Montbrison;01:Bourg-en-Bresse,Oyonnax,Ambérieu-en-Bugey,Belley,Gex;26:Valence,Montélimar,Romans-sur-Isère,Pierrelatte,Nyons,Die;07:Privas,Annonay,Aubenas,Guilherand-Granges',
      },
      {
        sector: 'Corse & littoral',
        cities:
          '2A:Ajaccio,Porto-Vecchio,Propriano,Bonifacio,Sartène;2B:Bastia,Calvi,Corte,L\'Île-Rousse,Ghisonaccia;83:Saint-Tropez,Cogolin,Bandol,Carqueiranne;13:Cassis,Gardanne,Miramas,Tarascon,Fos-sur-Mer,Châteaurenard',
      },
    ],
  },
]

/** Développe "dep:Ville,Ville;dep:Ville" en [{city, dep}] */
export function parseCities(spec: string): { city: string; dep: string }[] {
  if (!spec) return []
  return spec.split(';').flatMap((grp) => {
    const [dep, list] = grp.split(':')
    return list.split(',').map((city) => ({ city: city.trim(), dep }))
  })
}
