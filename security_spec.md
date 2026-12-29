# Spécification de Sécurité Firestore — Verbe SaaS

## 1. Invariants de données
- Chaque document `users/{userId}` est strictement isolé au propriétaire authentifié (`request.auth.uid == userId`) et vérifié (`email_verified == true`).
- Les informations personnelles sensibles (`email`) sont isolées dans `users/{userId}/private/account`, accessibles uniquement en lecture/écriture par le propriétaire.
- Chaque conversation (`users/{userId}/conversations/{conversationId}`) exige l'existence du profil parent `users/{userId}` (Master Gate) et `ownerId == request.auth.uid`.
- Chaque message (`users/{userId}/conversations/{conversationId}/messages/{messageId}`) exige l'existence de la conversation parente et `ownerId == request.auth.uid`, `conversationId == conversationId` du chemin.
- Les champs immuables (`uid`, `ownerId`, `conversationId`, `createdAt`) ne peuvent jamais être modifiés lors d'une mise à jour.
- Les champs d'horodatage (`createdAt`, `updatedAt`) sont strictement validés via `request.time`.
- Toutes les listes (`attachmentNames`, `citationTitles`, `citationUrls`) ont une borne stricte (`.size() <= 5` ou `<= 12`) et le type du premier élément est vérifié.
- Toutes les requêtes `list` valident `resource.data.ownerId == request.auth.uid`.

## 2. Les 12 charges malveillantes (« Dirty Dozen »)
1. **Usurpation de profil**: Créer `/users/victim` avec `uid: "attacker"`. → Rejeté par `userId == request.auth.uid` et `data.uid == request.auth.uid`.
2. **Fuite PII inter-utilisateurs**: Lire `/users/victim/private/account` en tant qu'`attacker`. → Rejeté par `isOwner(userId)`.
3. **E-mail falsifié**: Écrire `/users/me/private/account` avec `email: "admin@other.com"` différent de `request.auth.token.email`. → Rejeté par vérification du token.
4. **Compte non vérifié**: Écrire une conversation avec `email_verified: false`. → Rejeté par `isVerifiedUser()`.
5. **Champ fantôme (Shadow Update)**: Ajouter `{ isAdmin: true }` lors de la mise à jour du profil. → Rejeté par `affectedKeys().hasOnly(...)` et `hasOnly(...)`.
6. **Injection d'ID toxique**: Créer une conversation avec un ID de 200 caractères contenant `$%#`. → Rejeté par `isValidId()`.
7. **Orphelinat de message**: Créer un message sous une conversation inexistante. → Rejeté par `exists()` sur la conversation parente (Master Gate).
8. **Changement de propriétaire**: Mettre à jour une conversation avec `ownerId: "victim"`. → Rejeté par l'immuabilité d'`ownerId`.
9. **Falsification temporelle**: Créer un message avec `createdAt` antérieur à `request.time`. → Rejeté par `createdAt == request.time`.
10. **Débordement de taille (Denial of Wallet)**: Créer un message avec `content` de 100 000 caractères. → Rejeté par `data.content.size() <= 60000`.
11. **Débordement de tableau**: Créer un message avec 200 `attachmentNames`. → Rejeté par `data.attachmentNames.size() <= 5`.
12. **Énumération de liste globale**: Exécuter `list` sur les conversations d'un autre utilisateur sans filtre propriétaire. → Rejeté par `isOwner(userId) && resource.data.ownerId == request.auth.uid`.
