# OpenUtau.Cli

Ce dossier reçoit la ligne de commande d'OpenUtau, construite depuis le fork
[OpenUtau-Chiaki](https://github.com/chiakich/OpenUtau-chiaki) à la version épinglée dans
`scripts/outils-manifest.json` (MIT). Elle sert au composant « Chanter une mélodie ».

Le binaire est autonome, sans interface graphique et **sans voix embarquée** : la voix CHiAKi se
télécharge séparément depuis Hugging Face (voir `scripts/modeles-manifest.json`).

Les fichiers ne sont pas versionnés. Ils vivent sur la release `assets`, à la version épinglée,
et se récupèrent avec leur empreinte :

```bash
npm run outils              # récupère pour cette plateforme, et vérifie le SHA-256
npm run outils:verifier     # dit ce qui manque, sans rien toucher
```

## Reconstruire depuis la source

La version épinglée se reconstruit avec le SDK .NET 10 :

```bash
npm run outils:construire openutau
```

Sous Windows comme sous Linux, `dotnet publish OpenUtau.Cli/OpenUtau.Cli.csproj` produit les
fichiers plats attendus ici. La voix CHiAKi n'est jamais incluse : ses conditions autorisent
l'usage dans une application, mais interdisent de la redistribuer seule.
