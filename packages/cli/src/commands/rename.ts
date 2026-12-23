import { parseArgs } from "node:util";
import { apiFor, CliError, UsageError } from "../client";
import { type Command, type Ctx, parsed } from "../ctx";
import { emit } from "../output";

export const rename: Command = {
  name: "rename",
  summary:
    "rename <key> <name> | <key> --clear           the name the app shows (not a YouTube title: texts set --title)",
  async run(ctx: Ctx, args: string[]) {
    const { values, positionals } = parsed(() =>
      parseArgs({ args, allowPositionals: true, options: { clear: { type: "boolean" } } }),
    );
    const [key, name] = positionals;
    if (positionals.length !== (values.clear ? 1 : 2) || (!values.clear && !name.trim()))
      throw new UsageError("rename needs an item key and a name (quoted when it has spaces), or a key and --clear");
    const it = await (await apiFor(ctx)).post<{ title?: string | null }>("/v1/plan/update", {
      key,
      title: values.clear ? null : name,
    });
    // an instance from before names could be set ignores the field and still answers 200
    if (it.title === undefined) throw new CliError("this instance can't rename items yet: update it");
    emit(ctx, it, () => (it.title === null ? `cleared the name of ${key}\n` : `renamed ${key} to ${it.title}\n`));
    return 0;
  },
};
