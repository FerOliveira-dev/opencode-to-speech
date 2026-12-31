// @ts-nocheck
// Chat ownership is independent of capture and recognition engines; the
// composer receives incremental transcript updates.
export function chatTarget(S: any): string {
  const routed = S.Sessions.Routed()
  if (routed?.id) return `session:${routed.serverId || "local"}:${routed.id}`
  const tab = S.Tabs.List().find((item: any) => item.active && item.kind === "draft")
  return tab ? `draft:${tab.server || "local"}:${tab.directory || S.Composer.Directory()}` : ""
}

export function createChatText(S: any) {
  let destination = "", base = "", rendered = ""
  return {
    begin(owner: string) { destination = owner; base = String(S.Composer.Text() || ""); rendered = base },
    get rendered() { return rendered },
    update(preview: string): "updated" | "edited" | "cleared" | "unavailable" {
      if (chatTarget(S) !== destination || !S.Composer.Active()) return "unavailable"
      const current = String(S.Composer.Text() || "")
      if (current !== rendered) return !current && rendered ? "cleared" : "edited"
      const next = `${base}${base && !/\s$/.test(base) && preview ? " " : ""}${preview}`
      if (next !== rendered) S.Composer.SetText(next)
      rendered = next
      return "updated"
    },
    restore() {
      if (chatTarget(S) === destination && String(S.Composer.Text() || "") === rendered) S.Composer.SetText(base)
    },
    insert(text: string) { S.Composer.Focus(); S.Composer.InsertText(text) },
  }
}
