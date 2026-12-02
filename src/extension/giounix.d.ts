// GLib 2.80 moved the Unix streams to the GioUnix namespace; @girs has no package for it yet.
declare module "gi://GioUnix" {
  import type Gio from "gi://Gio"

  const GioUnix: { InputStream: typeof Gio.UnixInputStream }
  export default GioUnix
}
