-- One bounded photo per device when object storage is not configured.
CREATE TABLE "device_avatar" (
  "device_id" TEXT NOT NULL PRIMARY KEY,
  "key" TEXT NOT NULL,
  "mime_type" TEXT NOT NULL CHECK ("mime_type" IN ('image/jpeg', 'image/png', 'image/webp')),
  "data" BYTEA NOT NULL CHECK (octet_length("data") BETWEEN 1 AND 5242880),
  CONSTRAINT "device_avatar_device_id_fkey" FOREIGN KEY ("device_id")
    REFERENCES "device"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
