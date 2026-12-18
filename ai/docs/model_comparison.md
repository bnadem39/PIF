# Comparaison de modèles — signal IA (3 classes)

Même données (186,132 lignes, 88 tickers), mêmes 5 folds temporels avec gap de 440 lignes.

| model                                     | AUC directionnelle   | AUC macro (OvR)   | F1 macro      | Accuracy      | Précision directionnelle   |
|:------------------------------------------|:---------------------|:------------------|:--------------|:--------------|:---------------------------|
| Référence (classe majoritaire)            | 0.500 ± 0.000        | 0.500 ± 0.000     | 0.268 ± 0.004 | 0.674 ± 0.015 | nan ± nan                  |
| Régression logistique                     | 0.531 ± 0.020        | 0.635 ± 0.013     | 0.400 ± 0.011 | 0.480 ± 0.011 | 0.543 ± 0.016              |
| Random Forest                             | 0.565 ± 0.007        | 0.633 ± 0.011     | 0.408 ± 0.011 | 0.496 ± 0.016 | 0.567 ± 0.023              |
| LightGBM                                  | 0.577 ± 0.013        | 0.650 ± 0.014     | 0.418 ± 0.015 | 0.500 ± 0.015 | 0.578 ± 0.028              |
| XGBoost (sans arrêt précoce)              | 0.574 ± 0.012        | 0.648 ± 0.014     | 0.417 ± 0.015 | 0.500 ± 0.014 | 0.576 ± 0.028              |
| XGBoost (config du projet, arrêt précoce) | 0.575 ± 0.011        | 0.649 ± 0.015     | 0.418 ± 0.016 | 0.500 ± 0.013 | 0.577 ± 0.028              |

Lecture : moyenne ± écart-type sur les 5 folds. AUC directionnelle = capacité à distinguer Achat et Vente (0,5 = hasard).
La « référence » prédit toujours la classe majoritaire (Neutre) : elle donne une accuracy de 67 % mais ne distingue rien (AUC = 0,5).

Folds (sur 5) où XGBoost sans arrêt précoce bat chaque modèle en AUC directionnelle :

- Référence : 5/5
- Régression logistique : 5/5
- Random Forest : 4/5
- LightGBM : 0/5
- XGBoost (config du projet, arrêt précoce) : 2/5
