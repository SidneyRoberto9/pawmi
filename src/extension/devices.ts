// Fontes de bateria (UPower + hidraw), sem St: roda fora do shell com probe.js.
import Gio from "gi://Gio"
import GioUnix from "gi://GioUnix"
import GLib from "gi://GLib"
import GUdev from "gi://GUdev"
import UPowerGlib from "gi://UPowerGlib"
import { AULA_REQUEST, aulaReply, rapooFrame, receiverKind } from "../core/frames.js"
import type { Device } from "../core/types.js"
import { chargeOf, connOf, kindOf } from "../core/upower.js"
import { mergeDevice, sortDevices } from "../core/view.js"

type Receiver = "rapoo" | "aula"

export type HidNode = {
  path: string
  file: string
  cancel: Gio.Cancellable
  retry: number
  tick: number
  skip: number
  kind?: Receiver | null
  base?: Gio.FileInputStream | Gio.FileIOStream
  output?: Gio.OutputStream | null
  input?: Gio.UnixInputStream
  got?: boolean
  closing?: boolean
  closed?: boolean
}

type UpEntry = { proxy?: Gio.DBusProxy; id?: number }

const K = UPowerGlib.DeviceKind
const SKIP = [K.LINE_POWER, K.BATTERY, K.UPS]
const UP = "org.freedesktop.UPower"
const UP_PATH = "/org/freedesktop/UPower"
const UP_DEV = "org.freedesktop.UPower.Device"
const NAMES: Record<Receiver, string> = { rapoo: "Rapoo", aula: "AULA" }
const PRI = GLib.PRIORITY_DEFAULT
// AULA: pergunta a cada 300 s depois de uma resposta e a cada 30 s enquanto não responde (dormindo,
// desligado ou ainda sem leitura). Teclado dormindo não ouve o pedido, então o modo rápido não o acorda.
// ponytail: desligado por dias = um write de 20 bytes a cada 30 s; gatilho por atividade (Meta.IdleMonitor) se pesar.
const ASK_S = 300
const FAST_S = 30
const RETRY_MS = 1000
const REPORT = 64

// O stream do Gio aberto num arquivo local implementa Gio.FileDescriptorBased; os tipos não dizem.
const fdOf = (stream: Gio.InputStream | Gio.OutputStream): number =>
  (stream as unknown as Gio.FileDescriptorBased).get_fd()

export class Devices {
  private devs = new Map<string, Device>()
  // Lido pelo probe.js (poll de cada nó).
  readonly nodes = new Map<string, HidNode>()
  private ups = new Map<string, UpEntry>()
  private cancel: Gio.Cancellable | null = null
  private udev: GUdev.Client | null = null
  private udevId = 0
  private subs: number[] | null = null

  constructor(private readonly onChange: () => void) {}

  start(): void {
    const cancel = new Gio.Cancellable()
    this.cancel = cancel
    const udev = new GUdev.Client({ subsystems: ["hidraw"] })
    this.udev = udev
    this.udevId = udev.connect("uevent", (_c, action, d) => {
      if (action === "remove") {
        this.drop(d.get_sysfs_path())
      } else if (action === "add" || action === "change") {
        this.check(d)
      }
    })
    for (const d of udev.query_by_subsystem("hidraw") ?? []) {
      this.check(d)
    }
    // D-Bus direto e assíncrono, como o status/power.js do shell: o UpClient faz chamadas síncronas.
    const bus = Gio.DBus.system
    this.subs = ["DeviceAdded", "DeviceRemoved"].map((sig) =>
      bus.signal_subscribe(UP, UP, sig, UP_PATH, null, Gio.DBusSignalFlags.NONE, (_c, _s, _p, _i, name, params) => {
        const [path] = (params as GLib.Variant).deepUnpack() as [string]
        if (name === "DeviceAdded") {
          this.addUp(path)
        } else {
          this.dropUp(path)
        }
      })
    )
    bus.call(
      UP,
      UP_PATH,
      UP,
      "EnumerateDevices",
      null,
      new GLib.VariantType("(ao)"),
      Gio.DBusCallFlags.NONE,
      -1,
      cancel,
      (_c, res) => {
        let paths: string[]
        try {
          ;[paths] = bus.call_finish(res).deepUnpack() as [string[]]
        } catch {
          return
        }
        for (const path of paths) {
          this.addUp(path)
        }
      }
    )
  }

  destroy(): void {
    this.cancel?.cancel()
    this.cancel = null
    this.udev?.disconnect(this.udevId)
    this.udev = null
    for (const id of this.subs ?? []) {
      Gio.DBus.system.signal_unsubscribe(id)
    }
    this.subs = null
    for (const up of this.ups.values()) {
      if (up.id) {
        up.proxy?.disconnect(up.id)
      }
    }
    this.ups.clear()
    // Os streams fecham no callback da leitura cancelada (close), um ciclo do main loop depois.
    for (const node of this.nodes.values()) {
      this.stop(node)
    }
    this.nodes.clear()
    this.devs.clear()
  }

  list(): Device[] {
    return sortDevices([...this.devs.values()])
  }

  // Guarda sempre o seenAt novo (no mesmo objeto que a UI já tem), mas só avisa quando algo visível mudou.
  private set(id: string, dev: Device | null): void {
    if (dev) {
      const { device, changed } = mergeDevice(this.devs.get(id), dev)
      this.devs.set(id, device)
      if (!changed) {
        return
      }
    } else if (!this.devs.delete(id)) {
      return
    }
    this.onChange()
  }

  private addUp(id: string): void {
    if (this.ups.has(id)) {
      return
    }
    // A entrada vale como identidade: se sumir ou o destroy limpar o mapa, o callback não faz nada.
    const up: UpEntry = {}
    this.ups.set(id, up)
    Gio.DBusProxy.new(Gio.DBus.system, Gio.DBusProxyFlags.NONE, null, UP, id, UP_DEV, this.cancel, (_o, res) => {
      let proxy: Gio.DBusProxy
      try {
        proxy = Gio.DBusProxy.new_finish(res)
      } catch {
        if (this.ups.get(id) === up) {
          this.ups.delete(id)
        }
        return
      }
      if (this.ups.get(id) !== up) {
        return
      }
      const prop = <T>(n: string): T => proxy.get_cached_property(n)?.unpack() as T
      if (prop<boolean>("PowerSupply") || SKIP.includes(prop<UPowerGlib.DeviceKind>("Type"))) {
        return
      }
      const update = () =>
        this.set(
          id,
          prop<boolean>("IsPresent")
            ? {
                id,
                kind: kindOf(UPowerGlib.Device.kind_to_string(prop("Type"))),
                name: prop<string>("Model") ?? "",
                pct: Math.round(prop<number>("Percentage")),
                charge: chargeOf(UPowerGlib.Device.state_to_string(prop("State"))),
                conn: connOf(prop<string>("NativePath") ?? ""),
                seenAt: null,
              }
            : null
        )
      up.proxy = proxy
      up.id = proxy.connect("g-properties-changed", update)
      update()
    })
  }

  private dropUp(id: string): void {
    const up = this.ups.get(id)
    if (!up) {
      return
    }
    if (up.id) {
      up.proxy?.disconnect(up.id)
    }
    this.ups.delete(id)
    this.set(id, null)
  }

  // add e change: (re)tenta o nó; um change chega depois do udevadm trigger que aplica a ACL.
  private check(d: GUdev.Device): void {
    const path = d.get_sysfs_path()
    const file = d.get_device_file()
    const vendor = d.get_parent_with_subsystem("usb", "usb_device")?.get_sysfs_attr("idVendor")
    if (!vendor || !file || this.nodes.has(path)) {
      return
    }
    const node: HidNode = {
      path,
      file,
      cancel: new Gio.Cancellable(),
      retry: 0,
      tick: 0,
      skip: 0,
    }
    this.nodes.set(path, node)
    const descriptor = Gio.File.new_for_path(`${path}/device/report_descriptor`)
    descriptor.load_contents_async(node.cancel, (_f, res) => {
      try {
        node.kind = receiverKind(vendor, descriptor.load_contents_finish(res)[1])
      } catch {
        // Sem descritor ou cancelado: não é receptor nosso.
      }
      if (!node.kind) {
        this.forget(node)
        return
      }
      const dev = Gio.File.new_for_path(node.file)
      // Rapoo só leitura: nunca se escreve no receptor dele.
      if (node.kind === "rapoo") {
        dev.read_async(PRI, node.cancel, (_d, r) => this.opened(node, () => dev.read_finish(r)))
      } else {
        dev.open_readwrite_async(PRI, node.cancel, (_d, r) => this.opened(node, () => dev.open_readwrite_finish(r)))
      }
    })
  }

  private forget(node: HidNode): void {
    if (this.nodes.get(node.path) === node) {
      this.nodes.delete(node.path)
    }
  }

  private opened(node: HidNode, finish: () => Gio.FileInputStream | Gio.FileIOStream): void {
    let base: Gio.FileInputStream | Gio.FileIOStream
    try {
      base = finish()
    } catch {
      // EACCES antes da regra udev, ou cancelado: some calado.
      this.forget(node)
      return
    }
    node.base = base
    if (node.cancel.is_cancelled()) {
      this.close(node)
      return
    }
    // O stream do Gio é dono do fd e o fecha; o GioUnix só empresta o fd para ler pelo main loop
    // (pollable, sem thread parada em read()).
    const output = base instanceof Gio.FileIOStream ? base.get_output_stream() : null
    node.output = output
    node.input = new GioUnix.InputStream({ fd: fdOf(output ?? (base as Gio.FileInputStream)), close_fd: false })
    this.read(node)
    if (output) {
      this.ask(node)
      node.tick = GLib.timeout_add_seconds(PRI, FAST_S, () => {
        if (node.skip > 0) {
          node.skip--
        } else {
          this.ask(node)
        }
        return GLib.SOURCE_CONTINUE
      })
    }
  }

  private read(node: HidNode): void {
    node.input?.read_bytes_async(REPORT, PRI, node.cancel, (s, res) => {
      let b: Uint8Array | null = null
      try {
        b = (s as Gio.InputStream).read_bytes_finish(res).toArray()
      } catch {
        // Tratado abaixo como EOF.
      }
      // Erro (receptor desplugado, cancelado) ou EOF: fecha e some.
      if (!b?.length) {
        this.close(node)
        return
      }
      const kind = node.kind as Receiver
      const r = kind === "rapoo" ? rapooFrame(b) : aulaReply(b)
      if (r) {
        node.got = true
        node.skip = ASK_S / FAST_S - 1
        this.set(node.path, {
          id: node.path,
          kind: kind === "rapoo" ? "mouse" : "keyboard",
          name: NAMES[kind],
          conn: "rf",
          seenAt: GLib.get_monotonic_time() / 1000,
          ...r,
        })
      }
      this.read(node)
    })
  }

  private ask(node: HidNode): void {
    node.got = false
    this.write(node)
    if (node.retry) {
      GLib.source_remove(node.retry)
    }
    node.retry = GLib.timeout_add(PRI, RETRY_MS, () => {
      node.retry = 0
      if (!node.got) {
        this.write(node)
      }
      return GLib.SOURCE_REMOVE
    })
  }

  // Escrita pelo stream do Gio (thread do GIO): um write no hidraw espera a transferência USB.
  private write(node: HidNode): void {
    const output = node.output
    if (!output || output.has_pending()) {
      return
    }
    output.write_bytes_async(new GLib.Bytes(AULA_REQUEST), PRI, node.cancel, (_s, res) => {
      try {
        output.write_bytes_finish(res)
      } catch {
        // Cancelado ou receptor desplugado: a leitura percebe e fecha.
      }
      if (node.closing) {
        this.close(node)
      }
    })
  }

  private stop(node: HidNode): void {
    node.cancel.cancel()
    if (node.retry) {
      GLib.source_remove(node.retry)
    }
    if (node.tick) {
      GLib.source_remove(node.tick)
    }
    node.retry = 0
    node.tick = 0
  }

  private drop(path: string): void {
    const node = this.nodes.get(path)
    if (!node) {
      return
    }
    this.stop(node)
    this.forget(node)
    this.set(path, null)
  }

  private close(node: HidNode): void {
    this.stop(node)
    if (this.nodes.get(node.path) === node) {
      this.nodes.delete(node.path)
      this.set(node.path, null)
    }
    node.closing = true
    // Com escrita em andamento o close falharia; o callback dela chama close de novo.
    if (node.output?.has_pending() || node.closed) {
      return
    }
    node.closed = true
    node.base?.close_async(PRI, null, null)
  }
}
