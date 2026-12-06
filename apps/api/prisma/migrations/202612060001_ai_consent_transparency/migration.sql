ALTER TABLE "User"
  ADD COLUMN "privacyConsent" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "aiContentConsent" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "consentVersion" VARCHAR(30);

UPDATE "MissionVersion" SET "source" = 'ai' WHERE "source" = 'gemini';
