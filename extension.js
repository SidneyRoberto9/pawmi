// Casca fixa: a cada enable carrega o código da pasta build-* mais nova.
// O gjs guarda cada módulo pelo caminho até o logout; com pasta nova por deploy,
// disable + enable já roda o código novo (ver deploy.sh).
import Gio from 'gi://Gio';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

export default class Loader extends Extension {
    async enable() {
        const names = [];
        const children = this.dir.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
        for (const info of children)
            names.push(info.get_name());
        const build = names.filter(n => n.startsWith('build-')).sort().pop();
        if (!build)
            throw new Error('sid-battery: nenhuma pasta build-* instalada');
        const {default: SidBattery} = await import(this.dir.get_child(build).get_child('main.js').get_uri());
        this._impl = new SidBattery(this);
        this._impl.enable();
    }

    disable() {
        this._impl?.disable();
        this._impl = null;
    }
}
