import { ui } from "./runtime.ts"

// Keep rich tooltips while the host's iconButton tooltip drops command keycaps.
export function shortcutIconButton(props: any, keys?: string, onHover?: () => void) {
  const { help, keybind: command, ...button } = props
  if (!keys || keys === "none") return ui.iconButton({ ...button, help })
  return ui.tooltip({ key: `${props.key}-tooltip`, side: props.helpSide || "bottom" }, [
    onHover ? ui.box({ key: `${props.key}-hover`, onHover }, [ui.iconButton(button)]) : ui.iconButton(button),
    ui.row({ key: `${props.key}-tip`, align: "center", gap: 8 }, [
      ui.text(help || props.label, { size: 12, noWrap: true }),
      // Resolve current platform keycaps/remappings from the command, not its
      // already-formatted display label returned by Commands.Keybind.
      ui.keybind(command ? { command } : { keys }),
    ]),
  ])
}
