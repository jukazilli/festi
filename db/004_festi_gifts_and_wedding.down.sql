-- Rollback Migration 004: Remove lista de presentes e planejador de casamento
DROP FUNCTION IF EXISTS cancel_public_gift_reservation(text, text);
DROP FUNCTION IF EXISTS reserve_public_gift_item(text, uuid, text, integer, text);
DROP FUNCTION IF EXISTS resolve_public_gift_list(text);

DROP TABLE IF EXISTS festi_wedding_plans;
DROP TABLE IF EXISTS festi_gift_reservations;
DROP TABLE IF EXISTS festi_gift_items;
DROP TABLE IF EXISTS festi_gift_lists;
