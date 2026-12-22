CREATE TABLE `project_releases` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`project_id` text NOT NULL,
	`environment` text DEFAULT 'staging' NOT NULL,
	`release_stage` text DEFAULT 'ready_for_review' NOT NULL,
	`version` text NOT NULL,
	`deployment_id` text NOT NULL,
	`commit_sha` text,
	`branch` text,
	`status` text DEFAULT 'building' NOT NULL,
	`preview_url` text,
	`summary` text NOT NULL,
	`entries_json` text NOT NULL,
	`testing_instructions` text,
	`linked_request_ids` text,
	`needs_enrichment` integer DEFAULT false NOT NULL,
	`is_rollback` integer DEFAULT false NOT NULL,
	`rolled_back_from_release_id` text,
	`timezone` text DEFAULT 'UTC' NOT NULL,
	`published_at` integer,
	`deployed_at` integer NOT NULL,
	`expires_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `release_proj_env_deploy_idx` ON `project_releases` (`project_id`,`environment`,`deployment_id`);--> statement-breakpoint
CREATE INDEX `release_project_pub_idx` ON `project_releases` (`project_id`,`published_at`);--> statement-breakpoint
CREATE INDEX `release_org_idx` ON `project_releases` (`organisation_id`);--> statement-breakpoint
CREATE TABLE `project_staging_configs` (
	`project_id` text PRIMARY KEY NOT NULL,
	`enabled` integer DEFAULT false NOT NULL,
	`provider` text DEFAULT 'custom' NOT NULL,
	`repository_id` text,
	`project_subdir` text,
	`shared_deps` text,
	`branch_rule` text DEFAULT 'staging' NOT NULL,
	`environment` text DEFAULT 'staging' NOT NULL,
	`hosting_project_id` text,
	`allowed_origin` text,
	`embed_mode` text DEFAULT 'iframe' NOT NULL,
	`webhook_secret` text,
	`active_release_id` text,
	`last_event_at` integer,
	`last_error` text,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `staging_provider_proj_idx` ON `project_staging_configs` (`provider`,`hosting_project_id`);--> statement-breakpoint
CREATE INDEX `staging_provider_repo_idx` ON `project_staging_configs` (`provider`,`repository_id`);--> statement-breakpoint
CREATE TABLE `release_notifications_sent` (
	`release_id` text NOT NULL,
	`user_id` text NOT NULL,
	`notification_id` text,
	`sent_at` integer NOT NULL,
	PRIMARY KEY(`release_id`, `user_id`),
	FOREIGN KEY (`release_id`) REFERENCES `project_releases`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `release_reads` (
	`release_id` text NOT NULL,
	`user_id` text NOT NULL,
	`read_at` integer NOT NULL,
	PRIMARY KEY(`release_id`, `user_id`),
	FOREIGN KEY (`release_id`) REFERENCES `project_releases`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `release_reads_user_idx` ON `release_reads` (`user_id`);--> statement-breakpoint
ALTER TABLE `approvals` ADD `release_id` text;--> statement-breakpoint
CREATE INDEX `approval_release_idx` ON `approvals` (`release_id`);--> statement-breakpoint
ALTER TABLE `requests` ADD `release_id` text;--> statement-breakpoint
ALTER TABLE `requests` ADD `fixed_in_release_id` text;--> statement-breakpoint
ALTER TABLE `requests` ADD `page_path` text;--> statement-breakpoint
ALTER TABLE `requests` ADD `steps_to_reproduce` text;--> statement-breakpoint
ALTER TABLE `requests` ADD `expected_result` text;--> statement-breakpoint
ALTER TABLE `requests` ADD `actual_result` text;--> statement-breakpoint
CREATE INDEX `request_release_idx` ON `requests` (`release_id`);