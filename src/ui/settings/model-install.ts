// @ts-nocheck
import { ui, errorMessage, type Runtime } from "../runtime.ts"
import { LOCAL_MODELS, installActive, type ModelComponent } from "../../models/catalog.ts"

export function createModelInstallControls(rt: Runtime, translate?: (key: string, values?: Record<string, string | number>) => string) {
  const t = translate ?? ((key, values) => rt.i18n.t(key, values))
  let status: any
  let busy = false
  let error = ""
  let disposed = false
  let watching = false
  let version = 0
  let request = 0
  let details = ""
  const refresh = () => { version++; if (!disposed) rt.refresh() }

  async function read() {
    const token = ++request
    const next = await rt.rpc("localModelInstallStatus", {})
    if (disposed || token !== request) return
    status = next
    error = ""
    refresh()
  }
  async function watch() {
    if (watching || disposed) return
    watching = true
    try {
      while (!disposed && installActive(status?.job.phase)) {
        await task.wait(1)
        if (disposed) break
        await read()
      }
    } catch (cause) {
      error = t("errors.installStatus", { error: errorMessage(cause) })
      refresh()
    } finally { watching = false }
  }
  async function check() {
    if (busy || disposed) return
    busy = true
    refresh()
    try { await read(); task.spawn(watch) }
    catch (cause) { error = errorMessage(cause) }
    finally { busy = false; refresh() }
  }
  async function action(method: string, input = {}) {
    if (busy || disposed) return
    busy = true
    error = ""
    request++
    refresh()
    try {
      const next = await rt.rpc(method, input)
      if (disposed) return
      status = next
      task.spawn(watch)
    } catch (cause) { error = errorMessage(cause) }
    finally { busy = false; refresh() }
  }
  task.spawn(check)

  function render(component: ModelComponent, use?: () => void) {
    const model = LOCAL_MODELS[component]
    const job = status?.job
    const active = installActive(job?.phase)
    const own = job?.component === component
    const ready = !!status?.setup[model.ready]
    const supported = !!status?.setup.supported && (component !== "nemotron" || status.nemotronSupported)
    const retry = own && ["failed", "cancelled"].includes(job.phase)
    let note = error || (own && job.phase !== "idle" ? job.message : ready ? t("models.installed") : t("models.notInstalled"))
    if (own && job.phase === "failed") note = t("models.installFailed", { error: job.message })
    if (active && !own) note = ready ? t("models.otherInstallingReady") : t("models.otherInstalling")
    if (!status && !error) note = t("models.checking")
    if (status && !supported) note = t("models.unsupported")
    const buttons = []
    if (!status || error) {
      buttons.push(ui.button({ key: `model-${component}-refresh`, text: t("models.refresh"), disabled: busy, onPress: () => void check() }))
    } else if (own && active) {
      buttons.push(ui.button({
        key: `model-${component}-cancel`, text: job.phase === "cancelling" ? t("models.cancelling") : t("models.cancel"),
        disabled: busy || job.phase === "cancelling", onPress: () => void action("localModelInstallCancel"),
      }))
    } else {
      buttons.push(ui.button({
        key: `model-${component}-install`,
        text: retry ? t("models.retry") : ready ? use ? t("models.use") : t("models.installed") : t("models.install"),
        disabled: busy || active || !supported || (ready && !use && !retry),
        onPress: () => {
          if (ready && use && !retry) use()
          else void action("localModelInstall", { component })
        },
      }))
    }
    if (own && job.details) buttons.push(ui.button({
      key: `model-${component}-details`, text: details === component ? t("models.hideDetails") : t("models.details"),
      onPress: () => { details = details === component ? "" : component; refresh() },
    }))
    return ui.col({ key: `model-install-${component}`, w: "full", gap: 6 }, [
      ui.settingsRow({
        key: `row-model-install-${component}`, id: `model-install-${component}`, title: t(`models.${component}.title`),
        description: `${t(`models.${component}.description`)}\n${note}`,
      }, ui.row({ key: `model-${component}-actions`, gap: 6, align: "center" }, buttons)),
      ...(details === component && own && job.details
        ? [ui.text(job.details, { key: `model-${component}-log`, size: 12, color: "text-weak", wrap: true })] : []),
    ])
  }
  return { render, key: () => version, dispose() { disposed = true; request++ } }
}
