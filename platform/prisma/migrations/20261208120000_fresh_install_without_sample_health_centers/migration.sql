-- 20261019020000_health_centers seeded the first hospital's own list of health centers. A new installation for
-- another hospital must start with an empty list, so remove those seeded rows, but only on a database that has no
-- accounts yet: migrations run before the installer creates the first admin, and an installation in use keeps its list.
DELETE FROM `health_centers`
WHERE `id` IN ('01HC0000000000000000000001', '01HC0000000000000000000002', '01HC0000000000000000000003',
               '01HC0000000000000000000004', '01HC0000000000000000000005', '01HC0000000000000000000006',
               '01HC0000000000000000000007', '01HC0000000000000000000008', '01HC0000000000000000000009',
               '01HC0000000000000000000010', '01HC0000000000000000000011')
  AND NOT EXISTS (SELECT 1 FROM `users`);
