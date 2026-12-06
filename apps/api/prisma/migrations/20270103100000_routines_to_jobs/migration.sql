-- The background routines became jobs (pg-boss, its own schema): the
-- alerts, the lease of the profile refresh and the turn of the e-mail
-- accounts go, with the index the health loop of the official numbers read.
/*
  Warnings:

  - You are about to drop the column `profile_claimed_at` on the `device` table. All the data in the column will be lost.
  - You are about to drop the `alert` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "alert" DROP CONSTRAINT "alert_device_id_fkey";

-- DropIndex
DROP INDEX "device_whatsapp_official_health_checked_at_idx";

-- AlterTable
ALTER TABLE "device" DROP COLUMN "profile_claimed_at";

-- DropTable
DROP TABLE "alert";

-- AlterTable
ALTER TABLE "millionsend_connector_auth" DROP COLUMN "last_served_at";
