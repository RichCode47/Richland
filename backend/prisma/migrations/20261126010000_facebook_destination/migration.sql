-- User-supplied Facebook destination. Preserve all other contact settings.
INSERT INTO "SocialMediaSettings" ("id", "facebookPageUrl", "facebookPageVerified", "updatedAt")
VALUES ('public', 'https://www.facebook.com/kings-and-priests-school-of-ministry-104985781959791', true, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO UPDATE SET
  "facebookPageUrl" = EXCLUDED."facebookPageUrl",
  "facebookPageVerified" = true,
  "updatedAt" = CURRENT_TIMESTAMP;
