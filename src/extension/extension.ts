// Casca fixa: a cada enable carrega o código da pasta build-* mais nova.
// O gjs guarda cada módulo pelo caminho até o logout; com pasta nova por deploy,
// disable + enable já roda o código novo (ver deploy.sh).
import Gio from "gi://Gio"
import { Extension } from "resource:///org/gnome/shell/extensions/extension.js"
import type SidBattery from "./main.js"

export default class Loader extends Extension {
  private impl: SidBattery | null = null
  private loading: object | null = null

  async enable(): Promise<void> {
    const names: string[] = []
    // ponytail: listagem síncrona da própria pasta, uma vez por enable; são 3 ou 4 entradas.
    const children = this.dir.enumerate_children("standard::name", Gio.FileQueryInfoFlags.NONE, null)
    for (let info = children.next_file(null); info; info = children.next_file(null)) {
      names.push(info.get_name())
    }
    children.close(null)
    const build = names
      .filter((n) => n.startsWith("build-"))
      .sort()
      .pop()
    if (!build) {
      throw new Error("sid-battery: nenhuma pasta build-* instalada")
    }
    // Um disable durante o import invalida o token: o código que chega atrasado não liga nada.
    const token = {}
    this.loading = token
    const uri = this.dir.get_child(build).get_child("extension").get_child("main.js").get_uri()
    const { default: Impl } = (await import(uri)) as { default: typeof SidBattery }
    if (this.loading !== token) {
      return
    }
    this.impl = new Impl(this)
    this.impl.enable()
  }

  disable(): void {
    this.loading = null
    this.impl?.disable()
    this.impl = null
  }
}
