// The neutral migrations, in order. The first is the baseline (the schema SQLite's hand-written migrations 0001…0009
// built); each later one is a list of neutral steps (../migrate.ts), generated into migrations/sqlite/ and
// migrations/postgres/ by `pnpm --filter @bongsu/schema generate`. Add one per schema change; never edit a released one.
import type { Migration } from "../migrate";
import { baseline } from "./0009_baseline";
import { steps as approvalAccount } from "./0010_approval_account";
import { steps as postMetrics } from "./0011_post_metrics";
import { steps as postMetricsFollowers } from "./0012_post_metrics_followers";
import { steps as accountMetrics } from "./0013_account_metrics";
import { steps as dropOldStats } from "./0014_drop_labels_manual_stats";
import { steps as dropReports } from "./0015_drop_reports";
import { steps as workspaceNotify } from "./0016_workspace_notify";
import { steps as mediaStore } from "./0017_media_store";
import { steps as people } from "./0018_people";
import { steps as oauthStateWorkspace } from "./0019_oauth_state_workspace";
import { steps as oauthStateBrowser } from "./0020_oauth_state_browser";
import { steps as notifyPrefs } from "./0021_notify_prefs";
import { steps as workspaceMedia } from "./0022_workspace_media";
import { steps as iconNames } from "./0023_icon_names";
import { steps as youtubeTexts } from "./0024_youtube_texts";
import { steps as approvalTrial } from "./0025_approval_trial";
import { steps as oauthStateSettings } from "./0026_oauth_state_settings";
import { steps as inviteLink } from "./0027_invite_link";
import { steps as auditNoEmails } from "./0028_audit_no_emails";
import { steps as alertMail } from "./0029_alert_mail";
import { steps as userTheme } from "./0030_user_theme";
import { steps as userDeleted } from "./0031_user_deleted";
import { steps as approvalWorkspace } from "./0032_approval_workspace";
import { steps as workspaceKeyIndexes } from "./0033_workspace_key_indexes";
import { steps as workspaceKeys } from "./0034_workspace_keys";
import { steps as approvalOptions } from "./0035_approval_options";
import { steps as snippets } from "./0037_snippets";
import { steps as shareLinks } from "./0038_share_links";
import { steps as repeats } from "./0039_repeats";

export const MIGRATIONS: Migration[] = [
  {
    name: "0009_baseline",
    baseline,
    // the rows SQLite's 0002_accounts inserts: the default workspace and its first user
    seed: [
      "INSERT INTO workspaces (id, name, created_at) VALUES ('default', 'Default', 0);",
      "INSERT INTO workspace_settings (workspace_id, timezone, digest_hour, locale, updated_at) VALUES ('default', 'UTC', 8, 'en', 0);",
      "INSERT INTO users (id, email, name, created_at) VALUES ('owner', NULL, 'Owner', 0);",
      "INSERT INTO memberships (workspace_id, user_id, role, created_at) VALUES ('default', 'owner', 'owner', 0);",
    ],
  },
  { name: "0010_approval_account", steps: approvalAccount },
  { name: "0011_post_metrics", steps: postMetrics },
  { name: "0012_post_metrics_followers", steps: postMetricsFollowers },
  { name: "0013_account_metrics", steps: accountMetrics },
  { name: "0014_drop_labels_manual_stats", steps: dropOldStats },
  { name: "0015_drop_reports", steps: dropReports },
  { name: "0016_workspace_notify", steps: workspaceNotify },
  { name: "0017_media_store", steps: mediaStore },
  { name: "0018_people", steps: people },
  { name: "0019_oauth_state_workspace", steps: oauthStateWorkspace },
  { name: "0020_oauth_state_browser", steps: oauthStateBrowser },
  { name: "0021_notify_prefs", steps: notifyPrefs },
  { name: "0022_workspace_media", steps: workspaceMedia },
  { name: "0023_icon_names", steps: iconNames },
  { name: "0024_youtube_texts", steps: youtubeTexts },
  { name: "0025_approval_trial", steps: approvalTrial },
  { name: "0026_oauth_state_settings", steps: oauthStateSettings },
  { name: "0027_invite_link", steps: inviteLink },
  { name: "0028_audit_no_emails", steps: auditNoEmails },
  { name: "0029_alert_mail", steps: alertMail },
  { name: "0030_user_theme", steps: userTheme },
  { name: "0031_user_deleted", steps: userDeleted },
  { name: "0032_approval_workspace", steps: approvalWorkspace },
  { name: "0033_workspace_key_indexes", steps: workspaceKeyIndexes },
  { name: "0034_workspace_keys", steps: workspaceKeys },
  { name: "0035_approval_options", steps: approvalOptions },
  { name: "0037_snippets", steps: snippets },
  { name: "0038_share_links", steps: shareLinks },
  { name: "0039_repeats", steps: repeats },
];
