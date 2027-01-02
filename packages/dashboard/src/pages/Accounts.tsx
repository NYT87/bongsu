// Accounts: a card per profile or channel, with what it publishes, its connection and its platform's own settings.

import { isYtCategory, YT_CATEGORIES, YT_CATEGORY_NAMES } from "@bongsu/web/yt-categories";
import { type ComponentType, useEffect, useState } from "react";
import { api, withFreshCheck } from "../api";
import { GuideLink } from "../docs";
import { Card, Field, Loading, Page, Pill, useConfirm, useLoad, useToast } from "../ui";
import { errorText, type Props } from "./common";

// ---- Accounts

interface Account {
  id: string;
  platform: string;
  handle: string;
  name: string;
  status: string;
  connection: { id: string; provider: string; label: string | null; status: string } | null;
  trialReels: { eligible: boolean; on: boolean } | null;
  captionRules: (LintRules & { defaults: LintRules }) | null;
  youtube: { madeForKids: boolean | null; category: string | null } | null;
  followUp: FollowUp | null;
}

/** A follow-up rule (core's follow-ups.ts): proposes a draft when a post's stats cross the threshold. */
interface FollowUp {
  metric: string;
  threshold: number;
  withinHours: number;
  action: "repost" | "comment";
  to?: string;
  text?: string;
}

/** The caption check's rules (core's formats/caption-lint.ts): what the dashboard lets the owner tune per account. */
interface LintRules {
  hashtagMax: number;
  foldChars: number;
  languageChecks: boolean;
}

interface PlatformInfo {
  id: string;
  name: string;
  accountNoun: string;
  formats: { format: string; plural: string }[];
  features: { comments: boolean; commentOnExisting: boolean };
}

/** Saves a change to the account; false when it was refused (the card shows why). */
type Save = (change: Record<string, unknown>) => Promise<boolean>;

/** A text field saved when it's left; a refused value goes back to the saved one. Empty (null) means the default. */
function SavedField({
  label,
  help,
  saved,
  placeholder,
  save,
  ...input
}: {
  label: string;
  help: string;
  saved: string;
  placeholder: string;
  save: (v: string | null) => Promise<boolean>;
  type?: "number";
  min?: number;
  max?: number;
}) {
  const [draft, setDraft] = useState(saved);
  return (
    <Field label={label} help={help}>
      {(p) => (
        <input
          className="ds-control"
          {...p}
          {...input}
          inputMode="numeric"
          placeholder={placeholder}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={async () => {
            const v = draft.trim();
            if (v !== saved && !(await save(v || null))) setDraft(saved);
          }}
        />
      )}
    </Field>
  );
}

function Choice({
  label,
  hint,
  ...input
}: {
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="ds-choice">
      <input
        className="ds-choice__box"
        type="checkbox"
        checked={input.checked}
        disabled={input.disabled}
        onChange={(e) => input.onChange(e.target.checked)}
      />
      <span className="ds-choice__text">
        {label}
        <span className="ds-choice__hint">{hint}</span>
      </span>
    </label>
  );
}

/** Instagram: Trial Reels, and the caption check's rules. Each change saves its own field only (an emptied one as null,
 *  back to the platform's default), so two quick edits can't overwrite each other. */
function InstagramSettings({ account: a, save }: { account: Account; save: Save }) {
  const rules = a.captionRules;
  const number = (k: "hashtagMax" | "foldChars", label: string, help: string, min: number, max: number) =>
    rules && (
      <SavedField
        key={`${k}:${rules[k]}`}
        label={label}
        help={help}
        type="number"
        min={min}
        max={max}
        placeholder={String(rules.defaults[k])}
        saved={rules[k] === rules.defaults[k] ? "" : String(rules[k])}
        save={(v) => save({ captionRules: { [k]: v === null ? null : Number(v) } })}
      />
    );
  return (
    <>
      {a.trialReels && (
        <section>
          <h3>Reels</h3>
          <Choice
            label="Trial Reels by default"
            hint={
              a.trialReels.eligible
                ? "Reels are shown to non-followers first. Each one can still change it."
                : "Instagram asks for 200 followers, which the last check didn't find here. You can turn this on anyway, but Instagram may refuse the Trial Reels."
            }
            checked={a.trialReels.on}
            onChange={(trialReels) => save({ trialReels })}
          />
        </section>
      )}
      {rules && (
        <section>
          <h3>Caption checks</h3>
          <div className="account-fields">
            {number("hashtagMax", "Hashtags max", `Leave empty for ${rules.defaults.hashtagMax}.`, 0, 30)}
            {number("foldChars", "First line chars", `Leave empty for ${rules.defaults.foldChars}.`, 50, 500)}
          </div>
          <Choice
            label="Language checks"
            hint="CONCRETE HOOK and ONE ASK. Turn them off if they don't suit this account's captions."
            checked={rules.languageChecks}
            onChange={(languageChecks) => save({ captionRules: { languageChecks } })}
          />
        </section>
      )}
    </>
  );
}

/** YouTube: the channel's defaults for new videos (a video's own options win). Without a category of its own the
 *  channel uses 22, People & Blogs (core's youtubeSettings); one set through the API that isn't listed keeps its number. */
function YoutubeSettings({ account: { youtube }, save }: { account: Account; save: Save }) {
  if (!youtube) return null;
  const category = youtube.category ?? "22";
  return (
    <section>
      <h3>Defaults for new videos</h3>
      <div className="account-fields">
        <Field label="Category" help="Each video can still change it.">
          {(p) => (
            <select
              className="ds-control ds-control--select"
              {...p}
              value={category}
              onChange={(e) => save({ youtube: { category: e.target.value } })}
            >
              {!isYtCategory(category) && <option value={category}>Category {category}</option>}
              {YT_CATEGORIES.map((id) => (
                <option key={id} value={id}>
                  {YT_CATEGORY_NAMES[`yt.cat.${id}`]}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <Choice
        label="Made for kids"
        hint="Each video can still change it."
        checked={youtube.madeForKids === true}
        onChange={(madeForKids) => save({ youtube: { madeForKids } })}
      />
      <p className="muted small account-note">
        Until your Google project passes YouTube's audit, videos stay private (see{" "}
        <GuideLink doc="site/docs/youtube.md">the YouTube guide</GuideLink>).
      </p>
    </section>
  );
}

const METRIC_NAMES = { views: "Views", likes: "Likes", shares: "Shares", follows: "Follows" };

/** The account's follow-up rule: saved whole (its fields go together), or turned off. */
function FollowUpSettings({
  account: a,
  accounts,
  canComment,
  save,
}: {
  account: Account;
  accounts: Account[];
  canComment: boolean;
  save: Save;
}) {
  const was = a.followUp;
  const others = accounts.filter((b) => b.id !== a.id && b.status === "active");
  const [rule, setRule] = useState({
    metric: was?.metric ?? "views",
    threshold: was ? String(was.threshold) : "",
    withinHours: was ? String(was.withinHours) : "48",
    action: was?.action ?? "repost",
    to: was?.to ?? others[0]?.id ?? "",
    text: was?.text ?? "",
  });
  const set = (k: keyof typeof rule, v: string) => setRule({ ...rule, [k]: v });
  const repost = rule.action === "repost";
  return (
    <section>
      <h3>Follow-up</h3>
      <p className="muted small account-note">
        Proposes a draft for you to approve when a post crosses it; nothing goes out on its own.
      </p>
      <div className="account-fields">
        <Field label="Metric">
          {(p) => (
            <select
              className="ds-control ds-control--select"
              {...p}
              value={rule.metric}
              onChange={(e) => set("metric", e.target.value)}
            >
              {Object.entries(METRIC_NAMES)
                .filter(([id]) => id !== "shares" || a.platform !== "youtube") // YouTube doesn't report them
                .map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
            </select>
          )}
        </Field>
        <Field label="Threshold">
          {(p) => (
            <input
              className="ds-control"
              {...p}
              type="number"
              min={1}
              value={rule.threshold}
              onChange={(e) => set("threshold", e.target.value)}
            />
          )}
        </Field>
        <Field label="Within hours" help="Of publishing, 1 to 168.">
          {(p) => (
            <input
              className="ds-control"
              {...p}
              type="number"
              min={1}
              max={168}
              value={rule.withinHours}
              onChange={(e) => set("withinHours", e.target.value)}
            />
          )}
        </Field>
        <Field label="Action">
          {(p) => (
            <select
              className="ds-control ds-control--select"
              {...p}
              value={rule.action}
              onChange={(e) => set("action", e.target.value)}
            >
              <option value="repost">Repost</option>
              {canComment && <option value="comment">Comment</option>}
            </select>
          )}
        </Field>
        {repost ? (
          <Field label="Repost to">
            {(p) => (
              <select
                className="ds-control ds-control--select"
                {...p}
                value={others.some((b) => b.id === rule.to) ? rule.to : ""}
                onChange={(e) => set("to", e.target.value)}
              >
                {/* a chosen account that's no longer eligible shows blank, and Save waits for a pick */}
                {!others.some((b) => b.id === rule.to) && <option value="" />}
                {others.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : (
          <Field label="Comment text">
            {(p) => (
              <textarea className="ds-control" {...p} value={rule.text} onChange={(e) => set("text", e.target.value)} />
            )}
          </Field>
        )}
      </div>
      <div className="account-fields">
        <button
          type="button"
          className="ds-btn ds-btn--sm"
          disabled={repost && !others.some((b) => b.id === rule.to)}
          onClick={() =>
            save({
              followUp: {
                metric: rule.metric,
                threshold: Number(rule.threshold),
                withinHours: Number(rule.withinHours),
                action: rule.action,
                ...(repost ? { to: rule.to } : { text: rule.text }),
              },
            })
          }
        >
          Save rule
        </button>
        {was && (
          <button type="button" className="ds-btn ds-btn--link ds-btn--sm" onClick={() => save({ followUp: null })}>
            Turn off
          </button>
        )}
      </div>
    </section>
  );
}

/** Each platform's own settings; one without any (Bluesky, Threads) has only the card's common part. */
const SETTINGS: Record<string, ComponentType<{ account: Account; save: Save }>> = {
  instagram: InstagramSettings,
  youtube: YoutubeSettings,
};

/** What Bongsu can do with an account: its platform's formats, plus Trial Reels once the account qualifies or they were turned on anyway. */
function capabilities(a: Account, p?: PlatformInfo) {
  const can = p?.formats.map((f) => f.plural) ?? [];
  if (a.trialReels?.eligible || a.trialReels?.on) can.push("Trial Reels");
  if (!can.length && p?.features.comments) can.push("Comments on posts made elsewhere");
  return can.join(", ") || "—";
}

/** What removing the account does to its connection, for the confirmation. */
function connectionGoes(a: Account, shared: boolean) {
  if (!a.connection) return "";
  return shared
    ? " Its connection stays: other accounts use it."
    : " Its connection goes too, and Bongsu's access is revoked where the platform allows it.";
}

/** A card's anchor, which the Connections page links to. */
export const cardId = (account: string) => `account-${account}`;

function AccountCard({
  account: a,
  platform,
  accounts,
  shared,
  reload,
  go,
}: {
  account: Account;
  platform?: PlatformInfo;
  /** The workspace's accounts: where a repost can go. */
  accounts: Account[];
  /** Another account uses the same connection. */
  shared: boolean;
  reload: () => void;
  go: Props["go"];
}) {
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [err, setErr] = useState<string | null>(null);
  const path = `accounts/${encodeURIComponent(a.id)}`;
  const save: Save = async (change) => {
    setErr(null);
    try {
      await api(path, change);
      reload();
      return true;
    } catch (e) {
      setErr(errorText(e));
      return false;
    }
  };
  const Settings = SETTINGS[a.platform];
  return (
    <Card
      id={cardId(a.id)}
      title={
        <>
          {a.name} <Pill status={a.status} />
        </>
      }
      actions={
        <>
          <button
            type="button"
            className="ds-btn ds-btn--link ds-btn--sm"
            onClick={() => {
              const name = window.prompt("Display name", a.name);
              if (name !== null) save({ name });
            }}
          >
            Rename
          </button>
          {a.status === "active" ? (
            <button
              type="button"
              className="ds-btn ds-btn--quiet-danger ds-btn--sm"
              onClick={() =>
                confirm({
                  title: `Disable ${a.name}?`,
                  detail: "Nothing is published to it until you enable it again. Its plan stays.",
                  verb: "Disable",
                  run: async () => {
                    await api(path, { status: "disabled" });
                    toast({ ok: true, text: `${a.name} disabled: nothing is published to it.` });
                    reload();
                  },
                })
              }
            >
              Disable
            </button>
          ) : (
            <>
              <button
                type="button"
                className="ds-btn ds-btn--link ds-btn--sm"
                onClick={() =>
                  save({ status: "active" }).then((ok) => ok && toast({ ok: true, text: `${a.name} enabled.` }))
                }
              >
                Enable
              </button>
              <button
                type="button"
                className="ds-btn ds-btn--quiet-danger ds-btn--sm"
                onClick={() =>
                  confirm({
                    title: `Remove ${a.name}?`,
                    detail: `It leaves Bongsu: only possible with nothing left to publish to it. What was published stays in the history.${connectionGoes(a, shared)}`,
                    verb: "Remove",
                    run: async () => {
                      await withFreshCheck(() => api(`${path}/remove`, {}));
                      toast({ ok: true, text: `${a.name} removed.` });
                      reload();
                    },
                  })
                }
              >
                Remove
              </button>
            </>
          )}
        </>
      }
    >
      <p className="muted small account-handle">
        {platform?.name ?? a.platform} · @{a.handle}
      </p>
      {err && (
        <p className="error" role="alert">
          {err}
        </p>
      )}
      <dl className="facts">
        <dt>Publishes</dt>
        <dd>{capabilities(a, platform)}</dd>
        <dt>Connection</dt>
        <dd>
          {a.connection ? (
            <>
              {a.connection.label ?? a.connection.provider} <Pill status={a.connection.status} />
            </>
          ) : (
            <>
              <span className="muted">Not connected.</span>{" "}
              <button type="button" className="ds-btn ds-btn--link ds-btn--inline" onClick={() => go("connections")}>
                Connections
              </button>
            </>
          )}
        </dd>
      </dl>
      {Settings && (
        <div className="account-settings">
          <Settings account={a} save={save} />
        </div>
      )}
      {/* the platforms whose stats are collected: elsewhere a rule could never apply */}
      {platform?.formats.length && (a.platform === "instagram" || a.platform === "youtube") ? (
        <div className="account-settings">
          <FollowUpSettings
            key={JSON.stringify(a.followUp)}
            account={a}
            accounts={accounts}
            canComment={platform.features.commentOnExisting}
            save={save}
          />
        </div>
      ) : null}
      {dialog}
    </Card>
  );
}

export function Accounts({ go }: Props) {
  const { data, error, reload } = useLoad<{ accounts: Account[]; platforms: PlatformInfo[] }>("accounts");
  const loaded = !!data;
  // a link to one account's card: the cards only exist once loaded
  useEffect(() => {
    if (loaded && location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  }, [loaded]);
  return (
    <Page title="Accounts" intro="The accounts Bongsu publishes to, and their defaults.">
      {!data ? (
        <Loading error={error} retry={reload} />
      ) : data.accounts.length === 0 ? (
        <Card>
          <p className="empty">No accounts yet: they appear when you add a connection.</p>
        </Card>
      ) : (
        data.accounts.map((a) => (
          <AccountCard
            key={a.id}
            account={a}
            platform={data.platforms.find((p) => p.id === a.platform)}
            accounts={data.accounts.filter((b) => data.platforms.find((p) => p.id === b.platform)?.formats.length)}
            shared={data.accounts.some((b) => b.id !== a.id && b.connection && b.connection.id === a.connection?.id)}
            reload={reload}
            go={go}
          />
        ))
      )}
    </Page>
  );
}
