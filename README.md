# Cadence

Petite application web mobile pour journaliser des prises de nicotine selon des intervalles personnels.

L’accueil est personnalisé pour Victor avec une phrase de motivation quotidienne. L’historique propose des graphiques par jour, semaine et mois, et la page « Effets » synthétise les effets négatifs connus ou possibles du vapotage.

## Règles appliquées

- 90 minutes entre deux taffs « travail » ;
- une taff repas est bloquée si une taff travail a été enregistrée dans les 60 minutes précédentes ;
- 90 minutes après une taff repas avant une nouvelle taff travail ;
- aucune taff travail ni taff après dîner entre 22:00 inclus et 06:00 ;
- une seule taff par repas et par jour.

L’application affiche une disponibilité selon ces règles uniquement. Elle ne détermine pas une dose sûre et ne remplace pas un avis médical.

## Lancer en local

Dans ce dossier :

```bash
python3 -m http.server 8080
```

Ouvrir ensuite `http://localhost:8080`.

## Installer sur iPhone

Pour que le mode hors ligne et l’installation fonctionnent sur iPhone, publier le dossier sur un hébergement web statique en HTTPS. Puis :

1. ouvrir l’adresse dans Safari ;
2. toucher **Partager** ;
3. choisir **Sur l’écran d’accueil**.

Les entrées sont conservées uniquement dans le stockage local du navigateur utilisé. Le bouton **Exporter mes données** permet d’enregistrer une copie JSON.
