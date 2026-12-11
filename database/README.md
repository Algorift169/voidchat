# VoidChat Database

## Execution order
Run each file in the Supabase SQL Editor in this order:

1. `01_schema.sql`
2. `02_constraints_indexes.sql`
3. `04_database_functions.sql`
4. `06_views.sql`
5. `03_rls_policies.sql`
6. `05_triggers.sql`
7. `07_realtime.sql`
8. `08_seed_data.sql`
9. `09_security_hardening.sql`
10. `10_profile_settings.sql`
11. `11_profile_storage_policies.sql`
12. `migrations/09_rooms_schema.sql`
13. `migrations/10_room_constraints.sql`
14. `migrations/11_room_rls.sql`
15. `migrations/12_room_realtime.sql`
16. `migrations/13_universal_chat_cleanup.sql`
17. `migrations/14_room_functions.sql`
18. `migrations/15_room_local_chat.sql`
19. `migrations/16_fix_room_rls_recursion.sql`
20. `migrations/19_room_permission_fix.sql`
21. `migrations/20_room_lifecycle_rpc_permissions.sql`
22. `migrations/21_persistent_private_and_room_messages.sql`
23. `migrations/22_persistent_message_reactions.sql`
24. `migrations/23_message_replies.sql`

## Communication sections

- Universal Chat uses `chat_rooms` and `messages`. Cleanup is server-side and affects only the `Global Chat` room.
- Private Chat stores messages in `private_messages`; participants can read their messages, and only the sender can edit or unsend them. The `mark_private_conversation_read` RPC lets recipients mark incoming messages read. IndexedDB remains a local cache and preserves device-local deletions.
- Rooms use `rooms` and `room_members`. Room IDs are stored in `rooms.room_code`; joining uses a security-definer RPC that validates the Room ID before adding membership. Room messages persist in `room_messages` and are readable only by room members.
- Message reactions are stored in type-specific reaction tables with uniqueness constraints, parent-message authorization, and Realtime publication. Apply migration 22 before deploying clients that use reactions.
- Message replies store a same-chat parent ID in each message table. Apply migration 23 before deploying clients that use replies.

## Universal Chat scheduled cleanup

Deploy `supabase/functions/universal-chat-cleanup/index.ts`, then create a Supabase scheduled function or Dashboard Cron job that invokes it every three days. The function deletes Universal Chat rows earlier than UTC start-of-day minus two days. It does not delete room or private messages.

The SQL files are deliberately separate from JavaScript. Run them once against the target Supabase project. Migration 21 must be applied before deploying a client build that uses persistent private and room messages. Realtime publication setup checks whether each table is already published before adding it.

## File responsibilities
- Schema: core tables and foreign keys.
- Constraints/indexes: validation, uniqueness, performance indexes.
- RLS: authenticated ownership and moderator policy enforcement.
- Functions: timestamp automation, moderator authorization, and owned message insertion.
- Triggers: protects profile identity and privilege fields.
- Views: chat history, user activity, and moderation statistics with `security_invoker`.
- Realtime: safe publication setup.
- Migration 21: persistent private and room messages, participant/member RLS, read receipts, and Realtime publication.
- Migration 22: persistent reactions for Universal Chat, private messages, and rooms, with parent access policies.
- Migration 23: persisted replies across Universal Chat, private conversations, and rooms, with same-chat target validation.
- Seed: Global Chat room only.

## Authentication files
Registration and login are implemented in Edge Functions because public Supabase password auth uses email or phone. Each account receives an internal synthetic email (`normalized@voidchat.local`) that is never exposed in the interface. Supabase Auth owns password hashing and sessions.

Password recovery is not implemented because no real email address is collected.

## Academic demonstrations
Execute files in `queries/` one at a time in the SQL Editor:
- `01_authentication.sql`: profile lookup and normalized username design.
- `02_message_operations.sql`: SELECT, INSERT, UPDATE, DELETE patterns.
- `03_joins.sql`: INNER JOIN and LEFT JOIN.
- `04_aggregation.sql`: COUNT, GROUP BY, HAVING, UTC grouping.
- `05_subqueries.sql`: scalar and set subqueries.
- `06_moderation.sql`: report joins and pending review data.
- `07_analytics.sql`: totals, ranking, views, transaction rollback.

The `$1` placeholders in the transaction example must be replaced with real UUID values in an authenticated SQL session. SQL that is commented is a demonstration pattern rather than an automatically safe insert/update/delete run.

## Security verification
Enable RLS and test with at least two authenticated accounts. Verify that one account cannot insert a message with another account's `sender_id`, cannot update account status or role, cannot read another user's private reports, and cannot update report status unless granted moderator/admin role through server-side SQL.
