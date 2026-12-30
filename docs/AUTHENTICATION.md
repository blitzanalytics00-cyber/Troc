# TROC — authentification et sessions

**Référence du code :** branche `main`, version du paquet `3.172.0`.  
**Modules principaux :** `src/security/credentials.js`, `src/security/auth-service.js`, `src/security/login-rate-limiter.js`, `src/repositories/postgres-auth-repository.js` et `src/http/app.js`.

## Vue d'ensemble

TROC utilise des **sessions opaques stockées côté serveur**, et non des JWT. Le navigateur reçoit le jeton dans un cookie sécurisé ; le client mobile natif reçoit le même type de jeton dans la réponse JSON et doit le présenter ensuite dans l'en-tête `Authorization: Bearer`.

Le serveur conserve uniquement le condensat SHA-256 du jeton. À chaque requête protégée, il recalcule ce condensat et recherche une session active, non révoquée et non expirée en base.

## 1. Création du compte et protection du mot de passe

Route : `POST /api/v1/auth/register`.

1. `auth-service.js` normalise l'adresse e-mail (espaces retirés, minuscules) et la valide.
2. Le mot de passe doit contenir 12 à 128 caractères, au moins une minuscule, une majuscule et un chiffre.
3. `credentials.js` génère un sel aléatoire de 16 octets et dérive une clé de 64 octets avec scrypt (`N=16384, r=8, p=1`).
4. Le dépôt enregistre l'e-mail et le résultat scrypt dans `users.password_hash`. Le mot de passe en clair n'est pas stocké.
5. La réponse publique contient l'identifiant, l'e-mail et l'état du compte, jamais le hachage.

La création du compte ne connecte pas automatiquement l'utilisateur : une requête de connexion distincte est nécessaire.

## 2. Connexion et émission du jeton

Le serveur expose deux routes pour deux types de clients :

- **Web :** `POST /api/v1/auth/login`. Après validation, le serveur place le jeton dans le cookie `troc_session` avec `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800`. Le jeton n'est pas renvoyé dans le corps JSON.
- **Mobile / client natif :** `POST /api/v1/auth/token`. Le corps JSON de succès contient `token`, `expiresAt` et `user`. Le client doit conserver le jeton de façon sécurisée sur l'appareil et l'envoyer comme `Authorization: Bearer <token>`.

Dans les deux cas, `auth-service.js` :
1. vérifie le mot de passe et que le compte est `ACTIVE) ;
2. génère 32 octets aléatoires encodés en base64url ;
3. calcule le SHA-256 du jeton ;
4. enregistre uniquement ce condensat, l'utilisateur et l'expiration dans `user_sessions` ;
5. fixe une durée de session de sept jours.

Les comptes inconnus, suspendus ou avec un mauvais mot de passe reçoivent la même erreur publique `INVALID_CREDENTIALS`, afin de ne pas révéler l'existence d'un compte.

## 3. Vérification d'une requête authentifiée

Dans `src/http/app.js`, les routes protégées lisent d'abord le jeton Bearer ; à défaut, elles lisent le cookie `troc_session`. Elles appellent ensuite `authService.authenticate(token)`.

Le service :
- rejette un jeton absent ou mal formé ;
- calcule son SHA-256 ;
- demande au dépôt une session dont le condensat correspond, qui n'est pas révoquée et dont l'expiration est future ;
- vérifie aussi que le compte est toujours `ACTIVE) ;
- retourne l'identité publique et le rôle issu du compte.

L'identité de l'acteur des opérations métier provient donc de la session vérifiée, et non d'un `userId` ou `actorId` librement fourni par le client.

## 4. Stockage PostgreSQL

`src/repositories/postgres-auth-repository.js` utilise des requêtes paramétrées sur les tables `users` et `user_sessions`.

Les opérations principales sont :
- création et recherche de compte ;
- création de session à partir du condensat ;
- recherche de session active ;
- révocation d'une session ;
- inventaire des sessions actives d'un utilisateur ;
- révocation d'un appareil par couple propriétaire/session ;
- révocation de toutes les sessions d'un compte.

La consultation et la révocation d'une session d'appareil sont limitées au propriétaire. Les réponses d'inventaire ne contiennent que l'identifiant de session, la date de création et la date d'expiration, pas le jeton, l'adresse IP ni le user-agent.

## 5. Déconnexion, appareils et changement de mot de passe

| Route | Effet |
|---|---|
| `POST /api/v1/auth/logout` | Révoque la session présentée et efface le cookie navigateur. |
| `POST /api/v1/auth/logout-all` | Révoque toutes les sessions du compte et efface le cookie courant. |
| `GET /api/v1/auth/sessions` | Liste les métadonnées des sessions actives du compte. |
| `DELETE /api/v1/auth/sessions/:id` | Révoque une session appartenant au compte authentifié. |
| `POST /api/v1/auth/change-password` | Vérifie le mot de passe actuel, applique la politique de mot de passe, change le hachage et révoque toutes les sessions. |

Le changement de mot de passe utilise une mise à jour conditionnelle du hachage précédent afin d'éviter que deux changements concurrents se remplacent silencieusement.

## 6. Limitation des tentatives et protection CSRF

- Connexion : limiteur en mémoire, par combinaison de l'e-mail normalisé et de l'adresse réseau vue par le serveur ; seuil par défaut de 8 échecs sur 15 minutes ; réponse HTTP 429 et en-tête `Retry-After`.
- Changement de mot de passe : limiteur par source (5 tentatives par défaut) et limiteur global par compte (10 par défaut).
- Pour une requête modifiant l'état authentifiée par cookie, `app.js` vérifie l'origine et les métadonnées de navigation ; une origine absente ou non conforme est rejetée avec `403 CSRF_ORIGIN_REJECTED`.
- Les requêtes Bearer des clients natifs ne reposent pas sur le cookie navigateur et ne sont pas soumises à ce contrôle CSRF fondé sur l'origine.

## 7. Limites et travaux avant production

Les protections de base sont implémentées, mais elles ne suffisent pas à déclarer l'authentification prête pour la production :

1. Le limiteur de tentatives est propre au processus. Un déploiement multi-instance doit le remplacer par un mécanisme partagé, atomique et surveillé.
2. Le code documenté ici ne fournit pas encore de parcours de vérification d'e-mail/téléphone, de récupération de compte ni d'authentification multifacteur.
3. Le client mobile doit démontrer le stockage sécurisé du jeton sur appareil, son retrait à la déconnexion et son comportement à l'expiration.
4. TLS doit être fourni et vérifié sur l'URL HTTPS publique de l'API ; aucun domaine permanent de production n'est déclaré validé dans cet état du projet.
5. Les tests de contrats et tests avec dépôt mémoire ne remplacent pas les tests d'intégration sur un PostgreSQL réel, ni un audit de sécurité indépendant.

**Important :** ne pas lancer de migration sur la base Neon de production dans le cadre de cette documentation. Les migrations et validations PostgreSQL doivent d'abord être exécutées sur la branche/base de test dédiée.

## Tests de référence

- `tests/auth-security.test.mjs`
- `tests/http-auth-integration.test.mjs`
- `tests/postgres-auth-repository-contract.test.mjs`

Ces tests couvrent notamment le hachage, le cycle de session, les erreurs de connexion non révélatrices, la limitation des tentatives, la révocation, le changement de mot de passe et les contrôles CSRF.
