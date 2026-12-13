# Security Specification — DEADLINE: Outpost Zero

## 1. Data Invariants
1. **Owner-Isolated Profiles (`/players/{uid}`)**: A player profile document may only be read, created, or updated by its verified owner (`request.auth.uid == uid` and `email_verified == true`). `uid` and `createdAt` are immutable after creation.
2. **Verified Public Leaderboard (`/leaderboard/{entryId}`)**: Publicly readable for global rankings (contains zero PII: no email, phone, or IP). Writes require `email_verified == true`, `uid == request.auth.uid`, valid `entryId == uid + '_' + mode`, and updates must only increase or preserve `score` (`incoming().score >= existing().score`).
3. **Co-op Lobbies (`/lobbies/{lobbyId}`)**: Only authenticated verified users may create or list active lobbies. Only the `hostUid` may update lobby status/settings or delete the lobby, except verified members joining/leaving may update `playerCount` within `[1, maxPlayers]` while `status != 'finished'`. Terminal state `'finished'` locks further updates.
4. **Master Gate on Lobby Members (`/lobbies/{lobbyId}/members/{memberUid}`)**: Member records cannot exist without an existing parent lobby in `/lobbies/{lobbyId}` whose `status == 'waiting'`. A user may only create/update their own member record (`memberUid == request.auth.uid`), while either the member or the lobby host may remove a member.
5. **Bounded Types & Strict Timestamps**: All strings have explicit `.size()` upper bounds, all IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128`), and `createdAt`/`updatedAt` must equal `request.time`.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. **Identity Spoofing on Profile**: User A attempts `create` on `/players/userB` with `uid: "userB"`. Expected: `PERMISSION_DENIED`.
2. **Shadow Field Injection on Profile**: User A creates `/players/userA` with extra field `isAdmin: true`. Expected: `PERMISSION_DENIED` (`keys().hasOnly(...)` fails).
3. **Unverified Email Write**: User with `email_verified: false` attempts to write `/leaderboard/userA_solo`. Expected: `PERMISSION_DENIED`.
4. **Score Downgrade / Tamper**: User attempts to update `/leaderboard/userA_solo` changing `uid` or `mode`. Expected: `PERMISSION_DENIED`.
5. **PII / Profile Cross-Read**: User B attempts `get` on `/players/userA`. Expected: `PERMISSION_DENIED`.
6. **Oversized DisplayName DoS**: User submits `displayName` of 500 characters to `/leaderboard/userA_solo`. Expected: `PERMISSION_DENIED`.
7. **Invalid Path ID Injection**: User targets `/lobbies/bad$id!@#`. Expected: `PERMISSION_DENIED` (`isValidId` rejects).
8. **Fake Timestamp Injection**: User submits `createdAt` in the past instead of `serverTimestamp()` (`request.time`). Expected: `PERMISSION_DENIED`.
9. **Terminal Lobby Mutation**: Host attempts to update a lobby whose `status == 'finished'`. Expected: `PERMISSION_DENIED`.
10. **Non-Host Status Override**: Non-host member attempts to change lobby `status` from `'waiting'` to `'in_game'`. Expected: `PERMISSION_DENIED`.
11. **Orphaned Lobby Member**: User attempts to create `/lobbies/nonexistent/members/userA`. Expected: `PERMISSION_DENIED` (Master Gate `exists()` fails).
12. **Impersonated Lobby Member**: User A attempts to create `/lobbies/lobby1/members/userB`. Expected: `PERMISSION_DENIED`.
