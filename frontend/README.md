# AgriVibe Next.js frontend

Frontend AgriVibe en Next.js App Router, React, TypeScript et Tailwind CSS. L’interface reprend le style du frontend Gradio existant : barre latérale, chat centré, suggestions, bulles de messages, indicateur de chargement et détails repliables des agents. La barre latérale permet également de consulter, modifier et oublier le champ mémorisé.

## Démarrer

```bash
npm install
npm run dev
```

Ouvrir <http://localhost:3000>. La page affiche les deux comptes définis côté serveur dans `../.env` : choisissez un nom et saisissez le mot de passe de ce compte. Le nom et l’identifiant sont renvoyés par une route publique qui ne révèle ni l’adresse e-mail ni le mot de passe. Le proxy refuse les demandes de chat sans session valide et transmet au backend l’identifiant associé au compte connecté.

```dotenv
AGRIVIBE_API=http://127.0.0.1:8000
AUTH_SESSION_SECRET=une-cle-aleatoire-d-au-moins-32-caracteres
AUTH_USER_1_ID=farmer-001
AUTH_USER_1_NAME=Nimal Perera
AUTH_USER_1_EMAIL=nimal.perera@example.test
AUTH_USER_1_PASSWORD=mot-de-passe-long-et-aleatoire
AUTH_USER_2_ID=farmer-002
AUTH_USER_2_NAME=Amara Silva
AUTH_USER_2_EMAIL=amara.silva@example.test
AUTH_USER_2_PASSWORD=un-autre-mot-de-passe-aleatoire
```

Les identifiants, la clé de session et le secret interne Next.js/Express ne doivent jamais utiliser le préfixe `NEXT_PUBLIC_`. La session est signée, stockée dans un cookie `HttpOnly`, et expire après huit heures. En production, le cookie est également marqué `Secure`. Le proxy signe aussi chaque requête personnelle envoyée à Express avec `AGRIVIBE_INTERNAL_API_SECRET`.

## Structure

- `src/app/page.tsx` : interface de chat et état client.
- `src/app/api/auth/` : connexion, session et déconnexion.
- `src/app/api/memory/route.ts` : proxy de gestion de la mémoire vers Express, avec l’identité de la session côté serveur.
- `src/lib/auth.ts` : validation des comptes du `.env` et gestion du cookie de session.
- `src/app/globals.css` : palette neutre, prise en charge du thème système et petites règles Tailwind/CSS.
- `src/app/api/chat/route.ts` : proxy serveur vers le backend Express.
- `public/agrivibe.svg` : avatar repris du frontend Gradio.

Le backend Express renvoie les réponses `/chat`, constats et outils appelés. L’historique sidebar, le feedback et les endpoints `/threads` ne sont pas encore connectés dans cette première version Next.js.
