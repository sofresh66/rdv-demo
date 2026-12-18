# RDV Démo — guide de démarrage (Windows)

Système de prise de rendez-vous en ligne avec rappels anti-no-show, pour un salon fictif (**Maison Camélia**).
Tout tourne **gratuitement** : Supabase (plan Free) pour la base de données, votre PC pour le site.
**Aucun SMS n'est envoyé** : ils sont simulés et visibles dans l'espace pro.

---

## Étape 1 — Installer les outils (une seule fois)

Ouvrez **PowerShell** (menu Démarrer → tapez « PowerShell »).

```powershell
# Node.js (fait tourner le site). Version 20.9 minimum.
winget install OpenJS.NodeJS.LTS

# Visual Studio Code (éditeur de code gratuit, recommandé)
winget install Microsoft.VisualStudioCode
```

**Fermez puis rouvrez PowerShell**, puis vérifiez :

```powershell
node -v   # doit afficher v20.9 ou plus (ex. v24.x)
npm -v
```

> Si plus tard une commande affiche « l'exécution de scripts est désactivée sur ce système », tapez une fois :
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` puis répondez `O`.

---

## Étape 2 — Créer la base de données Supabase (gratuit)

1. Allez sur **supabase.com** → *Start your project* → créez un compte (GitHub ou e-mail).
2. *New project* :
   - Name : `rdv-demo`
   - Database password : cliquez *Generate a password* et **gardez-le** dans un endroit sûr
   - Region : **West EU (Paris)** (ou la région européenne la plus proche)
   - Plan : **Free**
   - Attendez 1 à 2 minutes que le projet soit prêt.
3. Menu de gauche → **SQL Editor** → *New query* :
   - Collez **tout** le fichier `supabase/01_schema.sql` → bouton **Run**.
     Résultat attendu : `Success. No rows returned`.
     (Si Supabase demande une confirmation pour une requête « destructive », validez : c'est normal.)
   - *New query* à nouveau → collez **tout** `supabase/02_salon_demo.sql` → **Run** (confirmez si demandé).
4. Vérification : menu **Table Editor** → la table `services` contient 7 prestations.
5. Récupérez deux informations (à coller à l'étape 4) :
   - **L'adresse du projet** (*Project URL*, de la forme `https://xxxxx.supabase.co`) : sur la page d'accueil du projet
     ou dans *Project Settings* → *Data API*.
   - **La clé secrète** : *Project Settings* → *API Keys* → section *Secret keys* (commence par `sb_secret_`).
     Sur un ancien projet : la clé nommée `service_role`.
     ⚠️ Cette clé donne tous les droits sur la base : ne la partagez jamais et ne la mettez jamais sur GitHub.

> Plan Free : le projet se met en pause après environ une semaine sans activité. Pour le réveiller :
> tableau de bord Supabase → *Restore project*.

---

## Étape 3 — Récupérer le code

### Option A (recommandée) : à partir du fichier `rdv-demo.zip`

```powershell
cd $HOME\Documents
Expand-Archive -Path "$HOME\Downloads\rdv-demo.zip" -DestinationPath .
cd rdv-demo
npm install
```

### Option B : créer le projet et copier-coller les fichiers un par un

```powershell
cd $HOME\Documents
npx create-next-app@16.5.3 rdv-demo --typescript --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --yes
cd rdv-demo
npm install @supabase/supabase-js@2.120.1 zod@4.6.7 luxon@3.7.2 libphonenumber-js@1.13.19
npm install -D @types/luxon@3.7.6
Remove-Item public\*.svg
code .
```

Puis, dans VS Code, créez chaque fichier du document `LIVRABLE.md` (section « Code de tous les fichiers ») :
clic droit dans l'explorateur → *Nouveau fichier* → tapez le chemin complet, par exemple
`src/app/rdv/[token]/page.tsx` (VS Code crée les dossiers tout seul), puis collez le code.
Les fichiers `next.config.ts`, `src/app/layout.tsx`, `src/app/page.tsx` et `src/app/globals.css` existent déjà :
**remplacez tout leur contenu**. Dans `.gitignore`, ajoutez la ligne `!.env.example` sous la ligne `.env*`.

---

## Étape 4 — Les variables d'environnement (`.env.local`)

```powershell
Copy-Item .env.example .env.local
notepad .env.local
```

Remplissez :

| Variable | Valeur |
|---|---|
| `SUPABASE_URL` | l'adresse du projet Supabase (étape 2) |
| `SUPABASE_SECRET_KEY` | la clé secrète Supabase (étape 2) |
| `BUSINESS_SLUG` | `maison-camelia` (ne changez pas pour la démo) |
| `APP_URL` | `http://localhost:3000` |
| `PRO_PASSWORD` | le mot de passe de l'espace pro, au choix |
| `SESSION_SECRET` | une longue phrase aléatoire (voir ci-dessous) |
| `CRON_SECRET` | un autre mot de passe, au choix |
| `SMS_MODE` | `simulation` |

Pour générer un `SESSION_SECRET` aléatoire :

```powershell
[Convert]::ToBase64String((1..48 | ForEach-Object { [byte](Get-Random -Maximum 256) }))
```

Enregistrez le fichier (Ctrl+S).

---

## Étape 5 — Lancer le site en local

```powershell
npm run dev
```

- Site public : <http://localhost:3000>
- Espace pro : <http://localhost:3000/pro> (mot de passe = `PRO_PASSWORD`)
- Pour arrêter : **Ctrl + C** dans PowerShell.
- Après toute modification de `.env.local` : arrêtez (Ctrl+C) et relancez `npm run dev`.

**Première fois** : espace pro → **Outils démo** → **Générer les données de démo**
(crée des clients, 5 semaines de rendez-vous et un jour complet avec 2 personnes en liste d'attente).

---

## Étape 6 — Tester la démo de bout en bout

| # | Action | Résultat attendu |
|---|---|---|
| 1 | Accueil → *Prendre rendez-vous* → *Coupe homme* | Les jours s'affichent ; dimanche, lundi et les jours fériés sont « Fermé » |
| 2 | Regarder les horaires d'aujourd'hui | Aucun horaire passé, ni dans les 2 prochaines heures |
| 3 | Choisir un horaire, saisir un nom et `06 39 98 12 34` → *Confirmer* | Écran « Rendez-vous confirmé ! » |
| 4 | Retourner sur *Prendre rendez-vous*, même prestation et même jour | L'horaire réservé a disparu |
| 5 | Ouvrir `/reserver` dans 2 onglets, choisir *Coupe homme* **avec Camille**, le même jour et le même horaire, valider dans l'un puis dans l'autre | Le 2ᵉ affiche « Désolé, ce créneau vient d'être pris » |
| 6 | Saisir un téléphone faux (`01 02 03`) | « Ce numéro de téléphone ne semble pas valide » |
| 7 | Espace pro → **Boîte SMS** | Le SMS de confirmation, avec son lien cliquable |
| 8 | Cliquer le lien du SMS → *Je serai bien là*, puis *Annuler mon rendez-vous* | Présence confirmée, puis RDV annulé |
| 9 | **Agenda** → ouvrir le jour « complet » (indiqué après la génération) → cliquer un RDV de Yanis → *Annuler* | « Rendez-vous annulé » |
| 10 | **Boîte SMS** → filtre *Place libérée* → cliquer le lien → choisir un horaire | Le client en attente obtient la place |
| 11 | Ouvrir un RDV à venir → *Déplacer* : choisir un jour → *Voir les horaires libres* → cliquer une heure | « Rendez-vous déplacé », SMS de déplacement |
| 12 | **Fermetures & blocages** → bloquer Yanis demain de 12h à 14h | Le blocage apparaît en gris dans l'agenda ; ces horaires ne sont plus proposés |
| 13 | **Rappels** → *Forcer : rappels pour demain* (2 fois) | 1ʳᵉ fois : « X rappels envoyés » ; 2ᵉ fois : « Aucun nouveau rappel » (jamais de doublon) |
| 14 | **Tableau de bord** | RDV, remplissage, no-shows, chiffre d'affaires estimé, rappels envoyés |
| 15 | Sur le tableau de bord, un RDV passé « Confirmé » → *Venu* ou *Absent* | Les statistiques de no-show se mettent à jour |

Le scénario de démo conseillé pour un prospect (5 minutes) est dans **Outils démo**.

---

## Problèmes fréquents

| Message | Solution |
|---|---|
| `La variable d'environnement ... est manquante` | Vérifiez `.env.local`, enregistrez, relancez `npm run dev` |
| `Aucun commerce avec le slug "maison-camelia"` | Exécutez `supabase/02_salon_demo.sql` dans Supabase |
| `Erreur base de données ... fetch failed` | Mauvaise `SUPABASE_URL`, ou projet Supabase en pause |
| `Invalid API key` / `permission denied` | Mauvaise clé : prenez la clé **secrète** (pas la « publishable ») |
| `Port 3000 is in use` | Un autre `npm run dev` tourne déjà : fermez l'autre fenêtre PowerShell |
| `l'exécution de scripts est désactivée` | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |

---

## Mise en ligne gratuite sur Vercel

Le plan **Hobby** de Vercel est gratuit, mais réservé à un usage **personnel et non commercial** : parfait pour
montrer la démo, à remplacer par le plan Pro (20 $/mois) dès qu'un client paie.

**Prérequis :** l'étape 2 (base Supabase) est faite. Le site en ligne utilise la même base que votre PC.

1. Allez sur **vercel.com** → *Sign Up* → **Continue with GitHub** (compte gratuit, plan *Hobby*).
   Autorisez Vercel à accéder à GitHub.
2. Bouton **Add New…** → **Project**. Dans *Import Git Repository*, choisissez **rdv-demo** → **Import**.
   (Il n'apparaît pas ? Cliquez *Adjust GitHub App Permissions* et donnez l'accès au dépôt `rdv-demo`.)
3. Écran *Configure Project* : laissez *Framework Preset* sur **Next.js** et *Root Directory* sur `./`.
   Ouvrez **Environment Variables** et ajoutez ces 7 variables (*Key* à gauche, *Value* à droite) :

   | Key | Value |
   |---|---|
   | `SUPABASE_URL` | la même que dans votre `.env.local` |
   | `SUPABASE_SECRET_KEY` | la même que dans votre `.env.local` |
   | `BUSINESS_SLUG` | `maison-camelia` |
   | `PRO_PASSWORD` | **un vrai mot de passe** (le site est public !) |
   | `SESSION_SECRET` | une nouvelle phrase aléatoire (commande PowerShell de l'étape 4) |
   | `CRON_SECRET` | une autre phrase aléatoire (même commande) |
   | `SMS_MODE` | `simulation` |

   Astuce : vous pouvez coller tout le contenu de `.env.local` d'un coup dans le premier champ *Key*.
   **Supprimez alors la ligne `APP_URL`** : en ligne, l'adresse est détectée automatiquement (sinon les liens des
   SMS pointeraient vers `localhost`).
4. Cliquez **Deploy**. Après 1 à 2 minutes : *Congratulations!* → **Continue to Dashboard**.
   L'adresse du site s'affiche sous *Domains* (par exemple `rdv-demo-xxxx.vercel.app`).
5. Testez : ouvrez cette adresse, puis `/pro` → **Outils démo** → **Générer les données de démo**.

**Bon à savoir**

- Chaque `git push` sur la branche `main` remet le site à jour automatiquement.
- Les rappels partent seuls chaque jour (onglet **Settings → Cron Jobs** du projet Vercel) : vers 18 h–19 h pour la
  veille et 7 h–8 h pour le jour même, heure de Paris (sur le plan gratuit, l'heure exacte peut varier dans l'heure).
  Ces passages quotidiens sollicitent aussi la base, ce qui devrait éviter la mise en pause du projet Supabase gratuit.
- Une variable modifiée dans Vercel ne s'applique qu'au déploiement suivant : onglet **Deployments** → **⋯** → **Redeploy**.
- Pour retirer la démo d'Internet : **Settings → General → Delete Project**.

| Problème en ligne | Solution |
|---|---|
| Page « Application error » | Onglet **Logs** du projet Vercel : le message indique la variable manquante ou la clé Supabase incorrecte |
| Les liens des SMS pointent vers `localhost` | Supprimez la variable `APP_URL` dans Vercel, puis *Redeploy* |
| Déploiement refusé à cause des « Cron Jobs » | Supprimez le fichier `vercel.json`, faites un `git push` : le site marche, seuls les rappels automatiques sont désactivés (les boutons de la page Rappels restent disponibles) |

---

## Adapter à un vrai commerce

- **Nom, adresse, prestations, prix, horaires, employés, fermetures** : copiez `supabase/02_salon_demo.sql`,
  modifiez les valeurs, changez `v_slug`, exécutez-le dans Supabase, puis mettez le même slug dans `BUSINESS_SLUG`.
- **Textes des SMS** : `src/lib/sms-templates.ts`.
- **Couleurs** : `src/app/globals.css` (variables `--color-brand-...`).
- **Règles** (pas de 15 min, délai de 2 h, 30 jours, heures des rappels) : colonnes de la table `businesses`.

