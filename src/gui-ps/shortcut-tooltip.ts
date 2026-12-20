import { ui } from "./core"

// Build rich tooltip content explicitly. Some Desktop builds accept iconButton's
// keybind prop but still render only its plain help string.
export function shortcutIconButton(props: any, keys?: string, onHover?: () => void) {
  const { help, keybind: _keybind, ...button } = props
  if (!keys || keys === "none") return ui.iconButton({ ...button, help })
  return ui.tooltip({ key: `${props.key}-tooltip`, side: props.helpSide || "bottom" }, [
    onHover ? ui.box({ key: `${props.key}-hover`, onHover }, [ui.iconButton(button)]) : ui.iconButton(button),
    ui.row({ key: `${props.key}-tip`, align: "center", gap: 8 }, [
      ui.text(help || props.label, { size: 12, noWrap: true }),
      ui.keybind({ keys }),
    ]),
  ])
}
