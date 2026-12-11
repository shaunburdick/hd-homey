CREATE TABLE `playlist_keys` (
	`user_id` text PRIMARY KEY NOT NULL,
	`key_digest` text NOT NULL,
	`encrypted_key` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `playlist_keys_key_digest_unique` ON `playlist_keys` (`key_digest`);