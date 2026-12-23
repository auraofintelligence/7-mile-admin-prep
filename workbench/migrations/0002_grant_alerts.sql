-- Weekly grants watch: each person can add an email address for the weekly digest and switch it on or off.
-- The address is only seen by its owner; the Webmaster sees whether alerts are on, not the address.
ALTER TABLE accounts ADD COLUMN alert_email TEXT;
ALTER TABLE accounts ADD COLUMN alerts_on INTEGER NOT NULL DEFAULT 0;
-- Hash of the one-click unsubscribe token in each email.
ALTER TABLE accounts ADD COLUMN unsub_digest TEXT;
