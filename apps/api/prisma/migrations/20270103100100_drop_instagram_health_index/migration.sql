-- Nothing reads the Instagram accounts by their last health check any more
-- (no routine looks at them on a clock): its index goes.
-- DropIndex
DROP INDEX "device_instagram_health_checked_at_idx";
